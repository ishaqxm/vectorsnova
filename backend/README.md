# Vectors Nova Backend

A production-oriented Node.js/Express backend for the Vectors Nova static website.

## Included
- Express REST API
- SQLite persistence for project enquiries
- Server-side validation with Zod
- Rate limiting for API, login and enquiry submission
- Helmet security headers
- CORS configuration
- Compression
- Honeypot spam field
- Admin authentication with bcrypt + JWT
- Private admin console at `/admin/`
- Enquiry status workflow: new, in_progress, replied, closed, spam
- Dashboard statistics
- Optional SMTP email notifications via Nodemailer
- Health endpoint at `/api/health`
- Existing website served by the same Node process

## Requirements
- Node.js 20+
- npm

## Local setup

From `backend/`:

```bash
npm install
copy .env.example .env
```

Edit `.env` and set:
- `JWT_SECRET` to a long random secret (32+ characters)
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD` (12+ characters)
- `CONTACT_TO_EMAIL`
- SMTP variables if you want email notifications

Create/update the admin password hash:

```bash
npm run seed-admin
```

Start the website + API:

```bash
npm start
```

Open `http://localhost:4000` for the website and `http://localhost:4000/admin/` for the admin console.

## API

### Public
- `GET /api/health`
- `POST /api/enquiries`

Example JSON:

```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "company": "Example Studio",
  "service": "Logo & Brand Identity",
  "deadline": "15 October 2026",
  "budget": "₹15,000–₹30,000",
  "message": "We need a compact identity system for a new product."
}
```

### Admin (Bearer JWT)
- `POST /api/admin/login`
- `GET /api/admin/me`
- `GET /api/admin/stats`
- `GET /api/admin/enquiries`
- `PATCH /api/admin/enquiries/:id`

## Production checklist
1. Use HTTPS.
2. Set a strong unique `JWT_SECRET` and admin password.
3. Set `CORS_ORIGIN` to the real website origin(s), not `*`.
4. Configure SMTP with credentials stored only in environment variables/secrets.
5. Put the Node process behind a reverse proxy/load balancer where appropriate.
6. Back up `backend/data/vectors-nova.sqlite` if SQLite is used in production.
7. Restrict `/admin/` access further at the infrastructure layer if needed.
8. Replace `YOUR-DOMAIN.example` in `sitemap.xml` and `robots.txt` with the real production domain.
9. Add a proper privacy/retention policy if collecting enquiries, IP hashes or user-agent metadata.
10. For high traffic or multi-instance deployments, migrate the data layer from SQLite to PostgreSQL and use a shared rate-limit store.

## Security note
Never commit `.env`, production credentials, JWT secrets, SMTP passwords or the SQLite database to a public repository.
