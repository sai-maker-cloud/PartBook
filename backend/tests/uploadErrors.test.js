import multer from 'multer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../src/middleware/errorMiddleware.js';
import { uploadImageBuffer } from '../src/services/mediaService.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
}

describe('Upload & Product Error Handling (Production Safe)', () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    vi.restoreAllMocks();
  });

  it('maps Multer LIMIT_FILE_SIZE to 413 with a helpful message in production', () => {
    process.env.NODE_ENV = 'production';
    const res = createMockRes();
    errorHandler(
      new multer.MulterError('LIMIT_FILE_SIZE'),
      { method: 'POST', originalUrl: '/api/admin/products' },
      res,
      () => {}
    );
    expect(res.statusCode).toBe(413);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/10 MB/i);
  });

  it('maps Multer LIMIT_FIELD_VALUE (oversized cameraImages payload) to 413 in production', () => {
    process.env.NODE_ENV = 'production';
    const res = createMockRes();
    errorHandler(
      new multer.MulterError('LIMIT_FIELD_VALUE'),
      { method: 'POST', originalUrl: '/api/admin/products' },
      res,
      () => {}
    );
    expect(res.statusCode).toBe(413);
    expect(res.body.message).toMatch(/camera photo/i);
  });

  it('maps MongoDB duplicate key (11000) to 409 Conflict instead of 500', () => {
    process.env.NODE_ENV = 'production';
    const res = createMockRes();
    const dupErr = new Error('E11000 duplicate key error');
    dupErr.code = 11000;
    dupErr.keyPattern = { slug: 1 };
    errorHandler(dupErr, { method: 'POST', originalUrl: '/api/admin/products' }, res, () => {});
    expect(res.statusCode).toBe(409);
    expect(res.body.message).toMatch(/already exists/i);
  });

  it('keeps unexpected internal errors masked in production', () => {
    process.env.NODE_ENV = 'production';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = createMockRes();
    errorHandler(
      new Error('sensitive internal db crash'),
      { method: 'POST', originalUrl: '/api/admin/products' },
      res,
      () => {}
    );
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe('Internal server error');
  });

  it('exposes explicit safe 502 message when err.expose is true', () => {
    process.env.NODE_ENV = 'production';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = createMockRes();
    const err = new Error('Photo upload service is temporarily unavailable.');
    err.statusCode = 502;
    err.expose = true;
    errorHandler(err, { method: 'POST', originalUrl: '/api/admin/products' }, res, () => {});
    expect(res.statusCode).toBe(502);
    expect(res.body.message).toBe('Photo upload service is temporarily unavailable.');
  });

  it('assigns proper 4xx status codes in uploadImageBuffer instead of unstatused 500s', async () => {
    await expect(uploadImageBuffer(Buffer.alloc(10), 'image/heic')).rejects.toMatchObject({
      statusCode: 400
    });
    await expect(uploadImageBuffer(Buffer.alloc(0), 'image/jpeg')).rejects.toMatchObject({
      statusCode: 400
    });
    await expect(
      uploadImageBuffer(Buffer.from('not-a-real-image-file-bytes'), 'image/jpeg')
    ).rejects.toMatchObject({
      statusCode: 400
    });
    await expect(
      uploadImageBuffer(Buffer.alloc(10 * 1024 * 1024 + 1), 'image/jpeg')
    ).rejects.toMatchObject({
      statusCode: 413
    });
  });
});
