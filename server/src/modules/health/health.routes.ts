import { Router } from 'express';
import { isDatabaseHealthy } from '../../config/db.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const dbHealthy = isDatabaseHealthy();
  res.status(dbHealthy ? 200 : 503).json({
    success: true,
    data: {
      service: 'keyspex-tutorials-server',
      status: dbHealthy ? 'ok' : 'degraded',
      database: dbHealthy ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString()
    }
  });
});
