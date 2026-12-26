import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { JWT_AUDIENCES } from '../src/config/constants.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Admin, AuditLog, User } from '../src/models/mysql/index.js';
import { PartRequest } from '../src/models/mongo/PartRequest.js';
import { Product } from '../src/models/mongo/Product.js';
import { StockHistory } from '../src/models/mongo/StockHistory.js';
import { sendAdminPartRequestEmail, sendRequestedPartAvailableEmail } from '../src/services/emailService.js';
import { signAdminAccessToken, signUserAccessToken } from '../src/services/tokenService.js';
import { completeOnboardingSchema, registerSchema } from '../src/validators/authValidators.js';
import { createPartRequestSchema } from '../src/validators/cartOrderValidators.js';
import { createProductSchema } from '../src/validators/productValidators.js';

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

  it('returns 401 TOKEN_EXPIRED for expired Admin JWTs while keeping 403 for invalid tokens', async () => {
    const expiredAdminToken = jwt.sign(
      { sub: '1', email: 'admin@partbook.com', role: 'admin', adminRole: 'super_admin' },
      env.jwt.adminAccessSecret,
      { expiresIn: -10, audience: JWT_AUDIENCES.ADMIN, issuer: 'partbook-api' }
    );

    const expiredRes = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${expiredAdminToken}`);

    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.code).toBe('TOKEN_EXPIRED');

    const badRes = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', 'Bearer malformed.invalid.token');

    expect(badRes.status).toBe(403);
  });

  it('enforces Zod input validation on user registration', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'A',
      email: 'not-an-email',
      password: '123',
      mobileNumber: 'bad',
      address: 'short'
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.errors.length).toBeGreaterThanOrEqual(4);

    const validReg = registerSchema.safeParse({
      fullName: 'Rajesh Sharma',
      email: 'rajesh@gmail.com',
      password: 'Password123',
      mobileNumber: '+919876543210',
      address: '24 MG Road, Sector 14, Gurugram 122001'
    });
    expect(validReg.success).toBe(true);

    const validOnboarding = completeOnboardingSchema.safeParse({
      fullName: 'Rajesh Sharma',
      mobileNumber: '+919876543210',
      address: '24 MG Road, Sector 14, Gurugram 122001'
    });
    expect(validOnboarding.success).toBe(true);
  });

  it('blocks unauthorized CORS origins and allows apex + www production siblings', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted-origin.example.com');

    expect(res.status).toBe(403);

    const origUserUrl = env.cors.userFrontendUrl;
    const origAdminUrl = env.cors.adminFrontendUrl;
    try {
      env.cors.userFrontendUrl = 'https://partbook.shop';
      env.cors.adminFrontendUrl = 'https://admin.partbook.shop';
      const prodCorsApp = createApp();

      const apexRes = await request(prodCorsApp)
        .get('/api/health')
        .set('Origin', 'https://partbook.shop');
      expect(apexRes.status).toBe(200);
      expect(apexRes.headers['access-control-allow-origin']).toBe('https://partbook.shop');

      const wwwRes = await request(prodCorsApp)
        .get('/api/health')
        .set('Origin', 'https://www.partbook.shop');
      expect(wwwRes.status).toBe(200);
      expect(wwwRes.headers['access-control-allow-origin']).toBe('https://www.partbook.shop');

      const adminRes = await request(prodCorsApp)
        .get('/api/health')
        .set('Origin', 'https://admin.partbook.shop');
      expect(adminRes.status).toBe(200);
      expect(adminRes.headers['access-control-allow-origin']).toBe('https://admin.partbook.shop');
    } finally {
      env.cors.userFrontendUrl = origUserUrl;
      env.cors.adminFrontendUrl = origAdminUrl;
    }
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
        provider: 'razorpay',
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

  it('rejects removed stripe and sandbox payment routes and providers', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValue({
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

    for (const badProvider of ['stripe', 'sandbox']) {
      const initRes = await request(app)
        .post('/api/payments/initiate')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ provider: badProvider });
      expect(initRes.status).toBe(400);
      expect(initRes.body.message).toBe('Validation failed');
    }

    const sbxVerifyRes = await request(app)
      .post('/api/payments/sandbox/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ orderId: 1 });
    expect(sbxVerifyRes.status).toBe(404);

    const stripeVerifyRes = await request(app)
      .post('/api/payments/stripe/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ orderId: 1, paymentIntentId: 'pi_123' });
    expect(stripeVerifyRes.status).toBe(404);
  });

  it('validates and stores optional chassisNumber cleanly in custom part requests and emails', async () => {
    const omittedChassis = createPartRequestSchema.safeParse({
      partName: 'ABS Wheel Speed Sensor',
      vehicleMake: 'Suzuki',
      vehicleModel: 'Swift',
      vehicleYear: '2021',
      requiredQuantity: 1,
      description: 'Front right wheel speed sensor with 2-pin coupler'
    });
    expect(omittedChassis.success).toBe(true);
    expect(omittedChassis.data.chassisNumber).toBe('');

    const normalizedChassis = createPartRequestSchema.safeParse({
      partName: 'ABS Wheel Speed Sensor',
      vehicleMake: 'Suzuki',
      vehicleModel: 'Swift',
      vehicleYear: '2021',
      chassisNumber: ' ma3fjeb1s00123456 ',
      requiredQuantity: 2,
      description: 'Front right wheel speed sensor with 2-pin coupler'
    });
    expect(normalizedChassis.success).toBe(true);
    expect(normalizedChassis.data.chassisNumber).toBe('MA3FJEB1S00123456');

    const invalidChassis = createPartRequestSchema.safeParse({
      partName: 'ABS Wheel Speed Sensor',
      vehicleMake: 'Suzuki',
      vehicleModel: 'Swift',
      vehicleYear: '2021',
      chassisNumber: 'AB!',
      requiredQuantity: 1,
      description: 'Front right wheel speed sensor with 2-pin coupler'
    });
    expect(invalidChassis.success).toBe(false);

    vi.spyOn(User, 'findByPk').mockResolvedValue({
      id: 7,
      fullName: 'Rajesh Sharma',
      email: 'customer@gmail.com',
      isVerified: true,
      isActive: true
    });

    const createSpy = vi.spyOn(PartRequest, 'create').mockImplementation(async (doc) => ({
      _id: '507f1f77bcf86cd799439099',
      ...doc
    }));

    const userToken = signUserAccessToken({
      id: 7,
      email: 'customer@gmail.com',
      isVerified: true
    });

    const res = await request(app)
      .post('/api/part-requests')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        partName: 'Steering Rack Assembly',
        vehicleMake: 'Maruti Suzuki',
        vehicleModel: 'Baleno',
        vehicleYear: '2022',
        chassisNumber: ' ma3ewb52s00987654 ',
        requiredQuantity: 1,
        description: 'EPS steering rack assembly needed urgently'
      });

    expect(res.status).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        chassisNumber: 'MA3EWB52S00987654'
      })
    );
    expect(createSpy.mock.calls[0][0]).not.toHaveProperty('oemNumber');
    expect(res.body.partRequest.chassisNumber).toBe('MA3EWB52S00987654');

    const badRes = await request(app)
      .post('/api/part-requests')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        partName: 'Steering Rack Assembly',
        vehicleMake: 'Maruti Suzuki',
        vehicleModel: 'Baleno',
        vehicleYear: '2022',
        chassisNumber: 'X',
        requiredQuantity: 1,
        description: 'EPS steering rack assembly needed urgently'
      });

    expect(badRes.status).toBe(400);

    const adminMail = await sendAdminPartRequestEmail({ partRequest: res.body.partRequest });
    const parsedAdminMail = JSON.parse(adminMail.message);
    expect(parsedAdminMail.html).toContain('Chassis Number');
    expect(parsedAdminMail.html).toContain('MA3EWB52S00987654');
    expect(parsedAdminMail.html).not.toContain('OEM Number');

    const userMail = await sendRequestedPartAvailableEmail({
      userEmail: 'customer@gmail.com',
      partRequest: res.body.partRequest,
      product: null
    });
    const parsedUserMail = JSON.parse(userMail.message);
    expect(parsedUserMail.html).toContain('Chassis Number');
    expect(parsedUserMail.html).toContain('MA3EWB52S00987654');
  });

  it('creates catalog parts with a single unified partNumber in the Admin API', async () => {
    const validWithPartNumber = createProductSchema.safeParse({
      name: 'Bosch Rear Brake Shoe Kit',
      partNumber: '0986487551',
      brand: 'Bosch',
      category: 'Braking System',
      description: 'Heavy-duty asbestos-free brake shoe kit',
      price: 1450,
      stock: 15
    });
    expect(validWithPartNumber.success).toBe(true);

    const missingPartNumber = createProductSchema.safeParse({
      name: 'Bosch Rear Brake Shoe Kit',
      brand: 'Bosch',
      category: 'Braking System',
      description: 'Heavy-duty asbestos-free brake shoe kit',
      price: 1450,
      stock: 15
    });
    expect(missingPartNumber.success).toBe(false);

    vi.spyOn(Admin, 'findByPk').mockResolvedValue({
      id: 1,
      email: 'admin@partbook.com',
      role: 'super_admin',
      isActive: true
    });
    vi.spyOn(Product, 'findOne').mockResolvedValueOnce(null);
    const productCreateSpy = vi.spyOn(Product, 'create').mockImplementation(async (doc) => ({
      _id: '507f1f77bcf86cd799439088',
      ...doc
    }));
    const stockHistorySpy = vi.spyOn(StockHistory, 'create').mockResolvedValue({});
    vi.spyOn(AuditLog, 'create').mockResolvedValue({});

    const adminToken = signAdminAccessToken({
      id: 1,
      email: 'admin@partbook.com',
      role: 'super_admin'
    });

    const res = await request(app)
      .post('/api/admin/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('name', 'Bosch Rear Brake Shoe Kit')
      .field('partNumber', ' pn-9864-kit ')
      .field('brand', 'Bosch')
      .field('category', 'Braking System')
      .field('description', 'Heavy-duty asbestos-free brake shoe kit for compact cars')
      .field('price', '1450')
      .field('stock', '15')
      .field('lowStockThreshold', '5')
      .field('isActive', 'true');

    expect(res.status).toBe(201);
    expect(productCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        partNumber: 'PN-9864-KIT',
        sku: 'PN-9864-KIT',
        oemNumber: 'PN-9864-KIT'
      })
    );
    expect(stockHistorySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        partNumber: 'PN-9864-KIT',
        sku: 'PN-9864-KIT'
      })
    );
    expect(res.body.product.partNumber).toBe('PN-9864-KIT');
  });

  it('returns uncached admin product listings including newly added and low-stock parts', async () => {
    vi.spyOn(Admin, 'findByPk').mockResolvedValue({
      id: 1,
      email: 'admin@partbook.com',
      role: 'super_admin',
      isActive: true
    });
    const fakeSort = vi.fn().mockResolvedValueOnce([
      {
        _id: '6b2935b588752a19178d7aa9',
        name: 'Alloy Wheel Set',
        partNumber: 'PARADO-SPL',
        sku: 'PARADO-SPL',
        stock: 2,
        lowStockThreshold: 5,
        isActive: true
      }
    ]);
    vi.spyOn(Product, 'find').mockReturnValueOnce({ sort: fakeSort });

    const adminToken = signAdminAccessToken({
      id: 1,
      email: 'admin@partbook.com',
      role: 'super_admin'
    });

    const listRes = await request(app)
      .get('/api/admin/products?category=Wheels+%26+Alloys')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.headers['cache-control']).toContain('no-store');
    expect(Product.find).toHaveBeenCalledWith({ category: 'Wheels & Alloys' });
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0].partNumber).toBe('PARADO-SPL');
  });

  it('serves dynamic XML sitemap with canonical storefront and active product URLs', async () => {
    const mockSelect = {
      sort: () => ({
        limit: () => ({
          lean: async () => [
            { _id: '6b2935b588752a19178d7aa9', updatedAt: new Date('2026-12-21T14:20:37.315Z') }
          ]
        })
      })
    };
    vi.spyOn(Product, 'find').mockReturnValueOnce({ select: () => mockSelect });

    const origCanonical = env.seo.canonicalSiteUrl;
    try {
      env.seo.canonicalSiteUrl = 'https://www.partbook.shop';
      const res = await request(app).get('/api/sitemap.xml');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/xml');
      expect(res.text).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
      expect(res.text).toContain('<loc>https://www.partbook.shop/</loc>');
      expect(res.text).toContain('<loc>https://www.partbook.shop/request-part</loc>');
      expect(res.text).toContain('<loc>https://www.partbook.shop/parts/6b2935b588752a19178d7aa9</loc>');
    } finally {
      env.seo.canonicalSiteUrl = origCanonical;
    }
  });
});
