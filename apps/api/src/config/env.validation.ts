export interface EnvironmentVariables {
  NODE_ENV: string;
  PORT: number;
  FRONTEND_URL: string;
  DATABASE_URL: string;
  REDIS_HOST: string;
  REDIS_PORT: number;
  QDRANT_URL: string;
  QDRANT_API_KEY: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  STORAGE_DRIVER: string;
  STORAGE_LOCAL_PATH: string;
  MAX_UPLOAD_SIZE_MB: number;
  EMBEDDING_PROVIDER: string;
  EMBEDDING_MODEL: string;
  EMBEDDING_BASE_URL: string;
  LLM_PROVIDER: string;
  LLM_MODEL: string;
  LLM_BASE_URL: string;
  OPENAI_API_KEY: string;
  OPENROUTER_API_KEY: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const requiredKeys = ['DATABASE_URL', 'JWT_SECRET'];

  for (const key of requiredKeys) {
    const value = config[key];
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
  }

  const jwtSecret = String(config.JWT_SECRET);
  if (jwtSecret.length < 16) {
    throw new Error('JWT_SECRET must be at least 16 characters long');
  }

  const port = Number(config.PORT ?? 4000);
  if (Number.isNaN(port) || port <= 0) {
    throw new Error('PORT must be a positive number');
  }

  const redisPort = Number(config.REDIS_PORT ?? 6379);
  if (Number.isNaN(redisPort) || redisPort <= 0) {
    throw new Error('REDIS_PORT must be a positive number');
  }

  const maxUploadSizeMb = Number(config.MAX_UPLOAD_SIZE_MB ?? 25);
  if (Number.isNaN(maxUploadSizeMb) || maxUploadSizeMb <= 0) {
    throw new Error('MAX_UPLOAD_SIZE_MB must be a positive number');
  }

  return {
    NODE_ENV: String(config.NODE_ENV ?? 'development'),
    PORT: port,
    FRONTEND_URL: String(config.FRONTEND_URL ?? 'http://localhost:3000'),
    DATABASE_URL: String(config.DATABASE_URL),
    REDIS_HOST: String(config.REDIS_HOST ?? 'localhost'),
    REDIS_PORT: redisPort,
    QDRANT_URL: String(config.QDRANT_URL ?? 'http://localhost:6333'),
    QDRANT_API_KEY: String(config.QDRANT_API_KEY ?? ''),
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: String(config.JWT_EXPIRES_IN ?? '7d'),
    STORAGE_DRIVER: String(config.STORAGE_DRIVER ?? 'local'),
    STORAGE_LOCAL_PATH: String(config.STORAGE_LOCAL_PATH ?? './storage'),
    MAX_UPLOAD_SIZE_MB: maxUploadSizeMb,
    EMBEDDING_PROVIDER: String(config.EMBEDDING_PROVIDER ?? 'openai'),
    EMBEDDING_MODEL: String(config.EMBEDDING_MODEL ?? 'text-embedding-3-small'),
    EMBEDDING_BASE_URL: String(config.EMBEDDING_BASE_URL ?? ''),
    LLM_PROVIDER: String(config.LLM_PROVIDER ?? 'openrouter'),
    LLM_MODEL: String(config.LLM_MODEL ?? 'openai/gpt-4o-mini'),
    LLM_BASE_URL: String(config.LLM_BASE_URL ?? ''),
    OPENAI_API_KEY: String(config.OPENAI_API_KEY ?? ''),
    OPENROUTER_API_KEY: String(config.OPENROUTER_API_KEY ?? ''),
  };
}
