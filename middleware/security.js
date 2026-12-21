import crypto from 'crypto';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { getRedisClient } from '../lib/redis.js';

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:6001',
  'http://127.0.0.1:6001',
  'http://localhost:5000',
  'http://127.0.0.1:5000',
  'http://localhost:5001',
  'http://127.0.0.1:5001',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://hotel-managment-system-frontend.afzalalam-afzuu.workers.dev',
  'https://hoteldeltadream.in',
  'https://www.hoteldeltadream.in',
];

export function getApiKey() {
  return process.env.API_KEY || 'delta-dream-api-2026';
}

function getAuthSecret() {
  return process.env.AUTH_SECRET || 'delta-dream-hmac-secret-2026';
}

function getAllowedOrigins() {
  const fromEnv = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...fromEnv]);
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  });
}

export function createCorsMiddleware() {
  const allowedOrigins = getAllowedOrigins();
  return cors({
    origin(origin, callback) {
      // Allow same-origin requests, curl, Swagger UI on same host, and allowlisted ports
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      const err = new Error(`Origin ${origin} is not allowed by port/CORS policy`);
      err.status = 403;
      return callback(err);
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
    credentials: true,
  });
}

function getClientIp(req) {
  const cfIp = req.headers['cf-connecting-ip'];
  const rawIp =
    typeof cfIp === 'string' && cfIp.trim()
      ? cfIp.trim()
      : req.ip || req.socket?.remoteAddress || '127.0.0.1';
  return ipKeyGenerator(rawIp);
}

function buildRateLimitStore(prefix) {
  const client = getRedisClient();
  if (!client) return undefined;
  return new RedisStore({
    prefix,
    sendCommand: (...args) => client.call(...args),
  });
}

export function createApiRateLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    max: Number(process.env.RATE_LIMIT_MAX) || 1000,
    keyGenerator: getClientIp,
    store: buildRateLimitStore('rl:api:'),
    passOnStoreError: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests from this IP. Please slow down.',
    },
  });
}

export function createLoginRateLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    max: Number(process.env.LOGIN_RATE_LIMIT_MAX) || 20,
    keyGenerator: getClientIp,
    store: buildRateLimitStore('rl:login:'),
    passOnStoreError: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many login attempts from this IP. Please try again in a minute.',
    },
  });
}

export function signAuthToken(payload, ttlMs = 12 * 60 * 60 * 1000) {
  const body = {
    ...payload,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encoded)
    .digest('base64url');

  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    );
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function requireApiAuth(req, res, next) {
  if (req.method === 'OPTIONS') return next();

  const reqPath = req.path;
  if (
    reqPath === '/health' ||
    reqPath === '/docs' ||
    reqPath.startsWith('/docs/') ||
    reqPath === '/docs.json' ||
    reqPath === '/auth/login' ||
    reqPath === '/developer/login' ||
    (req.method === 'GET' && reqPath === '/public/availability') ||
    (req.method === 'GET' && reqPath === '/settings')
  ) {
    return next();
  }

  const providedKey = req.headers['x-api-key'];
  if (typeof providedKey === 'string' && safeEqual(providedKey, getApiKey())) {
    return next();
  }

  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const userPayload = verifyAuthToken(token);
    if (userPayload) {
      req.user = userPayload;
      return next();
    }
  }

  return res.status(401).json({
    error: 'Unauthorized: Valid x-api-key or Bearer token required',
  });
}

export function requireDeveloperAuth(req, res, next) {
  if (req.method === 'OPTIONS') return next();
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Developer authentication required' });
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyAuthToken(token);
  if (!payload || payload.accountType !== 'developer') {
    return res.status(403).json({ error: 'Forbidden: Developer access only' });
  }
  req.developer = payload;
  return next();
}
