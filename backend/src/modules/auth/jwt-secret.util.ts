/**
 * Valida que un secreto JWT exista y sea robusto. Rechaza valores de ejemplo
 * (p. ej. "CAMBIAR_...") y secretos cortos que permitirían falsificar tokens.
 */
export function assertStrongJwtSecret(
  name: string,
  value: string | undefined | null,
): string {
  if (!value) {
    throw new Error(`${name} environment variable is required`);
  }
  const weak =
    value.length < 32 || /CAMBIAR|CHANGE_?ME|EXAMPLE|SECRET_HERE/i.test(value);
  if (weak && process.env.NODE_ENV !== 'test') {
    throw new Error(
      `${name} es débil o es un valor de ejemplo: use al menos 32 caracteres aleatorios.`,
    );
  }
  return value;
}
