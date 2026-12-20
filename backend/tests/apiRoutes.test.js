import request from 'supertest';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Admin, AuditLog, Order, ReturnTicket, User } from '../src/models/mysql/index.js';
import { PartRequest } from '../src/models/mongo/PartRequest.js';
import { Product } from '../src/models/mongo/Product.js';
import { StockHistory } from '../src/models/mongo/StockHistory.js';
import * as emailService from '../src/services/emailService.js';
import { sendAdminPartRequestEmail, sendRequestedPartAvailableEmail } from '../src/services/emailService.js';
import * as mediaService from '../src/services/mediaService.js';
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

  it('enforces mandatory defect proof photo, blocks duplicate active return tickets, and notifies Admin/User via email', async () => {
    vi.spyOn(User, 'findByPk').mockResolvedValue({
      id: 7,
      fullName: 'Rajesh Sharma',
      email: 'customer@gmail.com',
      isVerified: true,
      isActive: true,
      shopAddressEncrypted: 'v1:encrypted'
    });
    vi.spyOn(Admin, 'findByPk').mockResolvedValue({
      id: 1,
      email: 'admin@partbook.com',
      role: 'super_admin',
      isActive: true
    });

    const userToken = signUserAccessToken({
      id: 7,
      email: 'customer@gmail.com',
      isVerified: true
    });
    const adminToken = signAdminAccessToken({
      id: 1,
      email: 'admin@partbook.com',
      role: 'super_admin'
    });

    const completedOrder = {
      id: 88,
      userId: 7,
      orderNumber: 'PB-20261220-RET01',
      customerNameSnapshot: 'Rajesh Sharma',
      customerEmail: 'customer@gmail.com',
      status: 'Completed',
      completedAt: new Date(),
      items: [{ id: 12, partName: 'Brembo Brake Pad Set', sku: 'PB-BRK-01', quantity: 1 }]
    };

    // 1. Missing defect proof photo -> 400
    vi.spyOn(Order, 'findOne').mockResolvedValueOnce(completedOrder);
    const missingPhotoRes = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${userToken}`)
      .field('orderId', '88')
      .field('orderItemId', '12')
      .field('type', 'replacement')
      .field('reason', 'Damaged / Broken on arrival')
      .field('description', 'Brake pad backing plate arrived cracked inside box.');
    expect(missingPhotoRes.status).toBe(400);
    expect(missingPhotoRes.body.message).toContain('proof photo');

    const onePixelPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );

    // 2. Duplicate active ticket -> 409
    vi.spyOn(Order, 'findOne').mockResolvedValueOnce(completedOrder);
    vi.spyOn(ReturnTicket, 'findOne').mockResolvedValueOnce({
      id: 500,
      ticketNumber: 'RET-PB-EXIST1',
      status: 'Requested'
    });
    const dupRes = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${userToken}`)
      .field('orderId', '88')
      .field('orderItemId', '12')
      .field('type', 'replacement')
      .field('reason', 'Damaged / Broken on arrival')
      .field('description', 'Brake pad backing plate arrived cracked inside box.')
      .attach('evidence', onePixelPng, { filename: 'defect.png', contentType: 'image/png' });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.message).toContain('RET-PB-EXIST1');

    // 3. Valid defect return with photo -> 201 + uploads proof + emails admin
    vi.spyOn(Order, 'findOne').mockResolvedValueOnce(completedOrder);
    vi.spyOn(ReturnTicket, 'findOne').mockResolvedValueOnce(null);
    const uploadSpy = vi
      .spyOn(mediaService, 'uploadImageBuffer')
      .mockResolvedValueOnce({ url: 'https://res.cloudinary.com/demo/image/upload/defect1.png' });
    const createTicketSpy = vi.spyOn(ReturnTicket, 'create').mockImplementationOnce(async (data) => ({
      id: 501,
      ...data
    }));
    const adminMailSpy = vi
      .spyOn(emailService, 'sendAdminReturnTicketEmail')
      .mockResolvedValueOnce({ deliverySent: true });

    const okRes = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${userToken}`)
      .field('orderId', '88')
      .field('orderItemId', '12')
      .field('type', 'replacement')
      .field('reason', 'Damaged / Broken on arrival')
      .field('description', 'Brake pad backing plate arrived cracked inside box.')
      .attach('evidence', onePixelPng, { filename: 'defect.png', contentType: 'image/png' });

    expect(okRes.status).toBe(201);
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(createTicketSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 88,
        orderItemId: 12,
        evidenceUrls: ['https://res.cloudinary.com/demo/image/upload/defect1.png'],
        status: 'Requested'
      })
    );
    expect(adminMailSpy).toHaveBeenCalledTimes(1);

    // 4. Admin updates return status -> notifies customer
    const mockTicket = {
      id: 501,
      ticketNumber: 'RET-PB-TEST99',
      status: 'Requested',
      adminNotes: '',
      order: completedOrder,
      orderItem: completedOrder.items[0],
      update: vi.fn(async function update(patch) {
        Object.assign(this, patch);
        return this;
      })
    };
    vi.spyOn(ReturnTicket, 'findByPk').mockResolvedValueOnce(mockTicket);
    vi.spyOn(AuditLog, 'create').mockResolvedValueOnce({});
    const userMailSpy = vi
      .spyOn(emailService, 'sendReturnTicketUpdateEmail')
      .mockResolvedValueOnce({ deliverySent: true });

    const patchRes = await request(app)
      .patch('/api/admin/returns/501/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Approved', adminNotes: 'Replacement unit dispatched today.' });

    expect(patchRes.status).toBe(200);
    expect(mockTicket.status).toBe('Approved');
    expect(userMailSpy).toHaveBeenCalledTimes(1);
  });
});
