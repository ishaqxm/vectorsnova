# Vectors Nova Website

Professional responsive static website for Vectors Nova.

## Structure
- Home
- About
- Services
- Portfolio with category filters
- Individual case-study pages
- Process
- Engagement & pricing
- FAQ
- Insights
- Client feedback policy page
- Contact / Start a Project
- Founder
- Privacy, Terms, Cookies and Accessibility
- 404 page
- sitemap.xml and robots.txt

## Local use
Open `index.html` in a browser. No build step is required.

## Domain setup
Before publishing, replace `YOUR-DOMAIN.example` in `sitemap.xml` and `robots.txt` with the real production domain.

## Contact form
The static enquiry form uses `mailto:` and opens the visitor's email client. For production hosting, connect it to a proper form endpoint or backend service when available.

## Important content note
Portfolio case studies deliberately avoid invented client results, testimonials or performance metrics. Replace placeholders with verified project information as it becomes available.
<<<<<<< HEAD

## Backend
The professional backend is included in `backend/` and can serve the entire site.

1. Install Node.js 20+.
2. Open a terminal in `backend/` and run `npm install`.
3. Copy `.env.example` to `.env` and configure the admin credentials, JWT secret and optional SMTP settings.
4. Run `npm run seed-admin`.
5. Run `npm start`.
6. Open `http://localhost:4000` for the website and `http://localhost:4000/admin/` for enquiry management.

The Contact page is connected to `POST /api/enquiries`, with validation, rate limiting, a honeypot field, SQLite storage and optional SMTP notification.
=======
>>>>>>> 8ab4cbc (project updated)
