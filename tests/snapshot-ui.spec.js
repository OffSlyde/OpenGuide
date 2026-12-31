const { test, expect } = require("@playwright/test");

test("l’import Snapshot fonctionne dans l’espace authentifié, y compris sur mobile", async ({ page }) => {
  const api = "https://openguide-api.7dwmf9z454.workers.dev/api";
  const snapshots = [];
  const calls = [];

  await page.addInitScript(() => localStorage.clear());
  // The app may initialize local starter data; explicitly accept the ownership
  // confirmation so this test exercises the authenticated workspace flow.
  page.on("dialog", dialog => dialog.accept());
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const origin = request.headers().origin || "http://127.0.0.1:4173";
    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key",
      "Vary": "Origin"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }

    calls.push({ method: request.method(), path });
    const send = (body, status = 200) => route.fulfill({
      status,
      headers: { ...cors, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (path === "/api/auth/login") {
      await send({ user: { id: "snapshot-ui-user", email: "test@example.org", firstName: "Test", displayName: "Test" } });
    } else if (path === "/api/profile") {
      await send({ profile: { firstName: "Test", displayName: "Test" } });
    } else if (path === "/api/workspace" && request.method() === "GET") {
      await send({ revision: 0, projects: [], documents: [], deletions: [] });
    } else if (path === "/api/workspace/sync") {
      await send({ revision: 1 });
    } else if (path === "/api/organization") {
      await send({ organization: null });
    } else if (path === "/api/snapshots" && request.method() === "GET") {
      await send({ snapshots });
    } else if (path === "/api/snapshots" && request.method() === "POST") {
      const body = request.postDataJSON();
      expect(body.permissionConfirmed).toBe(true);
      expect(body.permissionBasis.length).toBeGreaterThanOrEqual(10);
      snapshots.push({
        id: "manual-test:hash12345678901234567890",
        title: body.title,
        url: body.url,
        metier: body.metier,
        text: body.text.slice(0, 240),
        contentHash: "a".repeat(64),
        collectedAt: "2026-12-25T10:00:00.000Z",
        revision: 1,
        sourceStatus: "unverified"
      });
      await send({ snapshot: { status: "created" } }, 201);
    } else if (path.startsWith("/api/snapshots/") && request.method() === "DELETE") {
      const id = decodeURIComponent(path.slice("/api/snapshots/".length));
      const index = snapshots.findIndex(item => item.id === id);
      if (index >= 0) snapshots.splice(index, 1);
      await send({ ok: true });
    } else {
      await send({});
    }
  });

  await page.goto("/?connexion=1", { waitUntil: "domcontentloaded" });
  await page.locator("#auth-email").fill("test@example.org");
  await page.locator("#auth-password").fill("TestPassword123!");
  await page.locator("#auth-submit").click();
  await expect(page.locator("#auth-gate")).toBeHidden();
  // On narrow viewports the sidebar is intentionally off-canvas until opened.
  const mobileMenu = page.locator("#mobile-menu");
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  await page.locator('[data-view="snapshots"]').click();
  await expect(page.locator("#snapshot-form")).toBeVisible();
  await expect(page.locator("#snapshot-list")).toContainText("Aucun snapshot enregistré");

  await page.locator("#snapshot-url").fill("https://docs.example.org/guide");
  await page.locator("#snapshot-title").fill("Guide administratif de test");
  await page.locator("#snapshot-metier").selectOption("administration");
  await page.locator("#snapshot-text").fill("Contenu de test autorisé pour vérifier le parcours d’import Snapshot.");
  await page.locator("#snapshot-permission").check();
  await page.locator("#snapshot-permission-basis").fill("Document de test dont je possède les droits.");
  await page.locator("#snapshot-submit").click();

  await expect(page.locator("#snapshot-feedback")).toContainText("Snapshot enregistré");
  await expect(page.locator("#snapshot-list")).toContainText("Guide administratif de test");
  await expect(page.locator("#snapshot-list")).toContainText("Non vérifié");
  expect(calls.some(call => call.method === "POST" && call.path === "/api/snapshots")).toBe(true);
});
