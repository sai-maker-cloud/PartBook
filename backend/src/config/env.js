import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

function getRequired(name, fallback) {
  const val = process.env[name];
  if (val && val.trim().length > 0) return val.trim();
  if (isProd) {
    throw new Error(`Missing required environment variable in production: ${name}`);
  }
  return fallback;
}

const baseJwtSecret = process.env.JWT_SECRET || '';
const SAMPLE_DEV_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function derivePortalSecret(name, suffix, devFallback) {
  const explicit = process.env[name];
  if (explicit && explicit.trim().length > 0) {
    if (isProd && explicit.trim().length < 32) {
      throw new Error(`${name} must be at least 32 characters in production`);
    }
    return explicit.trim();
  }
  if (baseJwtSecret.trim().length > 0) {
    if (isProd && baseJwtSecret.trim().length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters in production');
    }
    if (!isProd && baseJwtSecret.trim().length < 32 && process.env.NODE_ENV !== 'test') {
      console.warn('[Partbook Security Warning] JWT_SECRET is shorter than 32 characters.');
    }
    return `${baseJwtSecret.trim()}::${suffix}`;
  }
  if (isProd) {
    throw new Error(`Missing required environment variable in production: ${name}`);
  }
  return devFallback;
}

const parsedMysqlUrl = (() => {
  const raw = process.env.MYSQL_URL || '';
  if (!raw.trim()) return null;
  try {
    return new URL(raw.trim());
  } catch {
    throw new Error('Invalid MYSQL_URL format');
  }
})();

const mysqlUrlDb = parsedMysqlUrl?.pathname?.replace(/^\//, '') || '';

const rawGmailUser = (process.env.GMAIL_USER || '').trim();
const rawGmailAppPassword = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
const rawAdminNotificationEmail = (process.env.ADMIN_NOTIFICATION_EMAIL || '').trim();
const rawBrevoApiKey = (process.env.BREVO_API_KEY || '').trim();
const rawGmailApiClientId = (process.env.GMAIL_API_CLIENT_ID || '').trim();
const rawGmailApiClientSecret = (process.env.GMAIL_API_CLIENT_SECRET || '').trim();
const rawGmailApiRefreshToken = (process.env.GMAIL_API_REFRESH_TOKEN || '').trim();
const rawSmtpHost = (process.env.SMTP_HOST || '').trim();
const rawSmtpUser = (process.env.SMTP_USER || '').trim();
const rawSmtpPass = (process.env.SMTP_PASS || '').trim();
const rawEmailFrom = (process.env.EMAIL_FROM || '').trim();
const rawEmailFromName = (process.env.EMAIL_FROM_NAME || 'Partbook').trim();
const isPlaceholderGmailUser =
  !rawGmailUser ||
  rawGmailUser === 'your-store-email@gmail.com' ||
  rawGmailUser.endsWith('.example.com');
const isPlaceholderGmailPass =
  !rawGmailAppPassword || rawGmailAppPassword.includes('your-16-char');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  port: Number(process.env.PORT || 5000),
  appName: process.env.APP_NAME || 'Partbook',
  baseUrl: process.env.BASE_URL || 'http://localhost:5000',

  cors: {
    userFrontendUrl: (process.env.USER_FRONTEND_URL || 'http://localhost:5173')
      .trim()
      .replace(/\/+$/, ''),
    adminFrontendUrl: (process.env.ADMIN_FRONTEND_URL || 'http://localhost:5174')
      .trim()
      .replace(/\/+$/, ''),
    extraOrigins: (process.env.CORS_ALLOWED_ORIGINS || '')
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  },

  seo: {
    canonicalSiteUrl: (() => {
      const explicit = (process.env.SITE_CANONICAL_URL || '').trim().replace(/\/+$/, '');
      if (explicit) return explicit;
      const frontend = (process.env.USER_FRONTEND_URL || 'http://localhost:5173')
        .trim()
        .replace(/\/+$/, '');
      return frontend === 'https://partbook.shop' ? 'https://www.partbook.shop' : frontend;
    })()
  },

  tls: {
    enforceHttps: process.env.ENFORCE_HTTPS === 'true' || isProd,
    certPath: process.env.TLS_CERT_PATH || '',
    keyPath: process.env.TLS_KEY_PATH || ''
  },

  mysql: {
    host: process.env.MYSQL_HOST || parsedMysqlUrl?.hostname || 'localhost',
    port: Number(process.env.MYSQL_PORT || parsedMysqlUrl?.port || 3306),
    database:
      process.env.MYSQL_DATABASE ||
      (mysqlUrlDb && mysqlUrlDb !== 'sys' ? mysqlUrlDb : 'partbook_db'),
    user:
      process.env.MYSQL_USER ||
      (parsedMysqlUrl ? decodeURIComponent(parsedMysqlUrl.username) : 'partbook_user'),
    password:
      process.env.MYSQL_PASSWORD ||
      (parsedMysqlUrl ? decodeURIComponent(parsedMysqlUrl.password) : 'partbook_password'),
    ssl:
      process.env.MYSQL_SSL === 'true' ||
      (process.env.MYSQL_SSL !== 'false' &&
        Boolean(
          parsedMysqlUrl &&
          (parsedMysqlUrl.hostname.includes('tidbcloud.com') ||
            parsedMysqlUrl.searchParams.get('ssl') === 'true')
        ))
  },

  mongodb: {
    uri:
      process.env.MONGODB_URI ||
      process.env.MONGO_URI ||
      'mongodb://localhost:27017/partbook_catalog',
    dbName: process.env.MONGODB_DB_NAME || 'partbook_catalog',
    tls: process.env.MONGODB_TLS === 'true'
  },

  crypto: {
    piiEncryptionKey: getRequired(
      'PII_ENCRYPTION_KEY',
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    ),
    piiHmacKey: getRequired(
      'PII_HMAC_KEY',
      'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'
    ),
    otpHmacSecret: getRequired(
      'OTP_HMAC_SECRET',
      'partbook_dev_otp_hmac_secret_replace_in_production_32b'
    )
  },

  jwt: {
    userAccessSecret: derivePortalSecret(
      'USER_JWT_ACCESS_SECRET',
      'partbook_user_access',
      'partbook_dev_user_access_secret_replace_in_production'
    ),
    userRefreshSecret: derivePortalSecret(
      'USER_JWT_REFRESH_SECRET',
      'partbook_user_refresh',
      'partbook_dev_user_refresh_secret_replace_in_production'
    ),
    adminAccessSecret: derivePortalSecret(
      'ADMIN_JWT_ACCESS_SECRET',
      'partbook_admin_access',
      'partbook_dev_admin_access_secret_completely_distinct'
    ),
    adminRefreshSecret: derivePortalSecret(
      'ADMIN_JWT_REFRESH_SECRET',
      'partbook_admin_refresh',
      'partbook_dev_admin_refresh_secret_completely_distinct'
    ),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d'
  },

  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || ''
  },

  email: {
    brevoApiKey: isTest ? '' : rawBrevoApiKey,
    gmailApiClientId: isTest ? '' : rawGmailApiClientId,
    gmailApiClientSecret: isTest ? '' : rawGmailApiClientSecret,
    gmailApiRefreshToken: isTest ? '' : rawGmailApiRefreshToken,
    smtpHost: isTest ? '' : rawSmtpHost,
    smtpPort: Number(process.env.SMTP_PORT || 587),
    smtpSecure: process.env.SMTP_SECURE === 'true',
    smtpUser: isTest ? '' : rawSmtpUser,
    smtpPass: isTest ? '' : rawSmtpPass,
    fromAddress: isTest ? '' : rawEmailFrom || (isPlaceholderGmailUser ? '' : rawGmailUser),
    fromName: rawEmailFromName || 'Partbook',
    gmailUser: isTest || isPlaceholderGmailUser ? '' : rawGmailUser,
    gmailAppPassword: isTest || isPlaceholderGmailPass ? '' : rawGmailAppPassword,
    adminNotificationEmail:
      isTest
        ? 'admin@partbook.example.com'
        : rawAdminNotificationEmail && !rawAdminNotificationEmail.endsWith('.example.com')
          ? rawAdminNotificationEmail
          : rawEmailFrom || (isPlaceholderGmailUser ? 'admin@partbook.example.com' : rawGmailUser)
  },

  media: {
    provider: isTest ? 'local' : (process.env.MEDIA_STORAGE_PROVIDER || 'local').trim().toLowerCase(),
    cloudinaryCloudName: isTest ? '' : (process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
    cloudinaryApiKey: isTest ? '' : (process.env.CLOUDINARY_API_KEY || '').trim(),
    cloudinaryApiSecret: isTest ? '' : (process.env.CLOUDINARY_API_SECRET || '').trim(),
    awsRegion: process.env.AWS_REGION || 'ap-south-1',
    awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    awsS3Bucket: process.env.AWS_S3_BUCKET || ''
  },

  payments: {
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
    allowSandboxPayments: !isProd && process.env.ALLOW_SANDBOX_PAYMENTS !== 'false'
  },

  commerce: {
    defaultLowStockThreshold: Number(process.env.DEFAULT_LOW_STOCK_THRESHOLD ?? 5)
  }
};

if (env.jwt.userAccessSecret === env.jwt.adminAccessSecret) {
  throw new Error('USER_JWT_ACCESS_SECRET and ADMIN_JWT_ACCESS_SECRET must be distinct');
}
if (env.jwt.userRefreshSecret === env.jwt.adminRefreshSecret) {
  throw new Error('USER_JWT_REFRESH_SECRET and ADMIN_JWT_REFRESH_SECRET must be distinct');
}
if (env.isProd && env.crypto.piiEncryptionKey === SAMPLE_DEV_KEY) {
  throw new Error('Production PII_ENCRYPTION_KEY must not use the sample development key');
}
