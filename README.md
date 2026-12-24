# Prakshal EduHub

Prakshal EduHub is a branch-scoped learning and institute management platform for Prakshal IT Academy, Gandhinagar. It includes a React and TypeScript workspace, an Express API, and MongoDB persistence.

## Run locally

Use Node.js 24 and npm. Install from the repository root.

```powershell
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). With no `MONGODB_URI` configured, development starts an isolated MongoDB replica set, seeds demonstration records, and opens the branch administrator dashboard. The first run downloads a MongoDB server binary. The account menu can switch among all six roles. Demo changes are discarded when the demo API stops. Demo mode disables SMTP, Cloudinary, and OpenAI.

`npm run demo` explicitly starts a fresh demo. `npm run build` builds the frontend. `npm test` runs the API integration tests against an isolated MongoDB replica set. The demo is disabled in production.

Run `npx playwright install chromium` once and then `npm run test:browser` against the running demo. The browser suite exercises academic workflows and checks all six dashboards at desktop, tablet, and mobile widths. Set `EDUHUB_BROWSER_CHANNEL=chrome` to use an installed Chrome instead.

## Run with a persistent database

1. Copy `.env.example` to `.env` and set a replica-set MongoDB URI and a randomly generated JWT secret. MongoDB Atlas works with a database user scoped to this application. Transactions for attendance and payment recording require a replica set.
2. Set `BOOTSTRAP_NAME`, `BOOTSTRAP_EMAIL` and `BOOTSTRAP_PASSWORD` and run `npm run bootstrap`. It provisions the initial super administrator in Gandhinagar. Remove the bootstrap password afterward.
3. Run `npm run dev`. Sign in as the administrator and provision branches, staff, courses and batches.
4. For an empty nonproduction database, `npm run seed` creates demonstration records. Set `DEMO_PASSWORD` before seeding if you need to sign in with the seeded accounts through the login form. The seed script refuses to populate a database that already has the Gandhinagar branch.

The backend listens on port 4100 by default. The Vite server proxies `/api`, so browser authentication uses same-origin cookies.

## Deploy

### MongoDB Atlas and Render

1. Create the Atlas cluster and database user. Allow the Render service's egress addresses in Atlas and configure backups for the production cluster.
2. Create a Render Blueprint using `render.yaml`. Set `MONGODB_URI` and the HTTPS frontend origin in `APP_ORIGINS`. Render generates the JWT secret. Keep the service's health check at `/api/health`.
3. Provision the initial super administrator with `npm run bootstrap` in an environment that can reach the production database. Keep `BOOTSTRAP_PASSWORD` out of version control and remove it after provisioning.
4. Set `TRUST_PROXY` to the actual number of trusted proxy hops for your deployment. Verify real-client IP behavior and rate limits behind your proxy before accepting production traffic.

### Vercel

Use the repository root for the Vercel project. `vercel.json` installs the npm workspaces, builds the frontend and serves `frontend/dist`. Update the external API rewrite if the Render hostname differs from `prakshal-eduhub-api.onrender.com`. Add the final frontend domain to `APP_ORIGINS` on Render. Socket.IO uses authenticated HTTP polling through the same API rewrite.

Optional Cloudinary credentials enable authenticated file uploads. Allowed attachments are size-limited and served through short-lived signed downloads after a branch and record authorization check. Set `REGISTRATION_OPEN=true` only if the branch accepts self-registered student accounts.

Set `SMTP_URL` and `MAIL_FROM` on the API to enable account recovery and welcome emails. Use an `smtps://` connection or an SMTP server that supports STARTTLS. Put the user-facing site first in `APP_ORIGINS` so sign-in and recovery links point to it. Individually created student and faculty accounts receive a welcome message. Bulk student and faculty imports default to email off. When the operator selects welcome emails, each imported account receives a unique temporary password. Import results show delivery failures and row validation errors.

Set `OPENAI_API_KEY` and `OPENAI_MODEL` on the API to enable the learning assistant. It uses authorized lesson content, applies a per-account request limit and sends text requests with response storage disabled. Configure a model available to your OpenAI project. [OpenAI developer quickstart](https://developers.openai.com/api/docs/quickstart)

For local containers, set a JWT secret and run `docker compose up --build`. The UI is at [localhost:8080](http://localhost:8080). Supply the bootstrap variables to the API container when running the bootstrap command. The Compose configuration is a local environment with MongoDB on the internal network.

Sources for deployment settings include the [Render health check guide](https://render.com/docs/health-checks), [Vercel rewrite guide](https://vercel.com/docs/routing/rewrites), and [Cloudinary access-control guide](https://cloudinary.com/documentation/control_access_to_media).

## Operating the workspace

- **Administrators** manage branches, staff, students, courses, curriculum, batches, enrollment, fees, certificates and reports.
- **Faculty** work within assigned courses and batches. They can record attendance and lecture activity, publish materials and assessments, and review submissions and internship logs.
- **Students** see their own enrollment, marks, attendance, notices, fees and certificates. They can complete lessons, submit assignments, take timed exams and save lab work.
- **Accountants** manage branch fees, payments, receipts and collection exports.
- **Counsellors** manage student admission and enrollment and maintain career opportunities.

The attendance register shows day, week, or month views in campus time. Authorized staff can import Excel or Google Sheets CSV files with `code`, `day`, `status`, and an optional `note`. Preview shows duplicate records, blank statuses, and conflicts. Imports add valid new marks. Use the register to correct a saved mark and see its audit history. Class status records distinguish holidays and cancellations while keeping existing attendance intact.

Use the [API reference](docs/API.md) for route details and the [implementation checklist](IMPLEMENTATION.md) for tested coverage and remaining work. Files under `backend/scripts` handle demo seeding and administrator provisioning.

The official logo and favicon are from the [Prakshal IT Academy Gandhinagar site](https://prakshalgandhinagar.com/). Set `VITE_BRAND_LOGO` in the frontend build environment to supply another approved logo. See the [artwork notes](docs/ARTWORK.md) for the dashboard image and generation prompt.

