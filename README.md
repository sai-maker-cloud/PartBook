# Partbook — Automobile Parts E-Commerce Platform

Full-stack, production-grade B2B & retail automobile parts platform featuring a **strictly separated User Panel and Admin Panel**, **polyglot persistence (MySQL + MongoDB)**, **end-to-end channel and data security**, **real-time atomic inventory management**, **dual-sided Gmail notifications**, **PDF Order Reports & Tax Invoices**, and a **minimalistic Black & White UI**.

---

## 1. Architecture & Directory Layout

```text
partbook/
├── docker-compose.yml          # Local MySQL 8.0 & MongoDB 7.0 services
├── backend/                    # Node.js + Express REST API
│   ├── src/
│   │   ├── config/             # Env validation, MySQL (Sequelize), MongoDB (Mongoose)
│   │   ├── database/
│   │   │   ├── mysql/schema.sql & init.js
│   │   │   └── seed.js         # Default Admin, verified demo workshop user, GST rates, catalog
│   │   ├── models/
│   │   │   ├── mysql/          # User, OtpVerification, Admin, CategoryTaxRate, CartItem, Order, OrderItem, Payment, ReturnTicket, AuditLog
│   │   │   └── mongo/          # Product, StockHistory, PartRequest
│   │   ├── middleware/         # verifyUserToken, requireVerifiedUser, verifyAdminToken, CSRF, rate limiters, Zod, HTTPS
│   │   ├── services/           # AES-256-GCM crypto, dual JWT, SMS OTP, Google OAuth, Cloudinary/S3/Local media, atomic stock, Razorpay/Stripe, PDFKit, Nodemailer Gmail
│   │   ├── controllers/
│   │   └── routes/
│   └── tests/                  # Vitest security, inventory, GST, payment HMAC, PDF & API isolation tests
├── user-frontend/              # Customer & Auto Shop Portal (React + Vite + Tailwind, port 5173)
└── admin-frontend/             # Isolated Admin Operations Portal (React + Vite + Tailwind, port 5174)
```

---

## 2. Security Highlights

- **Strict Portal & Token Isolation:** Separate JWT secrets (`USER_JWT_*` vs `ADMIN_JWT_*`) and JWT audiences (`partbook-user-portal` vs `partbook-admin-portal`). `verifyAdminToken` rejects all customer tokens.
- **PII Protection at Rest:** Mobile numbers and Shop Delivery Addresses are encrypted in MySQL with **AES-256-GCM** (random 12-byte IV per record) and indexed via **HMAC-SHA256** blind indexes.
- **Passwords & OTP 2FA:** Passwords hashed with **bcrypt** (12 salt rounds). 6-digit SMS OTPs are HMAC-hashed in `otp_verifications` with 5-minute expiration and max 3 verification attempts.
- **Channel & Request Hardening:** `helmet`, strict `CORS` whitelist (`5173` & `5174`), `express-mongo-sanitize`, `Zod` schema validation, double-submit CSRF cookie protection on refresh/logout, `express-rate-limit` on auth/OTP/payment routes, and TLS 1.3 HTTPS server support.

---

## 3. Setup & Running Locally

### Step 1: Start Databases (MySQL & MongoDB)
Using Docker Compose:
```bash
docker compose up -d
```
*(Or connect to your local MySQL 8.0 and MongoDB instances via `backend/.env`.)*

### Step 2: Configure Environment Files
Copy each `.env.example` to `.env`:
```bash
cp backend/.env.example backend/.env
cp user-frontend/.env.example user-frontend/.env
cp admin-frontend/.env.example admin-frontend/.env
```

### Step 3: Install Dependencies, Initialize Schema & Seed
```bash
cd backend
npm install
npm run db:init
npm run db:seed
npm run dev
```

In separate terminals:
```bash
cd user-frontend
npm install
npm run dev
```
```bash
cd admin-frontend
npm install
npm run dev
```

### Default Seeded Accounts (Development)
- **Admin Portal (`http://localhost:5174`):** `admin@partbook.com` / `Admin@Partbook2026!`
- **Verified Customer/Shop (`http://localhost:5173`):** `workshop@partbook.com` / `User@Partbook2026!`

### Step 4: Run Tests & Production Builds
```bash
cd backend && npm test
cd user-frontend && npm run build
cd admin-frontend && npm run build
```
