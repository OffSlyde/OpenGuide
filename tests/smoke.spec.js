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

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveTitle(/OpenGuide/i);
  await expect(page.locator("#auth-gate")).toBeVisible();
  await expect(page.locator("#auth-form")).toBeVisible();
  await expect(page.locator("#auth-email")).toHaveAttribute("type", "email");
  await expect(page.locator("#auth-password")).toHaveAttribute("minlength", "12");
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
});
