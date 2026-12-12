import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { getDb } from './database.js';
import { getRedisClient, isRedisReady } from './lib/redis.js';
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5000;
const FRONTEND_DIST = path.resolve(__dirname, '../frontend/dist');
const SWAGGER_PATH = path.join(__dirname, 'swagger.json');
const swaggerSpec = JSON.parse(fs.readFileSync(SWAGGER_PATH, 'utf-8'));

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
  res.json(swaggerSpec);
});

app.use(
  '/api/docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    explorer: true,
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

// Serve compiled React frontend in single-container production mode
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

// Structured error handler (including CORS port/origin rejections)
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Internal Server Error' });
});

async function startServer() {
  await getDb();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hotel Delta Dream server running on http://localhost:${PORT}`);
    console.log(`Swagger API Docs available at http://localhost:${PORT}/api/docs`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start backend server:', err);
  process.exit(1);
});
