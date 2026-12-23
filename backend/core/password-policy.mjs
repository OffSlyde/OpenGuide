export function validatePassword(password) {
  if (typeof password !== "string") return { valid: false, error: "Le mot de passe doit être une chaîne de caractères." };
  if (password.length < 8 || password.length > 128) {
    return { valid: false, error: "Le mot de passe doit contenir entre 8 et 128 caractères." };
  }
  return { valid: true, error: null };
}
