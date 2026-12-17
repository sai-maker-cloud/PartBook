export const JWT_AUDIENCES = {
  USER: 'partbook-user-portal',
  ADMIN: 'partbook-admin-portal'
};

export const ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Packed',
  'Shipped',
  'Completed',
  'Cancelled'
];

export const ORDER_STATUS_TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Packed', 'Shipped', 'Cancelled'],
  Packed: ['Shipped', 'Cancelled'],
  Shipped: ['Completed'],
  Completed: [],
  Cancelled: []
};

export const PAYMENT_STATUSES = ['Pending', 'Paid', 'Failed', 'Refunded'];

export const PART_REQUEST_STATUSES = [
  'Pending',
  'Reviewing',
  'Sourced & Listed',
  'Unavailable'
];

export const RETURN_STATUSES = ['Requested', 'Approved', 'Rejected', 'Completed'];

export const PART_CATEGORIES = [
  'Engine & Drivetrain',
  'Braking System',
  'Suspension & Steering',
  'Electrical & Lighting',
  'Filters & Fluids',
  'Clutch & Transmission',
  'Body & Mirrors',
  'Cooling & HVAC',
  'Exhaust & Emissions',
  'Tools & Workshop'
];

export const DEFAULT_CATEGORY_TAX_RATES = {
  'Engine & Drivetrain': 28,
  'Braking System': 28,
  'Suspension & Steering': 28,
  'Electrical & Lighting': 18,
  'Filters & Fluids': 18,
  'Clutch & Transmission': 28,
  'Body & Mirrors': 28,
  'Cooling & HVAC': 28,
  'Exhaust & Emissions': 28,
  'Tools & Workshop': 18
};

export const OTP_CONFIG = {
  LENGTH: 6,
  EXPIRY_MINUTES: 5,
  MAX_ATTEMPTS: 3
};

export const BCRYPT_SALT_ROUNDS = 12;
