import { describe, expect, it } from 'vitest';
import {
  constantTimeEqualHex,
  decryptPII,
  encryptPII,
  hashOtp,
  hmacBlindIndex,
  maskMobile
} from '../src/services/cryptoService.js';
import {
  signAdminAccessToken,
  signUserAccessToken,
  verifyAdminAccessToken,
  verifyUserAccessToken
} from '../src/services/tokenService.js';
import { detectImageMagicType } from '../src/services/mediaService.js';
import { vehicleCompatibilitySchema } from '../src/validators/productValidators.js';

describe('Security: PII Encryption, Blind Index, OTP Hashing & Dual-JWT Isolation', () => {
  it('encrypts and decrypts mobile/address PII with AES-256-GCM and unique IVs', () => {
    const mobile = '+919876543210';
    const enc1 = encryptPII(mobile);
    const enc2 = encryptPII(mobile);

    expect(enc1).not.toBe(mobile);
    expect(enc1).not.toBe(enc2); // Distinct random 12-byte IV each time
    expect(enc1.startsWith('v1:')).toBe(true);
    expect(decryptPII(enc1)).toBe(mobile);
    expect(decryptPII(enc2)).toBe(mobile);
  });

  it('detects tampered AES-256-GCM ciphertext or auth tag', () => {
    const encrypted = encryptPII('Plot 42 Auto Market');
    const parts = encrypted.split(':');
    // Flip last hex character of ciphertext
    const lastChar = parts[3].slice(-1) === '0' ? '1' : '0';
    parts[3] = parts[3].slice(0, -1) + lastChar;
    expect(() => decryptPII(parts.join(':'))).toThrow();
  });

  it('produces consistent normalized HMAC-SHA256 blind indexes and masks mobile', () => {
    expect(hmacBlindIndex('+91 98765-43210')).toBe(hmacBlindIndex('+919876543210'));
    expect(maskMobile('+919876543210')).toBe('*********3210');
  });

  it('hashes 6-digit OTPs with user+purpose binding and verifies in constant time', () => {
    const h1 = hashOtp('482910', 101, 'registration');
    const h2 = hashOtp('482910', 101, 'registration');
    const wrongOtp = hashOtp('111111', 101, 'registration');
    const wrongUser = hashOtp('482910', 102, 'registration');

    expect(constantTimeEqualHex(h1, h2)).toBe(true);
    expect(constantTimeEqualHex(h1, wrongOtp)).toBe(false);
    expect(constantTimeEqualHex(h1, wrongUser)).toBe(false);
  });

  it('strictly isolates User JWTs from Admin JWTs', () => {
    const userToken = signUserAccessToken({ id: 7, email: 'shop@gmail.com', isVerified: true });
    const adminToken = signAdminAccessToken({ id: 1, email: 'admin@partbook.com', role: 'super_admin' });

    const decodedUser = verifyUserAccessToken(userToken);
    expect(decodedUser.role).toBe('user');

    const decodedAdmin = verifyAdminAccessToken(adminToken);
    expect(decodedAdmin.role).toBe('admin');

    // Cross-portal token verification must strictly throw
    expect(() => verifyAdminAccessToken(userToken)).toThrow();
    expect(() => verifyUserAccessToken(adminToken)).toThrow();
  });

  it('validates image magic bytes and rejects spoofed non-image buffers', () => {
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const webpHeader = Buffer.from('RIFF1234WEBP', 'ascii');
    const fakeScript = Buffer.from('<script>alert(1)</script>', 'utf8');

    expect(detectImageMagicType(jpegHeader)).toBe('image/jpeg');
    expect(detectImageMagicType(pngHeader)).toBe('image/png');
    expect(detectImageMagicType(webpHeader)).toBe('image/webp');
    expect(detectImageMagicType(fakeScript)).toBeNull();
  });

  it('rejects vehicle compatibility ranges where yearFrom > yearTo', () => {
    const bad = vehicleCompatibilitySchema.safeParse({
      make: 'Toyota',
      model: 'Innova',
      yearFrom: 2024,
      yearTo: 2018
    });
    expect(bad.success).toBe(false);

    const good = vehicleCompatibilitySchema.safeParse({
      make: 'Toyota',
      model: 'Innova',
      yearFrom: 2018,
      yearTo: 2024
    });
    expect(good.success).toBe(true);
  });
});
