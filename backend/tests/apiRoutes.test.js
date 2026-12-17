import request from 'supertest';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createApp } from '../src/app.js';
import { Admin, User } from '../src/models/mysql/index.js';
import { signAdminAccessToken, signUserAccessToken } from '../src/services/tokenService.js';

describe('API Gateway Security, Validation & Portal Isolation', () => {
  const app = createApp();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('serves health check and CSRF token endpoint', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.service).toBe('partbook-backend');

    const csrfRes = await request(app).get('/api/csrf-token');
    expect(csrfRes.status).toBe(200);
    expect(csrfRes.body.csrfToken).toBeTruthy();
    expect(csrfRes.headers['set-cookie']?.[0]).toContain('pb_csrf_token=');
  });

  it('strictly blocks User JWT tokens from accessing Admin Portal endpoints', async () => {
    const userToken = signUserAccessToken({
      id: 42,
      email: 'customer@gmail.com',
      isVerified: true
    });

    const res = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('enforces Zod input validation on user registration', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'A',
      email: 'not-an-email',
      password: '123',
      mobileNumber: 'bad',
      shopAddress: 'short'
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('blocks unauthorized CORS origins', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted-origin.example.com');

    expect(res.status).toBe(403);
  });

  it('enforces CSRF validation on refresh and logout endpoints', async () => {
    const missingCsrfRes = await request(app).post('/api/auth/refresh');
    expect(missingCsrfRes.status).toBe(403);
    expect(missingCsrfRes.body.message).toContain('CSRF validation failed');

    const csrfRes = await request(app).get('/api/csrf-token');
    const csrfToken = csrfRes.body.csrfToken;
    const cookieHeader = csrfRes.headers['set-cookie'][0].split(';')[0];

    const validCsrfLogout = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken);
    expect(validCsrfLogout.status).toBe(200);
  });

  it('enforces super_admin RBAC on admin management endpoints', async () => {
    vi.spyOn(Admin, 'findByPk').mockResolvedValueOnce({
      id: 2,
      email: 'ops@partbook.com',
      role: 'admin',
      isActive: true
    });

    const regularAdminToken = signAdminAccessToken({
      id: 2,
      email: 'ops@partbook.com',
      role: 'admin'
    });

    const res = await request(app)
      .get('/api/admin/admins')
      .set('Authorization', `Bearer ${regularAdminToken}`);

    expect(res.status).toBe(403);
    expect(res.body.message).toContain('Super Admin role required');
  });

  it('rejects client-injected price overrides at checkout and blocks non-admin price updates', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValueOnce({
      id: 7,
      email: 'customer@gmail.com',
      isVerified: true,
      isActive: true,
      shopAddressEncrypted: 'v1:encrypted'
    });

    const userToken = signUserAccessToken({
      id: 7,
      email: 'customer@gmail.com',
      isVerified: true
    });

    const checkoutTamperRes = await request(app)
      .post('/api/payments/initiate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        provider: 'sandbox',
        price: 1,
        grandTotal: 1
      });

    expect(checkoutTamperRes.status).toBe(400);
    expect(checkoutTamperRes.body.message).toBe('Validation failed');

    const adminPriceTamperRes = await request(app)
      .put('/api/admin/products/507f1f77bcf86cd799439011')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ price: 1 });

    expect(adminPriceTamperRes.status).toBe(403);
  });
});
