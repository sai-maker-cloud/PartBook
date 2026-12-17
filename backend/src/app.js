import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import mongoSanitize from 'express-mongo-sanitize';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import { enforceHttpsMiddleware } from './middleware/httpsMiddleware.js';
import apiRoutes from './routes/index.js';
import { UPLOADS_ROOT } from './services/mediaService.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  // Enforce HTTPS/TLS in production or when configured
  app.use(enforceHttpsMiddleware);

  // Security headers (HSTS, XSS, noSniff, frameguard)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  // Strict CORS origin whitelist (only User Panel and Admin Panel domains)
  const allowedOrigins = new Set([env.cors.userFrontendUrl, env.cors.adminFrontendUrl]);
  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server / curl / same-origin without Origin header
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        const err = new Error(`Origin ${origin} is not permitted by Partbook CORS policy`);
        err.statusCode = 403;
        return callback(err);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token']
    })
  );

  // Body parsing + preserve rawBody for webhook cryptographic verification
  app.use(
    express.json({
      limit: '12mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      }
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '12mb' }));
  app.use(cookieParser());

  // Prevent NoSQL operator injection ($gt, $ne, $where, etc.)
  app.use(
    mongoSanitize({
      replaceWith: '_'
    })
  );

  if (env.nodeEnv !== 'test') {
    app.use(morgan('short'));
  }

  // Serve locally uploaded / camera-captured product images
  app.use('/uploads', express.static(UPLOADS_ROOT));

  // REST API routes
  app.use('/api', apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
