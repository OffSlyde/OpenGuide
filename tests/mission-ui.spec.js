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


test("l’assistant affiche honnêtement les capacités IA et recherche réellement disponibles", async ({ page }) => {
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/missions/capabilities", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    await route.fulfill({
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Vary": "Origin"
      },
      body: JSON.stringify({
        capabilities: [],
        limitations: [
          { id: "live-ai-provider", available: false, message: "Le fournisseur IA de cet environnement n’est pas configuré." },
          { id: "live-web-research", available: false, message: "La recherche documentaire en ligne n’est pas configurée." }
        ]
      })
    });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#chat-status")).toHaveText(
    "Prévisualisation : le service IA n’est pas encore activé. Les fonctions de conversation et de rédaction IA ne sont pas disponibles ici."
  );
});


test("le secrétariat ne prétend pas rédiger et ne lance aucune mission sans fournisseur IA", async ({ page }) => {
  let missionPosts = 0;
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/auth/me", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    await route.fulfill({
      status: 401,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Vary": "Origin" },
      body: JSON.stringify({ error: "Connexion requise." })
    });
  });
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/missions/capabilities", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    await route.fulfill({
      status: 200,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Vary": "Origin" },
      body: JSON.stringify({ capabilities: [], limitations: [
        { id: "live-ai-provider", available: false, message: "Le fournisseur IA de cet environnement n’est pas configuré." },
        { id: "live-web-research", available: false, message: "La recherche documentaire en ligne n’est pas configurée." }
      ] })
    });
  });
  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/missions", async route => {
    if (route.request().method() === "POST") missionPosts += 1;
    await route.fulfill({ status: 503, body: JSON.stringify({ error: "Une mission ne devrait pas être lancée." }) });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#auth-gate")).toBeVisible();
  await page.locator("#auth-gate").evaluate(element => { element.hidden = true; });
  if (await page.locator("#mobile-menu").isVisible()) await page.locator("#mobile-menu").click();
  await page.locator('[data-view="documents"]').click();
  await page.locator("#secretariat-prompt").fill("Demander un duplicata de facture au service facturation.");
  await page.locator("#secretariat-generate").click();
  await expect(page.locator("#secretariat-status")).toContainText("Le fournisseur IA de cet environnement n’est pas configuré.");
  expect(missionPosts).toBe(0);
  await expect(page.locator("#secretariat-preview")).toBeHidden();
});
