# Bechedaw API (Backend)

Express 5 + MongoDB REST API for **Bechedaw.com**, a community marketplace for pre-owned goods in
Bangladesh. It powers the Next.js frontend: seller applications, listings and moderation, orders,
Stripe Checkout in BDT with server-side verification and refunds, reviews, wishlist, notifications,
dashboard analytics, image uploads and the Gemini-powered Bechedaw Assistant.

- **Live API:** add the deployed URL here after deployment
- **Health check:** `GET /api/health`
- **Frontend repository:** https://github.com/MohamadOmarFaruk/Bechedao-Frontend
- **Backend repository:** https://github.com/MohamadOmarFaruk/Bechedao-Backend

## Key features

- **Authentication and roles:** works with Better Auth running in the Next.js app; every request is
  authorized against the user's current role, seller status and ban state. Public signup can only
  create buyer or seller accounts; admins promote sellers from the admin dashboard.
- **Seller applications:** sellers complete shop details and a supporting document; admins approve
  or reject applications, and sellers are notified of the decision.
- **Categories:** public list of active categories plus admin create, edit, activate/deactivate and
  safe delete.
- **Listings:** public catalogue of approved listings with search, category, condition, location,
  price range, sorting and pagination; featured listings; seller create/edit/delete with up to five
  images; admin moderation (approve, reject, feature/unfeature, remove). Unapproved listings are
  visible only to their owner and admins.
- **Orders:** buying flow with listing reservation, order lifecycle (pending, confirmed, shipped,
  delivered, cancelled, refunded), status timeline, cancellation of unpaid orders and PDF receipts.
- **Payments:** Stripe Checkout in BDT; amounts are read from the database, payments are verified
  server-side, every transaction is recorded with a unique transaction ID, duplicate payments are
  prevented and admins can issue refunds.
- **Reviews:** one review per delivered order; public seller reviews and admin moderation.
- **Wishlist and notifications:** per-user saved listings and in-app notifications.
- **Analytics:** MongoDB aggregation pipelines for buyer, seller and admin dashboards (orders,
  revenue, listings by status, monthly trends and more).
- **Bechedaw Assistant:** `POST /api/ai/chat` uses Google Gemini with retrieval of real approved
  listings, rate limiting and prompt-injection protection. It never invents listings, prices or
  availability.
- **Uploads:** image and application-document uploads to ImgBB through the server.
- **Serverless ready:** the Express app is exported as a Vercel handler (`api/index.js`,
  `vercel.json`).

## Tech stack

Node.js 20+ · Express 5 · MongoDB driver 7 · JOSE · Stripe REST API · ImgBB API · Google Gemini REST
API · dotenv.

## Project structure

```text
Bechedao-Backend/
├── api/index.js                 # Vercel serverless entrypoint
├── index.js                     # Server entry (local + serverless handler)
├── vercel.json                  # Routes traffic to the handler
├── scripts/seed-bechedaw.mjs    # Demo data seeder
├── .env.example                 # Environment variable names only
└── src/
    ├── app.js                   # Express app, routes, error handling
    ├── config/                  # Constants, database connection
    ├── middleware/              # Authentication and role guards
    ├── module/                  # ai, analytics, categories, listings, notifications,
    │                            # orders, payments, reviews, seller-applications,
    │                            # uploads, users, wishlist
    └── utils/                   # Shared helpers (Stripe, Gemini, notifications)
```

Each module follows `route.js` + `controller.js` (+ `model.js` for database work).

## Getting started

### Prerequisites

- Node.js 20+
- A MongoDB database (shared with the frontend)
- The Next.js frontend running (default `http://localhost:3000`)
- Stripe secret key (payments), ImgBB API key (uploads) and a Gemini API key (assistant, optional)

### 1. Install

```bash
git clone https://github.com/MohamadOmarFaruk/Bechedao-Backend.git
cd Bechedao-Backend
npm install
```

### 2. Environment

Copy `.env.example` to `.env` and fill in real values. Never commit secrets.

| Variable | Required | Purpose |
|---|---|---|
| `SERVER_PORT` / `PORT` | no | Local port (defaults to `5000`) |
| `NODE_ENV` | no | `development` or `production` |
| `MONGODB_URI` | yes | MongoDB connection string |
| `MONGODB_DATABASE` | no | Database name (defaults to `bechedaw`) |
| `FRONTEND_URL` | yes | Allowed frontend origin(s), comma separated |
| `CLIENT_URL` | no | Extra fallback frontend origin(s) |
| `AUTH_JWKS_URL` | no | Public key endpoint used to verify tokens issued by the frontend |
| `AUTH_ISSUER`, `AUTH_AUDIENCE`, `AUTH_JWT_ALGORITHM` | no | Token verification settings; must match the frontend |
| `STRIPE_SECRET_KEY` | for payments | Stripe secret key |
| `IMGBB_API_KEY` | for uploads | ImgBB API key |
| `GEMINI_API_KEY` | optional | Enables the Bechedaw Assistant |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | no | Gemini model names |

### 3. Run

```bash
npm run dev     # nodemon
npm start       # production
```

The API listens on `http://localhost:5000` (or `PORT` / `SERVER_PORT`). Check
`GET /api/health`.

### 4. Demo data (optional)

Start the backend and frontend first, then run:

```bash
npm run seed
```

This creates demo categories, listings, orders, reviews and accounts for local testing. Test
credentials are shared privately in the project submission.

## API modules

All routes are mounted under `/api` and return JSON.

- `/api/users` — profile, admin user management (ban/unban, promote)
- `/api/seller-applications` — seller application submission and admin review
- `/api/categories` — category listing and admin CRUD
- `/api/listings` — public catalogue, seller listing management and admin moderation
- `/api/orders` — checkout orders, sales, purchases, status updates and PDF receipts
- `/api/payments` — Stripe Checkout sessions, verification, payment history and refunds
- `/api/reviews` — delivered-order reviews and admin moderation
- `/api/wishlist` and `/api/notifications` — saved listings and in-app notifications
- `/api/analytics` — aggregation dashboards for buyer, seller and admin
- `/api/ai` — Bechedaw Assistant chat and health check
- `/api/uploads` — image and document uploads

## Deployment (Vercel)

1. Import this repository in Vercel.
2. Add the environment variables above; set `FRONTEND_URL` to the deployed frontend origin and make
   sure the auth settings match the frontend.
3. Deploy — `vercel.json` rewrites all traffic to the serverless handler in `api/index.js`.
4. Point the frontend's `NEXT_PUBLIC_APP_API_URL` at the deployed backend URL.

## Security notes

- No API keys, database credentials or account passwords are stored in this repository.
  Configuration comes from environment variables; only `.env.example` (names only) is tracked and
  `.env` is ignored.
- Order amounts, payment status and role permissions are always validated on the server.
- Demo accounts created by the seeder are for local evaluation only; use unique credentials before
  seeding any deployed database.

## Test credentials

To keep the deployed marketplace secure, account passwords are not published in this repository.
Test credentials for the admin, seller and buyer roles are provided in the project submission form.

## Author

**Mohammad Omar Faruk**

- GitHub: [MohamadOmarFaruk](https://github.com/MohamadOmarFaruk)
