import bcrypt from 'bcryptjs';
import { connectMySQL } from '../config/mysql.js';
import { connectMongoDB } from '../config/mongodb.js';
import {
  BCRYPT_SALT_ROUNDS,
  DEFAULT_CATEGORY_TAX_RATES
} from '../config/constants.js';
import {
  Admin,
  CategoryTaxRate,
  User,
  sequelize
} from '../models/mysql/index.js';
import { Product } from '../models/mongo/Product.js';
import { encryptPII, hmacBlindIndex } from '../services/cryptoService.js';

async function seed() {
  await connectMySQL();
  await sequelize.sync();
  await connectMongoDB();

  // Seed default Admin
  const adminEmail = 'admin@partbook.com';
  let admin = await Admin.findOne({ where: { email: adminEmail } });
  if (!admin) {
    const passwordHash = await bcrypt.hash('Admin@Partbook2026!', BCRYPT_SALT_ROUNDS);
    admin = await Admin.create({
      fullName: 'Partbook Chief Administrator',
      email: adminEmail,
      passwordHash,
      role: 'super_admin',
      isActive: true
    });
    console.log('Seeded default Admin:', adminEmail);
  }

  // Seed sample verified mechanic user
  const userEmail = 'workshop@partbook.com';
  const existingUser = await User.findOne({ where: { email: userEmail } });
  if (!existingUser) {
    const passwordHash = await bcrypt.hash('User@Partbook2026!', BCRYPT_SALT_ROUNDS);
    const mobile = '+919876543210';
    const address = 'Plot 42, Industrial Auto Market, Sector 18, Gurugram, Haryana 122015';
    await User.create({
      fullName: 'Rajesh Sharma',
      email: userEmail,
      passwordHash,
      authProvider: 'local',
      mobileEncrypted: encryptPII(mobile),
      mobileHash: hmacBlindIndex(mobile),
      shopName: null,
      shopAddressEncrypted: encryptPII(address),
      gstin: null,
      isVerified: true,
      isActive: true
    });
    console.log('Seeded default Verified User:', userEmail);
  }

  // Seed Category Tax Rates
  for (const [category, gstPercentage] of Object.entries(DEFAULT_CATEGORY_TAX_RATES)) {
    await CategoryTaxRate.findOrCreate({
      where: { category },
      defaults: {
        category,
        gstPercentage,
        hsnCode: gstPercentage === 28 ? '8708' : '8421',
        updatedByAdminId: admin.id
      }
    });
  }
  console.log('Seeded Category GST Tax Rates.');

  console.log('Partbook seed completed successfully (no sample products inserted).');
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
