# EduHub REST API

The base path is `/api`. Responses are JSON except for file downloads and successful empty responses. Mutations require the header `X-EduHub-Request: 1`. The server also validates the browser Origin. Access and refresh cookies are HTTP-only. Both use Secure in production. Resource endpoints derive the branch and role from the authenticated session. Super administrators may set `X-EduHub-Branch` to an active branch ID.

## Sessions and public endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | MongoDB connectivity check |
| GET | /auth/config | Feature availability |
| POST | /auth/login | Establish a session using email and password |
| POST | /auth/refresh | Rotate the refresh token |
| POST | /auth/logout | Revoke the current session |
| GET | /auth/me | Current public account details |
| GET, DELETE | /auth/sessions, /auth/sessions/:id | List and revoke the caller's sessions |
| POST | /auth/register | Student registration when enabled |
| POST | /auth/forgot, /auth/reset | Request account recovery and redeem a one-time token |
| POST | /auth/demo | Local seeded role access when the demo is enabled |
| GET | /public/verify/:code | Public certificate verification and revocation state |

## Directories and records

`GET /accounts/{students,faculty,staff}` lists accounts. `GET /accounts/:kind/:id` retrieves a profile. Authorized options are `POST /accounts/:kind` and `PATCH /accounts/:kind/:id`. Use `active=false` on an account update to deactivate accounts. Public response fields exclude passwords and recovery secrets.

`GET /records/:resource` lists records, and `GET /records/:resource/:id` retrieves a scoped record. Authorized roles can create with `POST /records/:resource` and update with `PATCH /records/:resource/:id`. Supported resources are `courses`, `curriculum`, `batches`, `enrollments`, `lectures`, `timetable`, `assignments`, `questions`, `exams`, `internships`, `fees`, `certificates`, `announcements`, `competitions`, `opportunities`, `placements`, and `audit-logs`. Certificates use a dedicated issue/revoke endpoint. Audit history is read-only.

List responses include `items`, `page`, `limit` and `total`. Supported parameters include `page`, `limit` (up to 100), `search`, and relevant `course`, `batch`, `student` or `faculty` IDs. Student directories accept an `enrollment` status alongside course and batch filters. Date-based record lists accept an inclusive `from` and exclusive `to` date in Asia/Kolkata and support chronological `sort` values of `asc` and `desc`. `GET /search?q=...` searches available pages' data. `GET /branches` and `POST /branches` are super administrator operations.

## Workflows

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /dashboard | Role dashboard with optional `days`, `course`, `batch` filters |
| GET | /batch-progress/:id | Logged lecture time and chapter totals |
| GET | /attendance | Scoped attendance results and status totals |
| GET, PUT | /attendance/roster/:batch | Batch roster and audited status corrections |
| GET | /attendance/register/:batch | Paged register, explicit non-teaching dates and existing marks |
| PUT | /attendance/register/:batch/day | Save `holiday`, `cancelled` or `class` calendar status |
| GET | /attendance/history/:batch?day=YYYY-MM-DD | Mark and calendar audit history for the date |
| POST | /attendance/import/:batch | Preview or add CSV/XLSX attendance marks |
| GET, PUT | /faculty-attendance/:id | Faculty attendance register |
| POST | /records/batches/:id/enroll | Bulk enrollment for up to 100 active students |
| GET | /records/curriculum/:id/history | Previous versions of a curriculum item for authorized teaching staff |
| GET, PUT | /progress, /progress/:id | Read and update the student's bookmarks and completion |
| PUT | /assignments/:id/work | Mark the caller's assignment as started |
| GET, POST | /assignments/:id/submissions | Scoped submissions and student delivery |
| PATCH | /assignments/:id/submissions/:submission | Set `review: true` to start review or submit marks and feedback |
| GET, PUT | /exams/:id/attempt | Own attempt, answer autosave and submission |
| POST | /exams/:id/start | Start a timed attempt with randomized question snapshots |
| GET, PATCH | /exams/:id/results, /exams/:id/results/:attempt | Authorized review and manual grading |
| POST | /exams/:id/publish-results | Publish scores after the exam closes and all attempts are graded |
| GET | /exams/:id/marksheet | Download the caller's published marksheet PDF |
| GET, POST | /fees/:id/payments | Scoped payment history and manual payment recording |
| GET | /payments/:id/receipt | PDF receipt |
| POST | /certificates, /certificates/:id/revoke | Issue or revoke a certificate |
| GET | /certificates/:id/pdf | Authorized certificate download |
| GET, POST | /internships/:id/logs | Internship records, approved hours and new daily logs |
| PATCH | /internships/:id/logs/:log | Mentor approval and feedback |
| GET, POST | /internships/:id/tasks | List and allocate internship tasks |
| GET, PUT, PATCH | /internships/:id/projects, /internships/:id/projects/:project | Submit and evaluate the final project |
| GET | /competitions/:id/entries | Leaderboard and entries |
| POST | /competitions/:id/enroll, /competitions/:id/state | Enrollment and controlled round transitions |
| PATCH | /competitions/:id/entries/:entry | Scoring, qualification and awards |
| GET, POST | /discussions/:batch | Batch-specific posts and replies |
| GET, PUT | /notifications, /notifications/:id | Visible notices, approaching deadlines and per-user read state |
| GET, PUT | /portfolio | Own career profile |
| GET | /portfolio/resume | Download own resume |
| GET | /placements/eligibility | Personal attendance and course completion eligibility |
| GET | /achievements, /achievements/leaderboard/:id | Personal badges, XP and course leaderboard |
| GET, POST | /labs/challenges, /labs/history, /labs/attempt | Lab questions, history and practice submissions |
| GET, POST | /assistant/config, /assistant | Optional course tutoring and faculty content drafting |
| GET, POST | /files/config, /files | Attachment availability and upload |
| GET | /files/:id | Authorized attachment download redirect |
| GET | /reports/students, /reports/attendance, /reports/collections | CSV, XLSX or PDF exports by report |
| POST | /reports/students/import, /reports/faculty/import | Preview or import accounts with row-level validation and optional welcome email |

Date-of-class values use `YYYY-MM-DD` in the Asia/Kolkata calendar. Timed assessments and deadlines are stored as UTC instants. Student-facing exam responses include question content only during an attempt and correct answers only after result publication. Error responses contain an `error` summary and optional `issues` for invalid fields.

Attendance reads and exports accept a single `day`, a `month` in `YYYY-MM`, or an inclusive `from` and `to` date range. Filters can narrow marks by batch, course, or student within the caller's scope. A register spans at most 31 days. Attendance imports use the multipart fields `file` and `preview`, with headers `code,day,status` and an optional `note`. Conflicting existing marks are flagged for manual review.

Account imports accept up to 100 rows per file. Send multipart `file` and `preview=true` to validate rows. On the import request, send the file again with `password` for administrator-managed onboarding or `sendWelcome=true` to opt into email and generate unique temporary passwords. The server revalidates each row before creating accounts and stores the import summary in the audit history.

