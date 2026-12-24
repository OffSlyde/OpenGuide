import test from "node:test";
import assert from "node:assert/strict";
import { createD1SearchRepository } from "../../backend/core/ergavo-search-d1.mjs";

class FakeD1 {
  constructor() { this.rows = new Map(); this.lastSql = ""; this.lastArgs = []; }
  prepare(sql) {
    const db = this;
    return {
      args: [],
      bind(...args) { this.args = args; db.lastSql = sql; db.lastArgs = args; return this; },
      async run() {
        const a = this.args;
        if (sql.startsWith("INSERT INTO ergavo_search_documents")) {
          const [scope,id,title,body,url,metier,tags,collected,published,status,type] = a;
          db.rows.set(scope + "|" + id, { scope_key:scope, document_id:id, title, body_text:body, url, metier, tags_json:tags, collected_at:collected, published_at:published, source_status:status, source_type:type });
          return { meta:{changes:1} };
        }
        if (sql.startsWith("DELETE FROM ergavo_search_documents")) {
          return { meta:{changes:db.rows.delete(a[0] + "|" + a[1]) ? 1 : 0} };
        }
        throw new Error("Unexpected run SQL: " + sql);
      },
      async first() {
        const row = db.rows.get(this.args[0] + "|" + this.args[1]);
        return row || null;
      },
      async all() {
        const a = this.args;
        const scope = a[0];
        let rows = [...db.rows.values()].filter(row => row.scope_key === scope);
        let limit, offset;
        if (sql.includes("AND metier=?")) {
          rows = rows.filter(row => row.metier === a[1]);
          limit = a[2]; offset = a[3];
        } else { limit = a[1]; offset = a[2]; }
        rows.sort((x,y) => y.collected_at.localeCompare(x.collected_at) || x.document_id.localeCompare(y.document_id));
        return { results:rows.slice(offset, offset + limit) };
      }
    };
  }
}

const doc = (id, overrides={}) => ({
  id, title:"Procédure de maintenance", text:"Document technique de maintenance préventive.",
  url:"https://docs.example.org/maintenance", metier:"automotive", tags:["maintenance"],
  collectedAt:"2026-12-01T10:00:00.000Z", publishedAt:null, sourceStatus:"unverified", sourceType:"technical",
  ...overrides
});

test("stores and retrieves a normalized public document", async () => {
  const db = new FakeD1(), repo = createD1SearchRepository(db);
  const saved = await repo.upsert(doc("public-1"));
  assert.equal(saved.scope, "public");
  assert.equal(saved.changes, 1);
  assert.deepEqual(await repo.get("public-1"), doc("public-1"));
});

test("isolates organization documents from public and other organizations", async () => {
  const db = new FakeD1(), repo = createD1SearchRepository(db);
  await repo.upsert(doc("shared"), { organizationId:"company-a" });
  await repo.upsert(doc("shared", { title:"Other company document" }), { organizationId:"company-b" });
  assert.equal(await repo.get("shared"), null);
  assert.equal((await repo.get("shared", { organizationId:"company-a" })).title, "Procédure de maintenance");
  assert.equal((await repo.get("shared", { organizationId:"company-b" })).title, "Other company document");
  assert.equal((await repo.list()).length, 0);
  assert.equal((await repo.list({ organizationId:"company-a" })).length, 1);
});

test("supports scoped filters, pagination and bounded limits", async () => {
  const db = new FakeD1(), repo = createD1SearchRepository(db);
  await repo.upsert(doc("a", { collectedAt:"2026-12-01T10:00:00.000Z" }));
  await repo.upsert(doc("b", { metier:"administration", collectedAt:"2026-12-02T10:00:00.000Z" }));
  await repo.upsert(doc("c", { collectedAt:"2026-12-03T10:00:00.000Z" }));
  assert.deepEqual((await repo.list({ metier:"automotive", limit:1 })).map(x=>x.id), ["c"]);
  assert.deepEqual((await repo.list({ offset:1, limit:1 })).map(x=>x.id), ["b"]);
  assert.match(db.lastSql, /scope_key=\?/);
});

test("rejects invalid documents, restricted content and invalid tenant identifiers", async () => {
  const repo = createD1SearchRepository(new FakeD1());
  await assert.rejects(() => repo.upsert(doc("bad", { url:"http://unsafe.example.org" })), /invalid search document/);
  await assert.rejects(() => repo.upsert(doc("restricted", { sourceStatus:"restricted" })), /restricted documents/);
  await assert.rejects(() => repo.upsert(doc("tenant"), { organizationId:"../other" }), /invalid organizationId/);
  assert.equal(await repo.get("../bad"), null);
});

test("deletes only within the selected scope", async () => {
  const repo = createD1SearchRepository(new FakeD1());
  await repo.upsert(doc("same"));
  await repo.upsert(doc("same"), { organizationId:"company-a" });
  assert.deepEqual(await repo.delete("same", { organizationId:"company-a" }), { changes:1 });
  assert.equal((await repo.get("same")).id, "same");
  assert.deepEqual(await repo.delete("same"), { changes:1 });
  assert.equal(await repo.get("same"), null);
});
