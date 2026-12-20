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
import { StockHistory } from '../models/mongo/StockHistory.js';
import { encryptPII, hmacBlindIndex } from '../services/cryptoService.js';

const SAMPLE_PRODUCTS = [
  {
    name: 'Brembo Prime Ceramic Front Brake Pad Set',
    slug: 'brembo-prime-ceramic-front-brake-pad-set',
    partNumber: '04465-0K240',
    sku: 'PB-BRK-001',
    oemNumber: '04465-0K240',
    brand: 'Brembo',
    category: 'Braking System',
    description:
      'Low-dust ceramic compound front brake pads engineered for high thermal stability, crisp pedal modulation, and silent braking across commercial and passenger fleets.',
    price: 3450,
    stock: 24,
    lowStockThreshold: 5,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=900&q=80',
        source: 'seed',
        isPrimary: true
      }
    ],
    technicalSpecs: [
      { key: 'Friction Material', value: 'Copper-Free Ceramic' },
      { key: 'Dimensions', value: '134.8 x 56.2 x 17.5 mm' },
      { key: 'Wear Indicator', value: 'Acoustic + Electronic Slot' },
      { key: 'Warranty', value: '12 Months / 25,000 km' }
    ],
    compatibleVehicles: [
      { make: 'Toyota', model: 'Innova Crysta', yearFrom: 2016, yearTo: 2024, engine: '2.4L Diesel' },
      { make: 'Toyota', model: 'Fortuner', yearFrom: 2016, yearTo: 2024, engine: '2.8L Diesel' }
    ]
  },
  {
    name: 'Bosch High-Efficiency Spin-On Oil Filter',
    slug: 'bosch-high-efficiency-spin-on-oil-filter',
    partNumber: '16510-M79F00',
    sku: 'PB-FLT-002',
    oemNumber: '16510-M79F00',
    brand: 'Bosch',
    category: 'Filters & Fluids',
    description:
      'Multi-layered synthetic micro-glass media filter element with silicone anti-drainback valve for rapid cold-start oil pressure.',
    price: 420,
    stock: 60,
    lowStockThreshold: 5,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=900&q=80',
        source: 'seed',
        isPrimary: true
      }
    ],
    technicalSpecs: [
      { key: 'Thread Size', value: '3/4-16 UNF' },
      { key: 'Bypass Valve Pressure', value: '1.0 Bar' },
      { key: 'Outer Diameter', value: '68 mm' },
      { key: 'Height', value: '75 mm' }
    ],
    compatibleVehicles: [
      { make: 'Maruti Suzuki', model: 'Swift', yearFrom: 2018, yearTo: 2025, engine: '1.2L K12M' },
      { make: 'Maruti Suzuki', model: 'Baleno', yearFrom: 2017, yearTo: 2025, engine: '1.2L DualJet' }
    ]
  },
  {
    name: 'LuK RepSet Pro Complete Clutch Kit with Concentric Slave',
    slug: 'luk-repset-pro-complete-clutch-kit',
    partNumber: '623-3554-33',
    sku: 'PB-CLT-003',
    oemNumber: '623-3554-33',
    brand: 'LuK',
    category: 'Clutch & Transmission',
    description:
      'Complete OEM-grade clutch pressure plate, friction disc, and hydraulic release bearing assembly tested for heavy urban stop-and-go duty.',
    price: 8950,
    stock: 4,
    lowStockThreshold: 5,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1530046339160-ce3e530c7d2f?auto=format&fit=crop&w=900&q=80',
        source: 'seed',
        isPrimary: true
      }
    ],
    technicalSpecs: [
      { key: 'Disc Diameter', value: '225 mm' },
      { key: 'Spline Count', value: '20 Teeth' },
      { key: 'Material', value: 'Organic Riveted Facing' },
      { key: 'Includes CSC', value: 'Yes' }
    ],
    compatibleVehicles: [
      { make: 'Hyundai', model: 'Creta', yearFrom: 2015, yearTo: 2023, engine: '1.6L CRDi' },
      { make: 'Kia', model: 'Seltos', yearFrom: 2019, yearTo: 2024, engine: '1.5L CRDi' }
    ]
  },
  {
    name: 'Monroe OESpectrum Rear Gas Shock Absorber',
    slug: 'monroe-oespectrum-rear-gas-shock-absorber',
    partNumber: '37312-M68P00',
    sku: 'PB-SUS-004',
    oemNumber: '37312-M68P00',
    brand: 'Monroe',
    category: 'Suspension & Steering',
    description:
      'Twin-tube nitrogen-charged shock absorber featuring Twin Technology Active Control System for stable cornering and damping under load.',
    price: 2790,
    stock: 16,
    lowStockThreshold: 5,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=900&q=80',
        source: 'seed',
        isPrimary: true
      }
    ],
    technicalSpecs: [
      { key: 'Damping Type', value: 'Nitrogen Gas Twin-Tube' },
      { key: 'Extended Length', value: '512 mm' },
      { key: 'Compressed Length', value: '332 mm' },
      { key: 'Mounting Type', value: 'Eye / Pin' }
    ],
    compatibleVehicles: [
      { make: 'Tata', model: 'Nexon', yearFrom: 2017, yearTo: 2025, engine: '1.2L Turbo / 1.5L Diesel' },
      { make: 'Tata', model: 'Altroz', yearFrom: 2020, yearTo: 2025, engine: '1.2L Revotron' }
    ]
  },
  {
    name: 'Hella Rallye LED Headlight Bulb Conversion Pair H4 6000K',
    slug: 'hella-rallye-led-headlight-bulb-h4',
    partNumber: 'H4-9003-LED60K',
    sku: 'PB-ELC-005',
    oemNumber: 'H4-9003-LED60K',
    brand: 'Hella',
    category: 'Electrical & Lighting',
    description:
      'CANBUS-ready precision beam H4 LED replacement bulbs with copper heat-pipe cooling and anti-glare cut-off pattern.',
    price: 3199,
    stock: 11,
    lowStockThreshold: 5,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=900&q=80',
        source: 'seed',
        isPrimary: true
      }
    ],
    technicalSpecs: [
      { key: 'Socket Base', value: 'H4 / P43t' },
      { key: 'Color Temperature', value: '6000K Pure White' },
      { key: 'Voltage', value: '12V / 24V Compatible' },
      { key: 'Ingress Protection', value: 'IP67 Waterproof' }
    ],
    compatibleVehicles: [
      { make: 'Mahindra', model: 'Scorpio-N', yearFrom: 2022, yearTo: 2025, engine: '2.2L mHawk' },
      { make: 'Mahindra', model: 'Bolero', yearFrom: 2015, yearTo: 2025, engine: '1.5L mHawk75' }
    ]
  },
  {
    name: 'Mahle Behr Aluminum Engine Radiator Assembly',
    slug: 'mahle-behr-aluminum-engine-radiator',
    partNumber: '19010-5R0-003',
    sku: 'PB-CLG-006',
    oemNumber: '19010-5R0-003',
    brand: 'Mahle',
    category: 'Cooling & HVAC',
    description:
      'Brazed aluminum core radiator with reinforced glass-filled polyamide tanks for superior heat dissipation in extreme ambient temperatures.',
    price: 6450,
    stock: 3,
    lowStockThreshold: 5,
    images: [
      {
        url: 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=900&q=80',
        source: 'seed',
        isPrimary: true
      }
    ],
    technicalSpecs: [
      { key: 'Core Material', value: 'Brazed Aluminum' },
      { key: 'Core Dimensions', value: '650 x 398 x 26 mm' },
      { key: 'Inlet / Outlet', value: '32 mm / 32 mm' },
      { key: 'Pressure Tested', value: '1.4 Bar' }
    ],
    compatibleVehicles: [
      { make: 'Honda', model: 'City', yearFrom: 2014, yearTo: 2024, engine: '1.5L i-VTEC' },
      { make: 'Honda', model: 'Amaze', yearFrom: 2018, yearTo: 2024, engine: '1.2L i-VTEC' }
    ]
  }
];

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

  // Seed MongoDB Products
  for (const item of SAMPLE_PRODUCTS) {
    const existing = await Product.findOne({ sku: item.sku });
    if (!existing) {
      const created = await Product.create({
        ...item,
        createdByAdminId: Number(admin.id),
        updatedByAdminId: Number(admin.id)
      });
      await StockHistory.create({
        productId: created._id,
        partNumber: created.partNumber || created.oemNumber || created.sku,
        sku: created.sku,
        partName: created.name,
        changeType: 'initial',
        quantityDelta: created.stock,
        previousStock: 0,
        newStock: created.stock,
        referenceType: 'admin',
        referenceId: String(admin.id),
        note: 'Initial catalog seed stock',
        performedBy: `admin:${admin.id}`
      });
      console.log('Seeded Product:', created.sku);
    }
  }

  console.log('Partbook seed completed successfully.');
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
