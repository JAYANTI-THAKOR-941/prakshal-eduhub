# Implementation and verification checklist

## LMS 2.0 upgrade priorities

1. Keep Atlas data untouched during development. Exercise changes against the isolated replica set and preserve existing IDs, course and batch relationships, and attendance marks.
2. Make account imports previewable and email opt-in. Validate rows, detect duplicates, and retain a branch-scoped audit trail.
3. Improve the attendance register, date filters, partial marking, non-teaching days and spreadsheet import. Reuse the same permission checks and correction audit for manual and imported marks.
4. Extend batch planning and lecture progress with capacity and schedule checks, bulk enrollment, and syllabus tracking.
5. Verify existing learning, fee, assessment and administration workflows. Document the deployed configuration and remaining work by area.

## Roadmap

1. Establish MongoDB schemas, indexes, branch boundaries and session lifecycle.
2. Build the role-based navigation, dashboards and shared components.
3. Connect core academic operations and student learning workflows.
4. Add examinations, reports, attendance, fees and certificates.
5. Add labs, competitions, internships, career tools and advanced learning features.
6. Verify role permissions, data consistency, builds and browser workflows.
7. Document local setup and hosted deployment.

## Implemented

| Area | Coverage |
| --- | --- |
| Swiss minimalism | Responsive role-specific dashboards, collapsible navigation and mobile shortcuts, grouped notifications, course photography, academic directories, details drawers, calendars, lecture timeline, assessment focus view and certificate gallery |
| Sessions and authorization | Six roles, branch selection for super administrators, cookie-based JWT and rotating refresh tokens, session revocation, activity audits, optional registration and email password recovery |
| Administration | Student and faculty import previews with duplicate detection and email opt-in, account directories, enrollment, transfers, bulk enrollment, and batch seat limits |
| Academic operations | Curriculum subjects, assessments and revision history, Markdown materials, classroom timetable, lecture logs, chapter hours, faculty attendance, day/week/month attendance register, audited corrections, holidays and cancellations, spreadsheet imports, XLSX/PDF reports |
| Learning | Knowledge Hub, video and material links, bookmarks, completion, student calendar, discussions, achievements and enrolled-course leaderboards |
| Assessments | Five-stage assignment board, submissions and instructor feedback, seven exam question types, randomized timed attempts, objective and manual grading, published results, score distribution and student marksheet PDFs |
| Fees and credentials | Installments, discounts, manual payments, receipts, collections exports, certificate issuance, QR verification and revocation |
| Labs | Monaco editor and isolated browser preview, HTML checks, challenge history, IPv4 calculator, topology and DHCP simulation, hardware and defensive security practice |
| Competitions and internships | Rounds and leaderboards, enrollment and awards, daily task allocation, logs, approved hours, projects and mentor review |
| Career and communication | Resume PDFs, interview practice, opportunities, placement records, eligibility, announcements, in-app reminders and notification read state |
| Optional integrations | Authenticated Cloudinary attachments, SMTP recovery email, course-grounded OpenAI learning assistant |
| Delivery | Seed scripts, local Compose, Render Blueprint, Vercel API rewrite and SPA routing, environment templates and API documentation |

## Verification

- Automated API tests cover all six role dashboards, branch isolation, XLSX import and export, attendance and audit history, progress, submissions, timed exams and answer visibility, concurrent payment recording, receipt and certificate PDFs, certificates and revocation, practice, internships, competitions, notifications, timetable, placement eligibility, achievements and session lifecycle.
- The Playwright suite exercises student creation, account import preview, assignment navigation, global search, role switching, the Knowledge Hub, programming preview, networking simulation, achievements, calendar, and attendance. It checks all six dashboards at 1440px, 900px, and 390px plus the main administrative and academic routes at 390px.
- Run `npm run build`, `npm test`, `npm run test:browser` and `npm audit` to repeat these checks.

## Pending and deployment-dependent

- Live Atlas, Vercel and Render deployment. Production traffic, TLS, proxy configuration, backup restore and multi-instance behavior require environment verification.
- Cloudinary, SMTP and OpenAI live calls need provider credentials and acceptance tests.
- Scheduled email notifications, payment reminders and automated competition certificate issuance.
- Razorpay, time-limited QR attendance and optional two-factor authentication.
- Direct Google Drive and Google Sheets connections, GitHub repository synchronization, and external calendar synchronization. File-based spreadsheet import and project links are available.
- Team assignment workflows, rubrics, projected course completion and curriculum coverage by subject, admissions conversion stages, and topic-level exam analytics.
- Per-user faculty permission overrides, a visual rich-text editor, and scheduled weekly internship reports.
- The programming lab runs client-side HTML, CSS and JavaScript in an isolated frame. Arbitrary server-language execution, isolated server grading, and a larger bank of hardware, networking and defensive security simulations remain future work.

