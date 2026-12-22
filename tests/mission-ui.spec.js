const { test, expect } = require("@playwright/test");

test("l'espace Missions exécute et affiche un résultat vérifié", async ({ page }) => {
  const mission = {
    id: "mission-test-1",
    title: "Calculer 125 multiplié par 8",
    goal: "Calcule 125 multiplié par 8",
    status: "completed",
    toolId: "math.calculate",
    input: { operation: "multiply", left: 125, right: 8 },
    plan: {
      version: 1,
      objective: "Calculer 125 multiplié par 8",
      strategy: "Utiliser l’outil autorisé puis recalculer indépendamment le résultat.",
      steps: [{
        id: "step-test-1",
        order: 1,
        toolId: "math.calculate",
        input: { operation: "multiply", left: 125, right: 8 },
        expectedOutput: { value: "number" },
        verification: "Recalculer le résultat à partir des entrées initiales."
      }]
    },
    result: { value: 1000 },
    verification: { passed: true, code: "VERIFIED", checks: ["output_schema", "operation_recomputed", "numeric_tolerance"] },
    createdAt: "2026-12-22T12:00:00.000Z",
    updatedAt: "2026-12-22T12:00:01.000Z",
    completedAt: "2026-12-22T12:00:01.000Z",
    steps: [],
    events: []
  };
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/auth/me", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
    } else {
      await route.fulfill({ status: 401, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Connexion requise." }) });
    }
  });
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/missions**", async route => {
    const request = route.request();
    const origin = request.headers().origin || "http://127.0.0.1:4173";
    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key",
      "Vary": "Origin"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
    } else if (request.method() === "POST") {
      await route.fulfill({ status: 201, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ mission, replayed: false }) });
    } else {
      await route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ missions: [{ id: mission.id, title: mission.title, status: mission.status, createdAt: mission.createdAt }] }) });
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#auth-gate")).toBeVisible();
  await page.locator("#auth-gate").evaluate(element => { element.hidden = true; });
  if (await page.locator("#mobile-menu").isVisible()) {
    await page.locator("#mobile-menu").click();
  }
  await page.locator('[data-view="missions"]').click();
  await expect(page.locator("#view-missions")).toHaveClass(/active/);
  await expect(page.locator("#mission-task")).toBeVisible();
  await page.locator("#mission-task").fill("Calcule 125 multiplié par 8");
  await page.locator("#mission-submit").click();
  await expect(page.locator("#mission-detail-status")).toHaveText("Terminée");
  await expect(page.locator(".mission-result-value strong")).toHaveText("1 000");
  await expect(page.locator(".mission-verification")).toContainText("Résultat vérifié");
  await expect(page.locator("#mission-history-list")).toContainText("Calculer 125 multiplié par 8");
});


test("une nouvelle tentative réutilise la même clé d’idempotence après une erreur réseau/API", async ({ page }) => {
  const mission = {
    id: "mission-retry-1",
    title: "Calculer 125 multiplié par 8",
    goal: "Calcule 125 multiplié par 8",
    status: "completed",
    toolId: "math.calculate",
    input: { operation: "multiply", left: 125, right: 8 },
    plan: { version: 1, objective: "Calculer 125 multiplié par 8", strategy: "Calcul vérifié.", steps: [{
      id: "step-retry-1", order: 1, toolId: "math.calculate",
      input: { operation: "multiply", left: 125, right: 8 },
      expectedOutput: { value: "number" }, verification: "Recalcul indépendant."
    }] },
    result: { value: 1000 },
    verification: { passed: true, code: "VERIFIED", checks: ["output_schema", "operation_recomputed"] },
    createdAt: "2026-12-22T12:00:00.000Z",
    updatedAt: "2026-12-22T12:00:01.000Z",
    completedAt: "2026-12-22T12:00:01.000Z",
    steps: [], events: []
  };
  const keys = [];
  let postCount = 0;
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/auth/me", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" };
    if (route.request().method() === "OPTIONS") await route.fulfill({ status: 204, headers: cors });
    else await route.fulfill({ status: 401, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Connexion requise." }) });
  });
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/missions**", async route => {
    const request = route.request();
    const origin = request.headers().origin || "http://127.0.0.1:4173";
    const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key", "Vary": "Origin" };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
    } else if (request.method() === "POST") {
      keys.push(request.headers()["idempotency-key"]);
      postCount += 1;
      if (postCount === 1) {
        await route.fulfill({ status: 503, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Service momentanément indisponible." }) });
      } else {
        await route.fulfill({ status: 201, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ mission, replayed: false }) });
      }
    } else {
      await route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ missions: [{ id: mission.id, title: mission.title, status: mission.status, createdAt: mission.createdAt }] }) });
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#auth-gate")).toBeVisible();
  await page.locator("#auth-gate").evaluate(element => { element.hidden = true; });
  if (await page.locator("#mobile-menu").isVisible()) await page.locator("#mobile-menu").click();
  await page.locator('[data-view="missions"]').click();
  await page.locator("#mission-task").fill("Calcule 125 multiplié par 8");
  await page.locator("#mission-submit").click();
  await expect(page.locator("#mission-feedback")).toContainText("Service momentanément indisponible.");
  await page.locator("#mission-submit").click();
  await expect(page.locator("#mission-detail-status")).toHaveText("Terminée");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});


test("le mode recherche affiche les preuves fictives, les contradictions et neutralise le HTML des sources", async ({ page }) => {
  const hostileExcerpt = '<img src=x onerror="window.__researchInjected=true">';
  const report = {
    version: 1,
    question: "Quel est l’intervalle de remplacement du liquide de frein ?",
    metier: "automotive",
    status: "conflicting",
    generatedAt: "2026-12-22T12:00:00.000Z",
    sources: [
      { id: "source-a", url: "https://docs.example.test/a", title: "Fiche d’entretien A", publisher: "Source fictive A", publishedAt: "2025-01-15T09:00:00.000Z", retrievedAt: "2026-01-01T10:00:00.000Z", scope: { vehicle: "DemoCar 2020" } },
      { id: "source-b", url: "javascript:alert(1)", title: "Fiche d’entretien B", publisher: "Source fictive B", publishedAt: "2025-02-10T09:00:00.000Z", retrievedAt: "2026-01-01T10:00:00.000Z", scope: { vehicle: "DemoCar 2020" } }
    ],
    claims: [{
      id: "brake-fluid",
      text: "Intervalle de remplacement du liquide de frein",
      status: "conflicting",
      evidence: [
        { sourceId: "source-a", url: "https://docs.example.test/a", excerpt: "remplacement tous les 24 mois", value: "24 mois", publishedAt: "2025-01-15T09:00:00.000Z" },
        { sourceId: "source-b", url: "javascript:alert(1)", excerpt: hostileExcerpt, value: "36 mois", publishedAt: "2025-02-10T09:00:00.000Z" }
      ]
    }]
  };
  const mission = {
    id: "research-ui-1",
    title: "Recherche : intervalle de remplacement du liquide de frein",
    goal: report.question,
    status: "completed",
    toolId: "research.evidence",
    input: { version: 1, text: report.question, metier: "automotive", scope: { vehicle: "DemoCar 2020" }, maxSources: 5 },
    plan: { version: 1, objective: report.question, strategy: "Comparer les sources et préserver les contradictions.", steps: [{ id: "research-step", order: 1, toolId: "research.evidence", input: {}, verification: "Vérifier les liens entre preuves et sources." }] },
    result: report,
    verification: { passed: true, checks: ["source_schema", "excerpt_source_linkage"], researchStatus: "conflicting" },
    createdAt: "2026-12-22T12:00:00.000Z",
    updatedAt: "2026-12-22T12:00:01.000Z",
    completedAt: "2026-12-22T12:00:01.000Z",
    steps: [], events: []
  };
  let postedQuestion;
  let postedKey;
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/auth/me", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" };
    if (route.request().method() === "OPTIONS") await route.fulfill({ status: 204, headers: cors });
    else await route.fulfill({ status: 401, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Connexion requise." }) });
  });
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/missions**", async route => {
    const request = route.request();
    const origin = request.headers().origin || "http://127.0.0.1:4173";
    const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key", "Vary": "Origin" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() === "POST") {
      const body = request.postDataJSON();
      postedQuestion = body.research;
      postedKey = request.headers()["idempotency-key"];
      return route.fulfill({ status: 201, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ mission, replayed: false }) });
    }
    return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ missions: [{ id: mission.id, title: mission.title, status: mission.status, toolId: mission.toolId, createdAt: mission.createdAt }] }) });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#auth-gate")).toBeVisible();
  await page.locator("#auth-gate").evaluate(element => { element.hidden = true; });
  if (await page.locator("#mobile-menu").isVisible()) await page.locator("#mobile-menu").click();
  await page.locator('[data-view="missions"]').click();
  await page.locator("#mission-mode-research").click();
  await expect(page.locator("#research-task-form")).toBeVisible();
  await expect(page.locator(".research-demo-notice")).toContainText("sources fictives");
  await expect(page.locator("#research-metier option")).toHaveCount(2);
  await page.locator("#research-question").fill(report.question);
  await page.locator("#research-scope").fill("DemoCar 2020");
  await page.locator("#research-submit").click();

  await expect(page.locator(".research-status-conflicting").first()).toContainText("Sources contradictoires");
  await expect(page.locator(".research-evidence-value")).toHaveText(["24 mois", "36 mois"]);
  await expect(page.locator(".research-source-link")).toHaveCount(1);
  await expect(page.locator(".research-evidence-card")).toContainText("Fiche d’entretien B");
  await expect(page.locator(".research-evidence-card")).toContainText("Lien source indisponible ou non sécurisé.");
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(page.locator(".research-demo-disclaimer")).toContainText("Aucune page Web réelle");
  await expect(page.locator(".research-evidence-card img")).toHaveCount(0);
  expect(await page.evaluate(() => window.__researchInjected)).toBeUndefined();
  expect(postedKey).toBeTruthy();
  expect(postedQuestion).toEqual({
    version: 1,
    text: report.question,
    metier: "automotive",
    scope: { vehicle: "DemoCar 2020" },
    maxSources: 5
  });
});


test("une nouvelle tentative de recherche réutilise la même clé après une erreur API", async ({ page }) => {
  const mission = {
    id: "research-retry-1",
    title: "Recherche : intervalle de remplacement",
    goal: "Intervalle de remplacement du liquide de frein",
    status: "completed",
    toolId: "research.evidence",
    result: { version: 1, question: "Intervalle de remplacement du liquide de frein", metier: "automotive", status: "conflicting", generatedAt: "2026-12-22T12:00:00.000Z", sources: [], claims: [] },
    verification: { passed: true, checks: ["source_schema"], researchStatus: "conflicting" },
    createdAt: "2026-12-22T12:00:00.000Z",
    updatedAt: "2026-12-22T12:00:01.000Z"
  };
  const keys = [];
  let postCount = 0;
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/auth/me", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" };
    if (route.request().method() === "OPTIONS") await route.fulfill({ status: 204, headers: cors });
    else await route.fulfill({ status: 401, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Connexion requise." }) });
  });
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/missions**", async route => {
    const request = route.request();
    const origin = request.headers().origin || "http://127.0.0.1:4173";
    const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key", "Vary": "Origin" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() === "POST") {
      keys.push(request.headers()["idempotency-key"]);
      postCount += 1;
      if (postCount === 1) return route.fulfill({ status: 503, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Service momentanément indisponible." }) });
      return route.fulfill({ status: 201, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ mission, replayed: false }) });
    }
    return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ missions: [] }) });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#auth-gate")).toBeVisible();
  await page.locator("#auth-gate").evaluate(element => { element.hidden = true; });
  if (await page.locator("#mobile-menu").isVisible()) await page.locator("#mobile-menu").click();
  await page.locator('[data-view="missions"]').click();
  await page.locator("#mission-mode-research").click();
  await page.locator("#research-question").fill("Intervalle de remplacement du liquide de frein");
  await page.locator("#research-submit").click();
  await expect(page.locator("#research-feedback")).toContainText("Service momentanément indisponible.");
  await page.locator("#research-submit").click();
  await expect(page.locator("#research-feedback")).toContainText("Démonstration terminée");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});
