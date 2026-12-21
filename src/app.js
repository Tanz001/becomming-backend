import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { apiLogger } from './middleware/apiLogger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { ASSETS_ROOT } from './middleware/upload.js';
import authRoutes from './modules/auth/auth.routes.js';
import providersRoutes from './modules/providers/providers.routes.js';
import pharmaciesRoutes from './modules/pharmacies/pharmacies.routes.js';
import productsRoutes from './modules/products/products.routes.js';
import affiliatesRoutes from './modules/affiliates/affiliates.routes.js';
import uploadsRoutes from './modules/uploads/uploads.routes.js';
import heroshipRoutes from './modules/heroship/heroship.routes.js';
import affiliatePortalRoutes from './modules/affiliatePortal/affiliatePortal.routes.js';
import patientPortalRoutes from './modules/patientPortal/patientPortal.routes.js';
import storefrontRoutes from './modules/storefronts/storefronts.routes.js';
import checkoutRoutes from './modules/checkout/checkout.routes.js';
import ordersRoutes from './modules/orders/orders.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import settingsRoutes from './modules/settings/settings.routes.js';
import affiliateSignupRoutes from './modules/affiliateSignup/affiliateSignup.routes.js';
import patientSignupRoutes from './modules/patientSignup/patientSignup.routes.js';
import paymentsRoutes from './modules/payments/payments.routes.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use((req, res, next) => {
    const isPublicStorefront =
      req.path.startsWith('/api/v1/storefronts') ||
      req.path.startsWith('/api/v1/checkout') ||
      req.path.startsWith('/api/v1/patient-signup') ||
      req.path.startsWith('/assets');
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin) || isPublicStorefront) {
          callback(null, true);
          return;
        }
        callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })(req, res, next);
  });
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Request / response logger for every API call
  app.use(apiLogger);

  // Static uploaded assets → http://host:port/assets/...
  app.use(
    '/assets',
    express.static(ASSETS_ROOT, {
      maxAge: env.isProd ? '7d' : 0,
      index: false,
    })
  );

  app.get('/health', (_req, res) => {
    res.json({
      success: true,
      service: 'becoming-master-api',
      env: env.NODE_ENV,
      assetsRoot: ASSETS_ROOT,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/providers', providersRoutes);
  app.use('/api/v1/pharmacies', pharmaciesRoutes);
  app.use('/api/v1/products', productsRoutes);
  app.use('/api/v1/affiliates', affiliatesRoutes);
  app.use('/api/v1/partners', affiliatesRoutes);
  app.use('/api/v1/uploads', uploadsRoutes);
  app.use('/api/v1/heroship', heroshipRoutes);
  app.use('/api/v1/affiliate-portal', affiliatePortalRoutes);
  app.use('/api/v1/patient-portal', patientPortalRoutes);
  app.use('/api/v1/storefronts', storefrontRoutes);
  app.use('/api/v1/checkout', checkoutRoutes);
  app.use('/api/v1/orders', ordersRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/settings', settingsRoutes);
  app.use('/api/v1/affiliate-signup', affiliateSignupRoutes);
  app.use('/api/v1/patient-signup', patientSignupRoutes);
  app.use('/api/v1/payments', paymentsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
