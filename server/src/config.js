import 'dotenv/config';

const env = process.env;

function required(name) {
  if (!env[name]) throw new Error(`Missing environment variable: ${name}`);
  return env[name];
}

export const config = {
  port: Number(env.PORT || 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  adminEmail: env.ADMIN_EMAIL?.trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD,
  // The brief needs a ball at least every 3 s. 2.5 s leaves room for a slow query.
  ballIntervalMs: Number(env.BALL_INTERVAL_MS || 2500),
  // Old loops of the demo are deleted, or the table would pass 1M rows by 31 Jan.
  keepGames: Number(env.KEEP_GAMES || 6),
  geminiKey: env.GEMINI_API_KEY || '',
  geminiModel: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  geminiUrl: env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta',
  aiRestMs: Number(env.AI_REST_MS || 15_000),
  redisUrl: env.REDIS_URL || '',
};

if (config.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
