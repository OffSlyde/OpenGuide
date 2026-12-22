const SPECIAL_CHARACTER = /[^A-Za-z0-9\\s]/;

export function validatePassword(password) {
  if (typeof password !== "string") return { valid: false, error: "Le mot de passe doit être une chaîne de caractères." };
  if (password.length < 12 || password.length > 128) {
    return { valid: false, error: "Le mot de passe doit contenir entre 12 et 128 caractères." };
  }
  if (!/[A-Z]/.test(password)) return { valid: false, error: "Ajoute au moins une lettre majuscule." };
  if (!/[a-z]/.test(password)) return { valid: false, error: "Ajoute au moins une lettre minuscule." };
  if (!/[0-9]/.test(password)) return { valid: false, error: "Ajoute au moins un chiffre." };
  if (!SPECIAL_CHARACTER.test(password)) return { valid: false, error: "Ajoute au moins un caractère spécial." };
  return { valid: true, error: null };
}
