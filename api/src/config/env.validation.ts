/** Validación de variables de entorno al arrancar: la API no inicia con una configuración insegura o incompleta. */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];

  if (!config.DATABASE_URL) errors.push('DATABASE_URL es obligatoria');

  const secret = String(config.JWT_SECRET ?? '');
  if (secret.length < 32) {
    errors.push('JWT_SECRET es obligatorio y debe tener al menos 32 caracteres (ejecuta `npm run setup` para generarlo)');
  }

  if (errors.length > 0) {
    throw new Error(`Configuración inválida:\n - ${errors.join('\n - ')}`);
  }
  return config;
}
