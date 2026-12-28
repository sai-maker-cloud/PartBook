import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import { v2 as cloudinary } from 'cloudinary';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

const ALLOWED_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function createHttpError(message, statusCode, expose = true) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.expose = expose;
  return err;
}

function isRetryableUploadError(err) {
  const code = err?.code || '';
  const httpCode = Number(err?.http_code || err?.statusCode || 0);
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EAI_AGAIN' ||
    code === 'EPIPE' ||
    httpCode >= 500 ||
    httpCode === 420 ||
    httpCode === 499 ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

async function uploadBufferToCloudinaryOnce(buffer, folder) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `partbook/${folder}`,
        resource_type: 'image',
        timeout: 60000
      },
      (err, res) => (err ? reject(err) : resolve(res))
    );
    stream.end(buffer);
  });
}

function isCloudinaryConfigured() {
  return Boolean(
    env.media.provider === 'cloudinary' &&
      env.media.cloudinaryCloudName &&
      env.media.cloudinaryApiKey &&
      env.media.cloudinaryApiSecret
  );
}

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: env.media.cloudinaryCloudName,
    api_key: env.media.cloudinaryApiKey,
    api_secret: env.media.cloudinaryApiSecret,
    secure: true
  });
}

export async function verifyMediaStorage() {
  if (!isCloudinaryConfigured()) {
    console.info(`[Partbook Media] Using ${env.media.provider} storage.`);
    return { provider: env.media.provider, verified: true };
  }
  try {
    await cloudinary.api.ping();
    console.info(
      `[Partbook Media] Cloudinary storage verified and ready (cloud: ${env.media.cloudinaryCloudName}).`
    );
    return { provider: 'cloudinary', verified: true };
  } catch (err) {
    console.error('[Partbook Media Warning] Cloudinary verification failed:', err.message);
    return { provider: 'cloudinary', verified: false, error: err.message };
  }
}

function getS3Client() {
  return new S3Client({
    region: env.media.awsRegion,
    credentials: {
      accessKeyId: env.media.awsAccessKeyId,
      secretAccessKey: env.media.awsSecretAccessKey
    }
  });
}

export function detectImageMagicType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export async function uploadImageBuffer(buffer, mimetype, folder = 'parts', source = 'upload') {
  const normalizedMime = String(mimetype || '').toLowerCase();
  const ext = ALLOWED_MIME_TYPES[normalizedMime];
  if (!ext) {
    throw createHttpError(
      `Unsupported image type: ${mimetype || 'unknown'}. Please upload a JPEG, PNG, or WEBP photo.`,
      400
    );
  }
  if (!buffer || buffer.length === 0) {
    throw createHttpError('Selected image file is empty. Please pick another photo.', 400);
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw createHttpError('Image exceeds maximum 10 MB limit. Please upload a smaller photo.', 413);
  }

  const detectedMime = detectImageMagicType(buffer);
  if (!detectedMime) {
    throw createHttpError(
      'File content does not match a valid JPEG, PNG, or WEBP image. If using iPhone HEIC, please retake or convert to JPEG.',
      400
    );
  }
  const safeExt = ALLOWED_MIME_TYPES[detectedMime];

  if (isCloudinaryConfigured()) {
    let lastErr = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const result = await uploadBufferToCloudinaryOnce(buffer, folder);
        return {
          url: result.secure_url,
          publicId: result.public_id,
          source
        };
      } catch (err) {
        lastErr = err;
        console.error(
          `[Partbook Media] Cloudinary upload attempt ${attempt} failed:`,
          err?.http_code,
          err?.code,
          err?.message
        );
        if (attempt < 2 && isRetryableUploadError(err)) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        break;
      }
    }

    const httpCode = Number(lastErr?.http_code || 0);
    if (httpCode === 400 || httpCode === 415) {
      throw createHttpError(
        'Uploaded photo could not be processed by image storage. Please try a different JPEG/PNG photo.',
        400
      );
    }
    if (httpCode === 413) {
      throw createHttpError('Image is too large for image storage. Please upload a smaller photo.', 413);
    }
    throw createHttpError(
      'Photo upload service is temporarily unavailable. Please wait a moment and try again.',
      502
    );
  }

  if (
    env.media.provider === 's3' &&
    env.media.awsS3Bucket &&
    env.media.awsAccessKeyId
  ) {
    const key = `partbook/${folder}/${uuidv4()}.${safeExt}`;
    const s3 = getS3Client();
    await s3.send(
      new PutObjectCommand({
        Bucket: env.media.awsS3Bucket,
        Key: key,
        Body: buffer,
        ContentType: detectedMime
      })
    );
    return {
      url: `https://${env.media.awsS3Bucket}.s3.${env.media.awsRegion}.amazonaws.com/${key}`,
      publicId: key,
      source
    };
  }

  // Local disk storage fallback (works out-of-the-box without external credentials)
  const targetDir = path.join(UPLOADS_ROOT, folder);
  await fs.mkdir(targetDir, { recursive: true });
  const filename = `${uuidv4()}.${safeExt}`;
  const fullPath = path.join(targetDir, filename);
  await fs.writeFile(fullPath, buffer);

  return {
    url: `${env.baseUrl}/uploads/${folder}/${filename}`,
    publicId: `${folder}/${filename}`,
    source
  };
}

export async function uploadBase64CameraImage(dataUrl, folder = 'parts') {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
    String(dataUrl || '').trim()
  );
  if (!match) {
    throw createHttpError('Invalid camera image format. Please retake the photo.', 400);
  }
  const [, mimetype, base64Data] = match;
  const buffer = Buffer.from(base64Data, 'base64');
  return uploadImageBuffer(buffer, mimetype.toLowerCase(), folder, 'camera');
}

export async function deleteMediaAsset(publicId) {
  if (!publicId) return;
  try {
    if (isCloudinaryConfigured()) {
      await cloudinary.uploader.destroy(publicId);
      return;
    }

    if (env.media.provider === 's3' && env.media.awsS3Bucket && env.media.awsAccessKeyId) {
      const s3 = getS3Client();
      await s3.send(new DeleteObjectCommand({ Bucket: env.media.awsS3Bucket, Key: publicId }));
      return;
    }

    const resolved = path.resolve(UPLOADS_ROOT, publicId);
    if (resolved.startsWith(UPLOADS_ROOT)) {
      await fs.unlink(resolved).catch(() => {});
    }
  } catch (err) {
    console.warn('Media cleanup warning:', err.message);
  }
}
