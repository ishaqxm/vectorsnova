# Vectors Nova — Professional Backend

This package turns the final Vectors Nova static site into a deployable Node.js application.

## Included

- Express 5 HTTP server
- SQLite database with WAL mode via `better-sqlite3`
- Secure project-enquiry API at `POST /api/contact`
- Server-side validation with Zod
- Rate limiting for general traffic and stricter contact-form limits
- Security headers with Helmet and a restrictive CSP
- Same-origin protection for contact submissions
- Honeypot bot trap
- Hashed IP storage rather than raw visitor IP storage
- Optional SMTP notification using Nodemailer
- Password-protected admin dashboard at `/admin`
- Inquiry status workflow: new → in progress → completed → archived
- CSV export
- Audit log
- Health endpoint at `/api/health`
- Dockerfile and docker-compose configuration
- `.env.example` and deployment notes

## Requirements

- Node.js 20+
- npm 10+

## Local setup

```bash
cp .env.example .env
npm install
npm run db:init
npm start
```

Open `http://localhost:3000`.

The admin dashboard is at `http://localhost:3000/admin` and uses HTTP Basic Authentication. Set a strong `ADMIN_PASSWORD` of at least 16 characters.

## SMTP notifications

SMTP is optional. Without SMTP, enquiries are still safely stored in SQLite and visible in the admin dashboard.

Set these values in `.env` when you have an email provider:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_USER`
- `SMTP_PASS`
- `MAIL_FROM`
- `MAIL_TO`

Do not put SMTP credentials in HTML, JavaScript, or Git.

## Production deployment

1. Use a real domain and HTTPS reverse proxy.
2. Set `SITE_URL` to the exact HTTPS origin.
3. Set `NODE_ENV=production`.
4. Set `TRUST_PROXY=1` only when the app is actually behind a trusted reverse proxy/load balancer.
5. Replace the default admin username/password.
6. Keep `.env` outside version control.
7. Persist the `data/` directory; it contains the SQLite database.
8. Configure SMTP if email alerts are desired.
9. Put the application behind HTTPS (Nginx, Caddy, a managed platform, etc.).
10. Test `/api/health`, the contact form, `/admin`, and CSV export after deployment.

## API

### POST `/api/contact`

JSON fields:

- `name` required
- `email` required
- `company` optional
- `service` optional
- `deadline` optional
- `budget` optional
- `message` required
- `_website` hidden honeypot

Successful response is HTTP 201 with an enquiry ID.

### GET `/api/health`

Returns a lightweight health response.

### GET `/api/admin/inquiries`

Basic-auth protected. Supports `limit`, `offset`, and `status`.

### PATCH `/api/admin/inquiries/:id`

Basic-auth protected. Body: `{ "status": "new|in_progress|completed|archived" }`.

### GET `/api/admin/export.csv`

Basic-auth protected CSV export of stored enquiries.

## Important privacy/legal note

The existing website legal pages describe the current static site and should be updated to accurately describe the operational backend, database retention, email processing, hosting provider, and any analytics or third-party services actually used. This backend does not itself provide legal compliance certification.
