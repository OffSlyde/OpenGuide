const { test, expect } = require("@playwright/test");

test("l'espace de connexion ERGAVO se charge", async ({ page }) => {
  const pageErrors = [];
  const failedLocalAssets = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("response", response => {
    const url = response.url();
    if ((url.includes("/app.js") || url.includes("/style.css")) && response.status() >= 400) {
      failedLocalAssets.push({ url, status: response.status() });
    }
  });

  await page.route("https://openguide-api.7dwmf9z454.workers.dev/api/missions/capabilities", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    await route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Content-Type": "application/json", "Vary": "Origin" }, body: JSON.stringify({ capabilities: [], limitations: [{ id: "live-ai-provider", available: false, message: "Non configuré" }, { id: "live-web-research", available: false, message: "Non configurée" }] }) });
  });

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

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveTitle(/ERGAVO/i);
  await expect(page.locator("#auth-gate")).toBeVisible();
  await expect(page.locator("#auth-form")).toBeVisible();
  await expect(page.locator("#auth-email")).toHaveAttribute("type", "email");
  await expect(page.locator("#auth-password")).toHaveAttribute("minlength", "8");
  await expect(page.locator('[data-auth-mode="login"]')).toBeVisible();
  await expect(page.locator('[data-auth-mode="register"]')).toBeVisible();

  expect(failedLocalAssets, "Les fichiers principaux doivent être chargés").toEqual([]);
  expect(pageErrors, "Aucune erreur JavaScript ne doit survenir au chargement").toEqual([]);
});

test("le formulaire d'inscription affiche les bons libellés", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#auth-gate")).toBeVisible();
  await page.locator('[data-auth-mode="register"]').click();
  await expect(page.locator("#auth-title")).toHaveText("Créez votre espace professionnel.");
  await expect(page.locator("#auth-submit")).toContainText("Créer mon compte");
  await expect(page.locator("#auth-password")).toHaveAttribute("autocomplete", "new-password");
  await expect(page.locator("#password-rules")).toBeVisible();
  for (const rule of ["length", "uppercase", "lowercase", "number", "special"]) {
    await expect(page.locator('[data-password-rule="'+rule+'"]')).toHaveClass(/missing/);
  }
  await page.locator("#auth-password").fill("Ergavo");
  await expect(page.locator('[data-password-rule="uppercase"]')).toHaveClass(/valid/);
  await expect(page.locator('[data-password-rule="lowercase"]')).toHaveClass(/valid/);
  await expect(page.locator('[data-password-rule="length"]')).toHaveClass(/missing/);
  await page.locator("#auth-password").fill("Ergavo2026!");
  for (const rule of ["length", "uppercase", "lowercase", "number", "special"]) {
    await expect(page.locator('[data-password-rule="'+rule+'"]')).toHaveClass(/valid/);
  }
});

test("le mode preview conserve les appels API sur sa propre origine", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const bases = await page.evaluate(() => ({
    preview: resolveApiBase(
      "ergavo-preview.7dwmf9z454.workers.dev",
      "https://ergavo-preview.7dwmf9z454.workers.dev"
    ),
    production: resolveApiBase(
      "openguide.7dwmf9z454.workers.dev",
      "https://openguide.7dwmf9z454.workers.dev"
    ),
    insecurePreview: resolveApiBase(
      "ergavo-preview.7dwmf9z454.workers.dev",
      "http://ergavo-preview.7dwmf9z454.workers.dev"
    )
  }));
  expect(bases.preview).toBe("https://ergavo-preview.7dwmf9z454.workers.dev/api");
  expect(bases.production).toBe("https://openguide-api.7dwmf9z454.workers.dev/api");
  expect(bases.insecurePreview).toBe("https://openguide-api.7dwmf9z454.workers.dev/api");
});

test("un changement de compte ne synchronise jamais le cache local du compte précédent", async ({ page }) => {
  let syncedWorkspace = null;
  await page.addInitScript(() => {
    localStorage.setItem("openguide.workspace.owner.v1", "user-previous");
    localStorage.setItem("openguide.documents.v1", JSON.stringify([{
      id: "old-private-doc", title: "Document privé ancien compte",
      body: "Contenu qui ne doit jamais être transféré.", updatedAt: Date.now()
    }]));
    localStorage.setItem("openguide.projects.v1", JSON.stringify([]));
  });
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const cors = {
      "Access-Control-Allow-Origin": request.headers().origin || "http://127.0.0.1:4173",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Content-Type": "application/json"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (path.endsWith("/auth/me")) {
      await route.fulfill({ status: 401, headers: cors, body: JSON.stringify({ error: "Connexion requise." }) });
    } else if (path.endsWith("/auth/login")) {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ user: { id: "user-new", email: "new@example.test" } }) });
    } else if (path.endsWith("/profile")) {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ profile: {} }) });
    } else if (path.endsWith("/workspace") && request.method() === "GET") {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ revision: 0, projects: [], documents: [], deletions: [] }) });
    } else if (path.endsWith("/workspace/sync") && request.method() === "PUT") {
      syncedWorkspace = request.postDataJSON();
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ revision: 1 }) });
    } else {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({}) });
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator("#auth-email").fill("new@example.test");
  await page.locator("#auth-password").fill("ExamplePassword1!");
  await page.locator("#auth-submit").click();
  await expect.poll(() => syncedWorkspace).not.toBeNull();
  expect(syncedWorkspace.documents).toEqual([]);
  expect(syncedWorkspace.projects).toEqual([]);
  await expect(page.locator("#auth-gate")).toBeHidden();
});


test("les documents locaux sans propriétaire ne sont pas transférés sans confirmation", async ({ page }) => {
  let syncCount = 0;
  let logoutCount = 0;
  await page.addInitScript(() => {
    localStorage.removeItem("openguide.workspace.owner.v1");
    localStorage.setItem("openguide.documents.v1", JSON.stringify([{
      id: "legacy-local-doc", title: "Ancien document local",
      body: "Contenu à conserver.", updatedAt: Date.now()
    }]));
    localStorage.setItem("openguide.projects.v1", JSON.stringify([]));
  });
  page.on("dialog", dialog => dialog.dismiss());
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const cors = {
      "Access-Control-Allow-Origin": request.headers().origin || "http://127.0.0.1:4173",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Content-Type": "application/json"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
    } else if (path.endsWith("/auth/me")) {
      await route.fulfill({ status: 401, headers: cors, body: JSON.stringify({ error: "Connexion requise." }) });
    } else if (path.endsWith("/auth/login")) {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ user: { id: "user-new", email: "new@example.test" } }) });
    } else if (path.endsWith("/auth/logout")) {
      logoutCount += 1;
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ ok: true }) });
    } else if (path.endsWith("/workspace/sync") && request.method() === "PUT") {
      syncCount += 1;
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ revision: 1 }) });
    } else {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ profile: {}, revision: 0, projects: [], documents: [], deletions: [] }) });
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator("#auth-email").fill("new@example.test");
  await page.locator("#auth-password").fill("ExamplePassword1!");
  await page.locator("#auth-submit").click();
  await expect(page.locator("#auth-status")).toContainText("Connexion annulée");
  expect(syncCount).toBe(0);
  expect(logoutCount).toBe(1);
  const localState = await page.evaluate(() => ({
    owner: localStorage.getItem("openguide.workspace.owner.v1"),
    documents: JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]")
  }));
  expect(localState.owner).toBeNull();
  expect(localState.documents).toHaveLength(1);
  expect(localState.documents[0].id).toBe("legacy-local-doc");
  await expect(page.locator("#auth-gate")).toBeVisible();
});


test("la mise en page reste dans la largeur visible sur les formats mobiles et desktop", async ({ page }) => {
  const viewports = [
    { width: 320, height: 640 },
    { width: 360, height: 800 },
    { width: 375, height: 812 },
    { width: 390, height: 844 },
    { width: 393, height: 852 }, // iPhone 15 Pro
    { width: 430, height: 932 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1440, height: 900 }
  ];
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    document.querySelector("#auth-gate")?.setAttribute("hidden", "");
    document.querySelector("#app-shell")?.style.setProperty("display", "block", "important");
  });
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const layout = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      title: (() => {
        const node = document.querySelector("#view-overview h1");
        if (!node) return null;
        const rect = node.getBoundingClientRect();
        return { left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) };
      })()
    }));
    expect(layout.document, `Débordement horizontal à ${viewport.width}px`).toBeLessThanOrEqual(layout.viewport);
    expect(layout.body, `Débordement du body à ${viewport.width}px`).toBeLessThanOrEqual(layout.viewport);
    expect(layout.title?.left ?? 0, `Titre coupé à gauche à ${viewport.width}px`).toBeGreaterThanOrEqual(0);
    expect(layout.title?.right ?? viewport.width, `Titre coupé à droite à ${viewport.width}px`).toBeLessThanOrEqual(viewport.width + 1);
  }
});


test("les capacités de mission affichent les disponibilités réelles du serveur", async ({ page }) => {
  const capabilityRequests = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const cors = {
      "Access-Control-Allow-Origin": request.headers().origin || "http://127.0.0.1:4173",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Content-Type": "application/json"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
    } else if (path.endsWith("/auth/me")) {
      await route.fulfill({ status: 401, headers: cors, body: JSON.stringify({ error: "Connexion requise." }) });
    } else if (path.endsWith("/auth/login")) {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ user: { id: "capability-user", email: "capability@example.test" } }) });
    } else if (path.endsWith("/profile")) {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ profile: {} }) });
    } else if (path.endsWith("/workspace") && request.method() === "GET") {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ revision: 0, projects: [], documents: [], deletions: [] }) });
    } else if (path.endsWith("/workspace/sync")) {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ revision: 1 }) });
    } else if (path.endsWith("/missions/capabilities")) {
      capabilityRequests.push(path);
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({
        capabilities: [{ id: "math.calculate", operations: ["add", "subtract", "multiply", "divide"] }],
        limitations: [
          { id: "live-ai-provider", available: false, message: "Le fournisseur IA de cet environnement n’est pas configuré." },
          { id: "live-web-research", available: false, message: "La recherche documentaire en ligne n’est pas configurée." }
        ]
      }) });
    } else if (path.endsWith("/missions")) {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ missions: [] }) });
    } else {
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify({}) });
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator("#auth-email").fill("capability@example.test");
  await page.locator("#auth-password").fill("ExamplePassword1!");
  await page.locator("#auth-submit").click();
  await expect(page.locator("#auth-gate")).toBeHidden();
  if ((page.viewportSize()?.width || 0) <= 760) {
    await page.locator("#mobile-menu").click();
    await expect(page.locator("#sidebar")).toHaveClass(/open/);
  }
  await page.locator('[data-view="missions"]').click();
  await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
  await expect(page.locator("#mission-capabilities-list")).toContainText("Outil de calcul");
  await expect(page.locator("#mission-capabilities-list")).toContainText("Disponible");
  await expect(page.locator("#mission-capabilities-list")).toContainText("Assistant IA");
  await expect(page.locator("#mission-capabilities-list")).toContainText("Indisponible");
  await expect(page.locator("#mission-capabilities-list")).toContainText("Recherche documentaire en ligne");
  expect(capabilityRequests).toHaveLength(1);
});


test("un conflit de synchronisation conserve une copie locale de sécurité", async ({ page }) => {
  let syncAttempts = 0;
  await page.addInitScript(() => {
    localStorage.setItem("openguide.workspace.owner.v1", "conflict-user");
    localStorage.setItem("openguide.documents.v1", JSON.stringify([{
      id: "local-unsynced-doc", title: "Document local non synchronisé",
      body: "Contenu local à préserver.", updatedAt: Date.now()
    }]));
    localStorage.setItem("openguide.projects.v1", JSON.stringify([]));
    localStorage.setItem("openguide.deletions.v1", JSON.stringify([]));
  });
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const origin = request.headers().origin || "http://127.0.0.1:4173";
    const headers = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Content-Type": "application/json"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
    } else if (path.endsWith("/auth/me")) {
      await route.fulfill({ status: 401, headers, body: JSON.stringify({ error: "Connexion requise." }) });
    } else if (path.endsWith("/auth/login")) {
      await route.fulfill({ status: 200, headers, body: JSON.stringify({ user: { id: "conflict-user", email: "conflict@example.test" } }) });
    } else if (path.endsWith("/profile") && request.method() === "GET") {
      await route.fulfill({ status: 200, headers, body: JSON.stringify({ profile: {} }) });
    } else if (path.endsWith("/workspace") && request.method() === "GET") {
      await route.fulfill({ status: 200, headers, body: JSON.stringify({ revision: 4, projects: [], documents: [], deletions: [] }) });
    } else if (path.endsWith("/workspace/sync") && request.method() === "PUT") {
      syncAttempts += 1;
      await route.fulfill({ status: 409, headers, body: JSON.stringify({ error: "Cet espace a été modifié depuis votre dernière synchronisation. Rechargez la page." }) });
    } else {
      await route.fulfill({ status: 200, headers, body: JSON.stringify({}) });
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator("#auth-email").fill("conflict@example.test");
  await page.locator("#auth-password").fill("ExamplePassword1!");
  await page.locator("#auth-submit").click();

  await expect.poll(() => syncAttempts).toBe(1);
  const state = await page.evaluate(() => ({
    backup: JSON.parse(localStorage.getItem("ergavo.workspace.conflict-backup.v1") || "null"),
    documents: JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]")
  }));
  expect(state.backup).not.toBeNull();
  expect(state.backup.ownerId).toBe("conflict-user");
  expect(state.backup.documents[0].id).toBe("local-unsynced-doc");
  expect(state.documents[0].body).toBe("Contenu local à préserver.");
  await expect(page.locator("#toast")).toContainText("Ne rechargez pas la page");
});


test("une sauvegarde avec des identifiants en double est rejetée sans modifier l’espace local", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("openguide.projects.v1", JSON.stringify([{ id: "existing-project", name: "Projet existant", description: "" }]));
    localStorage.setItem("openguide.documents.v1", JSON.stringify([{ id: "existing-document", title: "Document existant", body: "Contenu intact." }]));
  });
  await page.route("**/api/**", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Content-Type": "application/json", "Vary": "Origin" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    return route.fulfill({ status: 401, headers, body: JSON.stringify({ error: "Connexion requise." }) });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const invalidBackup = {
    format: "openguide-workspace-backup",
    version: 2,
    projects: [
      { id: "duplicate-project", name: "Projet A", description: "" },
      { id: "duplicate-project", name: "Projet B", description: "" }
    ],
    documents: [],
    deletions: []
  };
  await page.locator("#import-backup").setInputFiles({
    name: "sauvegarde-invalide.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(invalidBackup))
  });
  await expect(page.locator("#backup-status")).toContainText("identifiants vides ou en double");
  const state = await page.evaluate(() => ({
    projects: JSON.parse(localStorage.getItem("openguide.projects.v1") || "[]"),
    documents: JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]")
  }));
  expect(state.projects).toEqual([{ id: "existing-project", name: "Projet existant", description: "" }]);
  expect(state.documents[0].body).toBe("Contenu intact.");
});


test("une sauvegarde valide ajoute les nouveaux éléments sans écraser les éléments existants", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("openguide.projects.v1", JSON.stringify([{ id: "existing-project", name: "Projet existant", description: "" }]));
    localStorage.setItem("openguide.documents.v1", JSON.stringify([{ id: "existing-document", title: "Document existant", body: "Version locale conservée." }]));
  });
  await page.route("**/api/**", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Content-Type": "application/json", "Vary": "Origin" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    return route.fulfill({ status: 401, headers, body: JSON.stringify({ error: "Connexion requise." }) });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  page.on("dialog", dialog => dialog.accept());
  const validBackup = {
    format: "openguide-workspace-backup",
    version: 2,
    createdAt: new Date().toISOString(),
    projects: [{ id: "new-project", name: "Nouveau projet", description: "Import de test" }],
    documents: [{ id: "new-document", title: "Nouveau document", body: "Contenu importé.", projectId: "new-project" }],
    deletions: []
  };
  await page.locator("#import-backup").setInputFiles({
    name: "sauvegarde-valide.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(validBackup))
  });
  await expect(page.locator("#backup-status")).toContainText("Import terminé");
  const state = await page.evaluate(() => ({
    projects: JSON.parse(localStorage.getItem("openguide.projects.v1") || "[]"),
    documents: JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]")
  }));
  expect(state.projects.map(item => item.id)).toEqual(["existing-project", "new-project"]);
  expect(state.documents.find(item => item.id === "existing-document").body).toBe("Version locale conservée.");
  expect(state.documents.find(item => item.id === "new-document").body).toBe("Contenu importé.");
});


test("une sauvegarde avec des dates invalides ou des références orphelines est rejetée", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("openguide.projects.v1", JSON.stringify([{ id: "safe-project", name: "Projet conservé", description: "" }]));
    localStorage.setItem("openguide.documents.v1", JSON.stringify([{ id: "safe-document", title: "Document conservé", body: "Données intactes." }]));
  });
  await page.route("**/api/**", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Content-Type": "application/json", "Vary": "Origin" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    return route.fulfill({ status: 401, headers, body: JSON.stringify({ error: "Connexion requise." }) });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const invalidBackups = [
    {
      format: "openguide-workspace-backup", version: 2,
      projects: [{ id: "bad-date", name: "Projet date invalide", description: "", createdAt: "pas-une-date" }],
      documents: [], deletions: []
    },
    {
      format: "openguide-workspace-backup", version: 2,
      projects: [],
      documents: [{ id: "orphan-document", title: "Document orphelin", body: "Texte", projectId: "missing-project" }],
      deletions: []
    }
  ];
  for (const [index, backup] of invalidBackups.entries()) {
    await page.locator("#import-backup").setInputFiles({
      name: `sauvegarde-invalide-${index}.json`,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup))
    });
    await expect(page.locator("#backup-status")).toContainText(index === 0 ? "incomplets ou invalides" : "projet absent");
  }
  const state = await page.evaluate(() => ({
    projects: JSON.parse(localStorage.getItem("openguide.projects.v1") || "[]"),
    documents: JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]")
  }));
  expect(state.projects).toEqual([{ id: "safe-project", name: "Projet conservé", description: "" }]);
  expect(state.documents[0].body).toBe("Données intactes.");
});


test("le cycle de vie d’un document couvre création, modification, historique et export", async ({ page }) => {
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = {
      "Access-Control-Allow-Origin": request.headers().origin || "http://127.0.0.1:4173",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json",
      "Vary": "Origin"
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path.endsWith("/auth/me")) return route.fulfill({ status: 401, headers, body: JSON.stringify({ error: "Connexion requise." }) });
    if (path.endsWith("/auth/login")) return route.fulfill({ status: 200, headers, body: JSON.stringify({ user: { id: "document-test-user", email: "documents@example.test" } }) });
    if (path.endsWith("/profile")) return route.fulfill({ status: 200, headers, body: JSON.stringify({ profile: {} }) });
    if (path.endsWith("/workspace") && request.method() === "GET") return route.fulfill({ status: 200, headers, body: JSON.stringify({ revision: 0, projects: [], documents: [], deletions: [] }) });
    if (path.endsWith("/workspace/sync")) return route.fulfill({ status: 200, headers, body: JSON.stringify({ revision: 1 }) });
    return route.fulfill({ status: 200, headers, body: JSON.stringify({}) });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator("#auth-email").fill("documents@example.test");
  await page.locator("#auth-password").fill("ExamplePassword1!");
  await page.locator("#auth-submit").click();
  await expect(page.locator("#auth-gate")).toBeHidden();
  if ((page.viewportSize()?.width || 0) <= 760) {
    await page.locator("#mobile-menu").click();
    await expect(page.locator("#sidebar")).toHaveClass(/open/);
  }
  await page.locator('[data-view="documents"]').click();
  await page.locator("#new-document").click();

  await page.locator("#document-title").fill("Compte rendu initial");
  await page.locator("#document-body").fill("Première version du document.");
  await page.locator("#save-document").click();
  await expect(page.locator("#editor-status")).toContainText("Enregistré");

  await page.locator("#document-title").fill("Compte rendu final");
  await page.locator("#document-body").fill("Version finale vérifiée.");
  await page.locator("#save-document").click();
  await page.locator("#history-document").click();
  await expect(page.locator("#version-history-panel")).toBeVisible();
  await expect(page.locator("#version-history-list")).toContainText("Compte rendu initial");
  await expect(page.locator("#version-history-list")).toContainText("Première version du document.");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export-document").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^Compte-rendu-final\.txt$/);

  page.on("dialog", dialog => dialog.accept());
  await page.locator("#version-history-list button").first().click();
  await expect(page.locator("#document-title")).toHaveValue("Compte rendu initial");
  await expect(page.locator("#document-body")).toHaveValue("Première version du document.");
  await page.locator("#save-document").click();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]"));
  expect(saved).toHaveLength(1);
  expect(saved[0].title).toBe("Compte rendu initial");
  expect(saved[0].body).toBe("Première version du document.");
  expect(saved[0].history.some(version => version.title === "Compte rendu final")).toBeTruthy();
});


async function openDocumentsWithMockedSession(page) {
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = {
      "Access-Control-Allow-Origin": request.headers().origin || "http://127.0.0.1:4173",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json",
      "Vary": "Origin"
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (path.endsWith("/auth/me")) return route.fulfill({ status: 401, headers, body: JSON.stringify({ error: "Connexion requise." }) });
    if (path.endsWith("/auth/login")) return route.fulfill({ status: 200, headers, body: JSON.stringify({ user: { id: "import-test-user", email: "imports@example.test" } }) });
    if (path.endsWith("/profile")) return route.fulfill({ status: 200, headers, body: JSON.stringify({ profile: {} }) });
    if (path.endsWith("/workspace") && request.method() === "GET") return route.fulfill({ status: 200, headers, body: JSON.stringify({ revision: 0, projects: [], documents: [], deletions: [] }) });
    if (path.endsWith("/workspace/sync")) return route.fulfill({ status: 200, headers, body: JSON.stringify({ revision: 1 }) });
    return route.fulfill({ status: 200, headers, body: JSON.stringify({}) });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator("#auth-email").fill("imports@example.test");
  await page.locator("#auth-password").fill("ExamplePassword1!");
  await page.locator("#auth-submit").click();
  await expect(page.locator("#auth-gate")).toBeHidden();
  if ((page.viewportSize()?.width || 0) <= 760) {
    await page.locator("#mobile-menu").click();
    await expect(page.locator("#sidebar")).toHaveClass(/open/);
  }
  await page.locator('[data-view="documents"]').click();
}

test("l’import TXT crée un document avec le contenu exact et le conserve localement", async ({ page }) => {
  await openDocumentsWithMockedSession(page);
  await page.locator("#import-document").setInputFiles({
    name: "notes-reunion.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Décision validée.\\nAction : envoyer le compte rendu.")
  });
  await expect(page.locator("#document-title")).toHaveValue("notes-reunion");
  await expect(page.locator("#document-body")).toHaveValue("Décision validée.\\nAction : envoyer le compte rendu.");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]"));
  expect(saved).toHaveLength(1);
  expect(saved[0].title).toBe("notes-reunion");
  expect(saved[0].body).toContain("Action : envoyer le compte rendu.");
});

test("l’import Word extrait le texte et signale clairement les limites de mise en page", async ({ page }) => {
  await openDocumentsWithMockedSession(page);
  await page.evaluate(() => {
    window.mammoth = { extractRawText: async () => ({ value: "Objet : intervention\\nLe contrôle est terminé." }) };
  });
  await page.locator("#import-document").setInputFiles({
    name: "rapport-intervention.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.from("mock-docx")
  });
  await expect(page.locator("#document-title")).toHaveValue("rapport-intervention");
  await expect(page.locator("#document-body")).toHaveValue(/Objet : intervention/);
  await expect(page.locator("#document-body")).toHaveValue(/La mise en page et les tableaux peuvent nécessiter une vérification\./);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]"));
  expect(saved[0].body).toContain("Le contrôle est terminé.");
});

test("l’import PDF extrait le texte des pages et conserve le document", async ({ page }) => {
  await openDocumentsWithMockedSession(page);
  await page.evaluate(() => {
    window.pdfjsLib = {
      getDocument: () => ({ promise: Promise.resolve({
        numPages: 2,
        getPage: async number => ({ getTextContent: async () => ({ items: [{ str: number === 1 ? "Diagnostic initial" : "Résultat conforme" }] }) })
      }) })
    };
  });
  await page.locator("#import-document").setInputFiles({
    name: "diagnostic.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-mock")
  });
  await expect(page.locator("#document-title")).toHaveValue("diagnostic");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]"));
  expect(saved).toHaveLength(1);
  expect(saved[0].body).toContain("Page 1\nDiagnostic initial");
  expect(saved[0].body).toContain("Page 2\nRésultat conforme");
});

test("un projet accueille un document et la sauvegarde exporte leur relation", async ({ page }) => {
  await openDocumentsWithMockedSession(page);
  if ((page.viewportSize()?.width || 0) <= 760) {
    await page.locator("#mobile-menu").click();
    await expect(page.locator("#sidebar")).toHaveClass(/open/);
  }
  await page.locator('[data-view="projects"]').click();
  await page.locator("#new-project").click();
  await page.locator("#project-name").fill("Dossier atelier");
  await page.locator("#project-description").fill("Suivi des interventions");
  await page.locator("#project-form button[type=submit]").click();
  const projectCard = page.locator("#project-grid .project-card").filter({ hasText: "Dossier atelier" });
  await expect(projectCard).toBeVisible();
  await projectCard.locator(".project-create").click();
  await expect(page.locator("#document-title")).toHaveValue("Nouveau document");
  await expect(page.locator("#document-project")).toHaveValue(/.+/);
  const projectId = await page.locator("#document-project").inputValue();
  await page.locator("#document-title").fill("Rapport atelier");
  await page.locator("#document-body").fill("Contrôle terminé, pièces vérifiées.");
  await page.locator("#save-document").click();
  await expect(page.locator("#editor-status")).toContainText("Enregistré");

  const localState = await page.evaluate(() => ({
    projects: JSON.parse(localStorage.getItem("openguide.projects.v1") || "[]"),
    documents: JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]")
  }));
  expect(localState.projects).toHaveLength(1);
  expect(localState.projects[0].name).toBe("Dossier atelier");
  expect(localState.documents).toHaveLength(1);
  expect(localState.documents[0].projectId).toBe(projectId);
  expect(localState.documents[0].projectName).toBe("Dossier atelier");

  if ((page.viewportSize()?.width || 0) <= 760) {
    await page.locator("#mobile-menu").click();
    await expect(page.locator("#sidebar")).toHaveClass(/open/);
  }
  await page.locator('[data-view="settings"]').click();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export-backup").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^openguide-sauvegarde-.*\.json$/);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const backup = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  expect(backup.format).toBe("openguide-workspace-backup");
  expect(backup.version).toBe(2);
  expect(backup.projects).toHaveLength(1);
  expect(backup.documents).toHaveLength(1);
  expect(backup.documents[0].projectId).toBe(backup.projects[0].id);
  expect(backup.documents[0].body).toContain("Contrôle terminé");
});

test("une sauvegarde restaure un projet, ses documents et leur historique", async ({ page }) => {
  await page.route("**/api/**", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Content-Type": "application/json", "Vary": "Origin" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    return route.fulfill({ status: 401, headers, body: JSON.stringify({ error: "Connexion requise." }) });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  page.on("dialog", dialog => dialog.accept());
  const backup = {
    format: "openguide-workspace-backup",
    version: 2,
    createdAt: new Date().toISOString(),
    projects: [{ id: "restored-project", name: "Projet restauré", description: "Sauvegarde restaurée", createdAt: new Date().toISOString() }],
    documents: [{
      id: "restored-document",
      title: "Document restauré",
      body: "Version actuelle restaurée.",
      projectId: "restored-project",
      projectName: "Projet restauré",
      updatedAt: new Date().toISOString(),
      history: [{ id: "restored-version-1", title: "Ancienne version", body: "Contenu historique restauré.", savedAt: new Date().toISOString() }]
    }],
    deletions: []
  };
  await page.locator("#import-backup").setInputFiles({
    name: "sauvegarde-restauration.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup))
  });
  await expect(page.locator("#backup-status")).toContainText("Import terminé");
  const restored = await page.evaluate(() => ({
    projects: JSON.parse(localStorage.getItem("openguide.projects.v1") || "[]"),
    documents: JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]")
  }));
  expect(restored.projects).toHaveLength(1);
  expect(restored.projects[0].name).toBe("Projet restauré");
  expect(restored.documents).toHaveLength(1);
  expect(restored.documents[0].projectId).toBe("restored-project");
  expect(restored.documents[0].projectName).toBe("Projet restauré");
  expect(restored.documents[0].history[0].body).toBe("Contenu historique restauré.");
});

test("une sauvegarde avec un historique mal formé ou des suppressions en double est rejetée", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("openguide.projects.v1", JSON.stringify([{ id: "kept-project", name: "Projet conservé", description: "" }]));
    localStorage.setItem("openguide.documents.v1", JSON.stringify([{ id: "kept-document", title: "Document conservé", body: "Contenu inchangé." }]));
  });
  await page.route("**/api/**", async route => {
    const origin = route.request().headers().origin || "http://127.0.0.1:4173";
    const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Content-Type": "application/json", "Vary": "Origin" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    return route.fulfill({ status: 401, headers, body: JSON.stringify({ error: "Connexion requise." }) });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const invalidBackups = [
    {
      format: "openguide-workspace-backup", version: 2,
      projects: [],
      documents: [{ id: "bad-history", title: "Historique invalide", body: "Texte", history: [{ id: "v1", title: "Version", body: "Texte", savedAt: "date-invalide" }] }],
      deletions: []
    },
    {
      format: "openguide-workspace-backup", version: 2,
      projects: [], documents: [],
      deletions: [
        { itemType: "document", itemId: "deleted-document", deletedAt: new Date().toISOString() },
        { itemType: "document", itemId: "deleted-document", deletedAt: new Date().toISOString() }
      ]
    }
  ];
  for (const [index, backup] of invalidBackups.entries()) {
    await page.locator("#import-backup").setInputFiles({
      name: `sauvegarde-mal-formee-${index}.json`,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup))
    });
    await expect(page.locator("#backup-status")).toContainText(index === 0 ? "historique d’un document est invalide" : "marqueurs de suppression");
  }
  const state = await page.evaluate(() => ({
    projects: JSON.parse(localStorage.getItem("openguide.projects.v1") || "[]"),
    documents: JSON.parse(localStorage.getItem("openguide.documents.v1") || "[]"),
    deletions: JSON.parse(localStorage.getItem("ergavo.workspace.deletions.v1") || "[]")
  }));
  expect(state.projects).toEqual([{ id: "kept-project", name: "Projet conservé", description: "" }]);
  expect(state.documents[0].body).toBe("Contenu inchangé.");
  expect(state.deletions).toEqual([]);
});
