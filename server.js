import 'dotenv/config';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { getDb, closeDatabase } from './database.js';
import { getRedisClient, isRedisReady, closeRedis } from './lib/redis.js';
import { initSocket, closeSocket } from './lib/socket.js';
import {
  createHelmetMiddleware,
  createCorsMiddleware,
  createApiRateLimiter,
  createLoginRateLimiter,
  requireApiAuth,
} from './middleware/security.js';
import roomRoutes from './routes/roomRoutes.js';
import publicRoutes from './routes/publicRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import authRoutes from './routes/authRoutes.js';
import staffRoutes from './routes/staffRoutes.js';
import driverRoutes from './routes/driverRoutes.js';
import diningRoutes from './routes/diningRoutes.js';
import complaintRoutes from './routes/complaintRoutes.js';
import feedbackRoutes from './routes/feedbackRoutes.js';
import channelRoutes from './routes/channelRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import storeRoutes from './routes/storeRoutes.js';
import pushRoutes from './routes/pushRoutes.js';
import developerRoutes from './routes/developerRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5000;
const FRONTEND_DIST = path.resolve(__dirname, '../frontend/dist');
const SWAGGER_PATH = path.join(__dirname, 'swagger.json');
function getSwaggerSpec() {
  return JSON.parse(fs.readFileSync(SWAGGER_PATH, 'utf-8'));
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
getRedisClient();

// Port/Origin CORS security, HTTP security headers & payload size guard
app.use(createHelmetMiddleware());
app.use(createCorsMiddleware());
app.use(express.json({ limit: '1mb' }));

// Rate limit & API Key / Bearer token enforcement for /api/*
app.use('/api/auth/login', createLoginRateLimiter());
app.use('/api/developer/login', createLoginRateLimiter());
app.use('/api', createApiRateLimiter());
app.use('/api', requireApiAuth);

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'healthy',
    service: 'hotel-delta-dream-backend',
    port: PORT,
    redis: isRedisReady() ? 'connected' : 'fallback',
    swagger: '/api/docs',
  });
});

app.get('/api/docs.json', (_req, res) => {
  res.json(getSwaggerSpec());
});

app.use(
  '/api/docs',
  swaggerUi.serve,
  swaggerUi.setup(null, {
    explorer: true,
    swaggerUrl: '/api/docs.json',
    customSiteTitle: 'Hotel Delta Dream API — Swagger Docs',
  })
);

app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/users', staffRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/dining', diningRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/channels', channelRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/store-items', storeRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/developer', developerRoutes);

// Serve compiled React frontend in single-container production mode
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    const redisStatus = isRedisReady() ? 'Redis Connected' : 'Fallback Mode';
    res.type('html').send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Hotel Delta Dream — Backend API</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        background: radial-gradient(circle at top, #1e1b4b 0%, #09090b 65%);
        color: #f4f4f5;
      }
      .card {
        width: 100%;
        max-width: 480px;
        background: rgba(24, 24, 27, 0.9);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 16px;
        padding: 32px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
        text-align: center;
      }
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 6px 12px;
        border-radius: 9999px;
        background: rgba(16, 185, 129, 0.12);
        border: 1px solid rgba(16, 185, 129, 0.3);
        color: #34d399;
        font-size: 12px;
        font-weight: 600;
        margin-bottom: 20px;
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #10b981;
        box-shadow: 0 0 8px #10b981;
      }
      h1 {
        font-size: 24px;
        font-weight: 700;
        letter-spacing: -0.02em;
        margin-bottom: 8px;
      }
      p {
        font-size: 14px;
        line-height: 1.6;
        color: #a1a1aa;
        margin-bottom: 24px;
      }
      .actions {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .btn-primary {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 12px 20px;
        border-radius: 10px;
        background: #4f46e5;
        color: #ffffff;
        font-size: 14px;
        font-weight: 600;
        text-decoration: none;
        transition: background 0.15s ease, transform 0.15s ease;
      }
      .btn-primary:hover {
        background: #4338ca;
        transform: translateY(-1px);
      }
      .btn-secondary {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 10px 16px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.04);
        color: #d4d4d8;
        font-size: 13px;
        font-weight: 500;
        text-decoration: none;
        transition: background 0.15s ease;
      }
      .btn-secondary:hover {
        background: rgba(255, 255, 255, 0.08);
      }
      .meta {
        margin-top: 22px;
        padding-top: 16px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        font-size: 12px;
        color: #71717a;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <div class="badge">
        <span class="dot"></span>
        <span>API Server Online &bull; ${redisStatus}</span>
      </div>
      <h1>Hotel Delta Dream API</h1>
      <p>
        Backend Property Management &amp; Channel Sync service is running.
        Explore all REST endpoints and test requests using Swagger UI.
      </p>
      <div class="actions">
        <a href="/api/docs" class="btn-primary">Open API Docs (/api/docs) &rarr;</a>
        <a href="/api/health" class="btn-secondary">View Health Status (/api/health)</a>
      </div>
      <div class="meta">Hotel Delta Dream &bull; Patna, Bihar</div>
    </main>
  </body>
</html>`);
  });
}

// Structured error handler (including CORS port/origin rejections)
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Internal Server Error' });
});

let httpServer = null;
let isShuttingDown = false;

async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\nReceived ${signal}. Gracefully shutting down...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, 25000);
  forceExitTimer.unref();

  try {
    if (httpServer) {
      await new Promise((resolve) => {
        httpServer.close(() => resolve());
      });
    }
    closeSocket();
    closeDatabase();
    await closeRedis();
    console.log('HTTP server, Socket.IO, SQLite DB, and Redis closed cleanly.');
    process.exit(0);
  } catch (err) {
    console.error('Error during graceful shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

async function startServer() {
  await getDb();
  httpServer = http.createServer(app);
  initSocket(httpServer);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Hotel Delta Dream server running on http://localhost:${PORT}`);
    console.log(`Swagger API Docs available at http://localhost:${PORT}/api/docs`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start backend server:', err);
  process.exit(1);
});
