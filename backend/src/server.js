import fs from 'fs';
import http from 'http';
import https from 'https';
import { DEFAULT_CATEGORY_TAX_RATES } from './config/constants.js';
import { env } from './config/env.js';
import { connectMongoDB } from './config/mongodb.js';
import { connectMySQL } from './config/mysql.js';
import { CategoryTaxRate, sequelize } from './models/mysql/index.js';
import { createApp } from './app.js';
import { verifyEmailTransport } from './services/emailService.js';
import { verifyMediaStorage } from './services/mediaService.js';

async function ensureCodPaymentEnums() {
  try {
    await sequelize.query(
      "ALTER TABLE payments MODIFY COLUMN provider ENUM('razorpay','stripe','sandbox','cod') NOT NULL"
    );
    await sequelize.query(
      "ALTER TABLE payments MODIFY COLUMN verified_via ENUM('callback','webhook','sandbox','cod') NULL"
    );
  } catch (err) {
    console.warn('[Partbook] COD payment enum migration check skipped:', err.message);
  }
}

async function ensureDefaultCategoryTaxRates() {
  try {
    for (const [category, gstPercentage] of Object.entries(DEFAULT_CATEGORY_TAX_RATES)) {
      await CategoryTaxRate.findOrCreate({
        where: { category },
        defaults: {
          category,
          gstPercentage,
          hsnCode: gstPercentage === 28 ? '8708' : '8421'
        }
      });
    }
  } catch (err) {
    console.warn('[Partbook] Default category tax sync skipped:', err.message);
  }
}

async function startServer() {
  await connectMySQL();
  await sequelize.sync();
  await ensureCodPaymentEnums();
  await ensureDefaultCategoryTaxRates();
  console.log('[Partbook] MySQL connected & models synchronized.');

  await connectMongoDB();
  console.log('[Partbook] MongoDB connected.');

  const app = createApp();

  if (env.tls.certPath && env.tls.keyPath) {
    const server = https.createServer(
      {
        cert: fs.readFileSync(env.tls.certPath),
        key: fs.readFileSync(env.tls.keyPath),
        minVersion: 'TLSv1.3'
      },
      app
    );
    server.listen(env.port, () => {
      console.log(`[Partbook] HTTPS TLS 1.3 API listening on port ${env.port}`);
    });
    return server;
  }

  const server = http.createServer(app);
  server.listen(env.port, () => {
    console.log(`[Partbook] HTTP API listening on port ${env.port} (${env.nodeEnv})`);
    verifyEmailTransport().catch(() => {});
    verifyMediaStorage().catch(() => {});
  });
  return server;
}

startServer().catch((err) => {
  console.error('[Partbook] Startup failed:', err);
  process.exit(1);
});
