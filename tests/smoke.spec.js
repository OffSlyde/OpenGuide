const { test, expect } = require("@playwright/test");

test("l'espace de connexion OpenGuide se charge", async ({ page }) => {
  const pageErrors = [];
  const failedLocalAssets = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("response", response => {
    const url = response.url();
    if ((url.includes("/app.js") || url.includes("/style.css")) && response.status() >= 400) {
      failedLocalAssets.push({ url, status: response.status() });
    }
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
  await expect(page).toHaveTitle(/OpenGuide/i);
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
