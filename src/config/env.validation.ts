type Environment = Record<string, unknown>;

export function validateEnvironment(config: Environment): Environment {
  const errors: string[] = [];
  const databaseUrl = typeof config.DATABASE_URL === 'string' ? config.DATABASE_URL : '';
  const jwtSecret = typeof config.JWT_SECRET === 'string' ? config.JWT_SECRET : '';
  const rawPort = config.PORT ?? 3000;
  const port = typeof rawPort === 'string' || typeof rawPort === 'number' ? Number(rawPort) : NaN;

  if (!databaseUrl.startsWith('postgresql://') && !databaseUrl.startsWith('postgres://')) {
    errors.push('DATABASE_URL deve ser uma URL PostgreSQL válida');
  }
  if (jwtSecret.length < 32) {
    errors.push('JWT_SECRET deve ter pelo menos 32 caracteres');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    errors.push('PORT deve ser um número entre 1 e 65535');
  }
  if (errors.length > 0) {
    throw new Error(`Configuração inválida: ${errors.join('; ')}`);
  }
  return config;
}
