# NexWaste — Server (REST API & Backend)

> **Smart Waste Collection & Recycling Platform API** — A type-safe Express 5 + TypeScript + MongoDB backend powering role-based waste collection workflows, Better Auth JWKS authentication, Stripe Checkout with idempotent cryptographic webhooks, Cloudinary media uploads, MongoDB analytics aggregations, and a database-grounded Google Gemini AI Recycling Assistant.

- **Backend Repository:** [NexWaste-server](https://github.com/rashid-datawiz/NexWaste-server)
- **Frontend Repository:** [NexWaste-client](https://github.com/rashid-datawiz/NexWaste-client)
- **Live Deployment:** `https://nex-waste-server.vercel.app` (`GET /api/health`)

---

## Problem Solved & Architectural Guarantees

Traditional waste collection backends break down when pricing changes mid-order, payments are confirmed from untrusted client redirects, or operators accidentally access unassigned customer data. **NexWaste Server** enforces strict server-side invariants:

- **Zero-Trust RBAC & Resource Ownership:** Public registration is locked to `CUSTOMER` accounts via Better Auth hooks. Every protected endpoint verifies a signed `Authorization: Bearer <token>` JWT against Better Auth's JWKS (`jose`), enforces `requireRole(...)`, and scopes queries to `customerId` or `operatorId`.
- **Immutable Price Snapshots:** When a customer books a pickup, `unitPriceSnapshot` is copied from `WasteCategory.pricePerKg` on the server. `estimatedFee` and `finalFee` are always computed server-side from locked snapshots—never trusted from client payloads.
- **Idempotent Stripe Payments:** `POST /api/webhooks/stripe` is mounted with `express.raw({ type: 'application/json' })` *before* `express.json()` and verified with `stripe.webhooks.constructEvent`. Invoices are marked `PAID` **only** by verified webhooks; duplicate deliveries safely return `200` without duplicating records.
- **Mass-Balance Recycling Validation:** Sorting records are permitted **only** after `status === 'PAID'` and strictly enforce `|recyclableWeightKg + nonRecyclableWeightKg - actualWeightKg| < 0.001`. Requests transition to `COMPLETED` only when every item is `PROCESSED`.
- **Safe Soft-Deactivation:** Deleting a referenced `WasteCategory`, `ServiceArea`, `RecyclingCenter`, or `Operator` automatically soft-deactivates (`isActive: false`) instead of breaking historical invoices/analytics (and revokes active sessions for deactivated operators).
- **DB-Grounded Gemini AI:** `POST /api/ai/chat` dynamically injects live active categories and service areas from MongoDB into the system instruction while prohibiting fabricated user records or stats.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Runtime & Framework** | Node.js (`>= 20`), Express 5, TypeScript (`NodeNext` ESM) |
| **Database & ODM** | MongoDB Atlas, Mongoose 9 |
| **Authentication** | Better Auth (MongoDB Adapter + JWT Plugin + Email/Password + Google OAuth), `jose` JWKS verification |
| **Validation** | Zod 4 |
| **Payments** | Stripe Checkout + Raw-Body Cryptographic Webhook |
| **Media Storage** | Cloudinary + Multer (memory storage, MIME & 5 MB validation) |
| **AI Assistant** | Google Gemini API (`@google/genai`) |
| **Deployment** | Vercel Serverless (`vercel.json` + `api/index.js` + `src/vercel.ts`) |

---

## Collection & Payment State Machine

- **Request Statuses:**  
  `REQUESTED` → `APPROVED` → `SCHEDULED` → `COLLECTED` → `AWAITING_PAYMENT` → `PAID` → `COMPLETED`  
  *(Pre-collection terminal states: `CANCELLED`, `REJECTED`)*
- **Payment Statuses (Tracked Independently):**  
  `UNPAID` | `PENDING` | `PAID` | `FAILED`
- **Item Processing Statuses:**  
  `PENDING` | `PROCESSED`

---

## REST API Overview (`/api/...`)

### Health & Public Catalog (No Auth)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service health & environment check |
| `GET` | `/api/public/categories` | Active `WasteCategory` list |
| `GET` | `/api/public/areas` | Active `ServiceArea` list |
| `GET` | `/api/public/recycling-centers` | Active `RecyclingCenter` list |

### Auth & Shared Authenticated (`verifyJWT`)
| Method | Endpoint | Description |
|---|---|---|
| `ALL` | `/api/auth/*` | Better Auth handler (sign-up, sign-in, Google OAuth, `/token`, JWKS) |
| `GET / PATCH` | `/api/users/me` | Get or update own profile (`name`, `phone`, `image`) |
| `GET / PATCH` | `/api/notifications` (`/:id/read`, `/read-all`) | List own notifications and mark read |
| `POST` | `/api/upload?folder=...` | Upload JPEG/PNG/WebP image (`<= 5 MB`) to Cloudinary |
| `POST` | `/api/ai/chat` | DB-grounded Gemini recycling assistant |

### Customer (`requireRole('CUSTOMER')`)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/customer/dashboard` | 6 summary metrics, status overview & recent requests |
| `POST / GET` | `/api/customer/requests` | Create request (price snapshot) / list own requests (search, filter, sort, paginate) |
| `GET` | `/api/customer/requests/:id` | Own request details & payment records |
| `PATCH` | `/api/customer/requests/:id/cancel` | Cancel pre-collection request |
| `POST` | `/api/payments/create-checkout-session` | Create Stripe Checkout session for own `AWAITING_PAYMENT` request |
| `GET` | `/api/customer/payments` | Own paginated payment history |

### Operator (`requireRole('OPERATOR')`)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/operator/dashboard` | 6 summary metrics + 3 analytics chart datasets |
| `GET` | `/api/operator/requests` (`/:id`) | Own assigned requests (search, filter, sort, paginate) |
| `PATCH` | `/api/operator/requests/:id/schedule` | Confirm `scheduledDate` & `scheduledTimeSlot` → `SCHEDULED` |
| `PATCH` | `/api/operator/requests/:id/collect` | Record actual weights & optional proof → compute `finalFee` → `AWAITING_PAYMENT` |
| `PATCH` | `/api/operator/requests/:id/recycling` | Record mass-balanced recyclable/non-recyclable weights (`PAID` only) |
| `PATCH` | `/api/operator/requests/:id/complete` | Verify all items `PROCESSED` → `COMPLETED` |

### Admin (`requireRole('ADMIN')`)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/admin/dashboard` | 9 KPI summary cards + **7 parallel MongoDB aggregation pipelines** |
| `CRUD` | `/api/admin/categories` (`/:id`) | Manage waste categories (with safe soft-deactivation) |
| `CRUD` | `/api/admin/areas` (`/:id`) | Manage service areas (with safe soft-deactivation) |
| `CRUD` | `/api/admin/recycling-centers` (`/:id`) | Manage recycling centers (with safe soft-deactivation) |
| `CRUD` | `/api/admin/operators` (`/:id`) | Provision & manage field operators + live assignment stats |
| `GET` | `/api/admin/requests` (`/:id`) | Global request queue (search, status/payment filters, sort, paginate) |
| `PATCH` | `/api/admin/requests/:id/approve` | Approve & assign active operator → `APPROVED` |
| `PATCH` | `/api/admin/requests/:id/reassign` | Reassign operator before collection |
| `PATCH` | `/api/admin/requests/:id/reject` | Reject with documented reason → `REJECTED` |

### Webhooks (No JWT — Signature Verified)
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/webhooks/stripe` | Raw-body Stripe Checkout webhook (`checkout.session.completed`, `async_payment_succeeded`, `expired`, `async_payment_failed`) |

---

## Project Structure

```text
server/
├── api/index.js                # Vercel serverless entrypoint
├── vercel.json                 # Vercel build & rewrite configuration
├── .env.example                # Documented environment variable template
└── src/
    ├── config/                 # env.ts (Zod-validated), db.ts (Mongoose connection)
    ├── constants/              # Shared enums & transition constants
    ├── lib/                    # Better Auth config, HTTP error helper, validation helpers
    ├── middleware/             # verifyJWT (JWKS) & requireRole RBAC middleware
    ├── models/                 # User, WasteCategory, ServiceArea, RecyclingCenter, CollectionRequest, Payment, Notification
    ├── modules/                # admin, ai, customer, notification, operator, payment, public, upload, user
    ├── routes/                 # Central /api router mount
    ├── scripts/seed.ts         # Idempotent seed script (users, categories, areas, centers)
    ├── app.ts                  # Express app factory (CORS, Better Auth, raw Stripe webhook, JSON)
    ├── server.ts               # Local HTTP listener with EADDRINUSE guard
    └── vercel.ts               # Cached serverless initializer for Vercel
```

---

## Local Development Setup

### 1. Clone & Install
```bash
git clone https://github.com/rashid-datawiz/NexWaste-server.git
cd NexWaste-server
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your credentials:
```bash
cp .env.example .env
```

Required variables:
- `PORT=5001` *(avoids macOS AirPlay Receiver conflict on port `5000`)*
- `CLIENT_URL=http://localhost:3000`
- `MONGODB_URI`
- `BETTER_AUTH_SECRET` *(min 32 characters)*
- `BETTER_AUTH_URL=http://localhost:5001`
- `BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3000`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`

### 3. Seed Demo Data (Idempotent)
```bash
npm run seed
```
Seeds 1 Admin, 2 Operators, 1 Customer, 5 Waste Categories, 4 Service Areas, and 3 Recycling Centers, and prints demo credentials.

### 4. Start Development Server
```bash
npm run dev
```
API listens at `http://localhost:5001` (`GET /api/health`).

### Local Stripe Webhook Forwarding
```bash
stripe listen --forward-to http://localhost:5001/api/webhooks/stripe --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.expired,checkout.session.async_payment_failed
```

### Available Scripts
| Command | Description |
|---|---|
| `npm run dev` | Start hot-reloading dev server (`tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start` | Run compiled `dist/server.js` |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run seed` | Idempotently seed database with demo accounts & catalog |

---

## License

Built as the backend API for the NexWaste Smart Waste Collection & Recycling Platform.
