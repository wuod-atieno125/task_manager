# Jipange360

Jipange360 is a full-stack productivity application for creating and organizing personal tasks. It provides secure account management, due-date reminders, a calendar view, and a dashboard for monitoring pending and completed work.

## Features

- Create an account and sign in with a session-based authentication flow
- Create, edit, complete, search, filter, and delete personal tasks
- Assign Low, Medium, or High priorities
- Set due dates and distinguish overdue, due-today, and upcoming tasks
- View scheduled tasks in a monthly calendar
- View task statistics and progress in a dashboard
- View reminders grouped by overdue, due-today, and upcoming status
- Complete the three-step registration flow: account details, email verification, and reminder preferences
- Review completed tasks, restore deleted tasks within 15 days, and permanently delete individual items or empty the bin
- Update profile details, profile picture, password, and account settings
- Permanently delete an account and its associated tasks and sessions
- Switch between light and dark themes
- Use responsive layouts for desktop and mobile

## Objectives

- Help users organize tasks and deadlines in one place
- Provide a clear view of workload and completion progress
- Keep task data private by associating every task with an authenticated user
- Provide fast, responsive task management through a React interface
- Keep the frontend and backend independently deployable

## Technology

### Frontend

- React 19
- Vite 8
- React Router 7
- React Icons
- CSS
- Fetch API
- Local Storage for theme preference and limited focus history

### Backend

- Node.js
- Express 5
- PostgreSQL
- `pg` connection pool
- `express-session` and `connect-pg-simple`
- bcrypt password hashing
- CORS and Helmet middleware
- express-validator
- dotenv

### Deployment

- Vercel configuration is included for the frontend
- The backend can run on any Node.js host that provides PostgreSQL

## Project Structure

```text
TaskManager/
├── client/
│   ├── public/
│   └── src/
│       ├── components/
│       ├── context/
│       ├── hooks/
│       ├── pages/
│       └── services/
└── server/
    ├── src/
    │   ├── config/
    │   ├── controllers/
    │   ├── database/
    │   ├── middleware/
    │   ├── repositories/
    │   ├── routes/
    │   ├── services/
    │   ├── utils/
    │   └── validators/
    ├── app.js
    └── server.js
```

## Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL

## PostgreSQL Setup

Create a PostgreSQL database and configure its connection in `server/.env`. The migration runner creates the initial `users` and `tasks` tables and applies the remaining schema changes in order. Run `cd server && npm run db:migrate` to initialize a new database or update an existing one. The session table can be created automatically by `connect-pg-simple`.

## Environment Configuration

Create `server/.env`:

```env
PORT=5000
NODE_ENV=development

DB_HOST=localhost
DB_PORT=5432
DB_NAME=jipange360
DB_USER=your_database_user
DB_PASSWORD=your_database_password

SESSION_SECRET=a-long-random-secret
SESSION_ABSOLUTE_TIMEOUT_MS=86400000
LOGIN_RATE_LIMIT=5
LOGIN_ACCOUNT_RATE_LIMIT=10
LOGIN_IP_RATE_LIMIT=30
LOGIN_RATE_WINDOW_MS=900000
CLIENT_ORIGIN=http://localhost:5173
SMTP_HOST=smtp.your-email-provider.example
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-smtp-username
SMTP_PASSWORD=your-smtp-password
SMTP_FROM=Jipange360 <verify@your-domain.example>
```

Registration verification, configured email reminders, password recovery, daily digests, and weekly reviews all use the same SMTP settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`. Use port `465` with `SMTP_SECURE=true` for implicit TLS, or port `587` with `SMTP_SECURE=false` for STARTTLS; the application requires TLS for non-secure SMTP connections. Use a sender address authorized by your provider, such as `Jipange360 <verify@your-domain.example>`. Verification codes are six digits, expire after 10 minutes, and are limited to five attempts. Password recovery codes expire after five minutes and are limited to five attempts. `CLIENT_ORIGIN` is used for production CORS. Existing deployments may continue using `EMAIL_FROM`; `SMTP_FROM` takes precedence.

Login throttling applies per IP/email pair, per normalized account, and per IP. The defaults are 5, 10, and 30 attempts respectively in a 15-minute window; configure them with `LOGIN_RATE_LIMIT`, `LOGIN_ACCOUNT_RATE_LIMIT`, `LOGIN_IP_RATE_LIMIT`, and `LOGIN_RATE_WINDOW_MS`. Sessions retain a 10-minute idle timeout and also expire after 24 hours by default; `SESSION_ABSOLUTE_TIMEOUT_MS` controls the absolute maximum.

Run `cd server && npm run db:migrate` to apply pending database migrations in order. `20261210_email_verification_codes.sql` creates the verification-token table if it is missing, then adds verification-code safeguards; `20261210_password_recovery_codes.sql` creates the hashed, expiring password-recovery code store; `20261212_security_audit_remediations.sql` adds pending-email verification and reminder-delivery state fields.

Optionally create `client/.env.local`:

```env
VITE_API_BASE_URL=http://localhost:5000
```

If `VITE_API_BASE_URL` is omitted, the frontend uses `http://localhost:5000`.

Never commit real database passwords or session secrets.

## Installation and Running

Install dependencies in each package:

```bash
cd server
npm install

cd ../client
npm install
```

Run the backend:

```bash
cd server
npm run dev
```

The API runs at `http://localhost:5000` by default.

Run the frontend in a separate terminal:

```bash
cd client
npm run dev
```

Open `http://localhost:5173`.

## Available Scripts

### Frontend

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Create a production build |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |

### Backend

| Command | Purpose |
| --- | --- |
| `npm start` | Start the API with Node.js |
| `npm run dev` | Start the API with nodemon |
| `npm run lint` | Run ESLint |

## API Overview

All task and dashboard routes require an authenticated session.

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Check API availability |
| `POST` | `/api/auth/register` | Register a user |
| `POST` | `/api/auth/login` | Start a session |
| `GET` | `/api/auth/me` | Get the authenticated user |
| `POST` | `/api/auth/logout` | Destroy the session |
| `PUT` | `/api/auth/profile` | Update profile details |
| `PUT` | `/api/auth/password` | Change password |
| `DELETE` | `/api/auth/account` | Delete the account and its data |
| `GET` | `/api/tasks` | List tasks; supports `search`, `status`, and `priority` |
| `POST` | `/api/tasks` | Create a task |
| `GET` | `/api/tasks/:id` | Get one task |
| `PUT` | `/api/tasks/:id` | Update one task |
| `DELETE` | `/api/tasks/:id` | Delete one task |
| `PATCH` | `/api/tasks/:id/complete` | Mark a task completed |
| `GET` | `/api/dashboard` | Get dashboard statistics and upcoming tasks |

## Main Pages

| Route | Description |
| --- | --- |
| `/` | Public landing page |
| `/login` | Sign-in page |
| `/register` | Account registration page |
| `/dashboard` | Protected dashboard and progress summary |
| `/tasks` | Protected task list, creation, editing, filtering, and deletion |
| `/calendar` | Protected monthly calendar |
| `/reminders` | Protected overdue, due-today, and upcoming reminders |
| `/account` | Protected profile and account management |
| `/about` | Protected application information |

## Task Rules

- Task titles are required and limited to 150 characters
- Creation requires a valid due date in `YYYY-MM-DD` format
- Due dates cannot be earlier than today
- Priorities are `low`, `medium`, or `high`
- Status values are `pending` or `completed`
- Completed tasks cannot be edited
- Search is case-insensitive and applies to task titles
- Server-side due-date and reminder calculations use the timezone saved on each user's account

## Authentication and Security

- Passwords are hashed with bcrypt using 12 salt rounds
- Registration requires an 8-72 byte password with letters, numbers, and symbols, verifies the email address, and saves the selected timezone (browser timezone by default, with Africa/Nairobi as fallback)
- Authentication uses server-side sessions stored in PostgreSQL
- Session cookies are HTTP-only, production cookies are Secure, and sessions use SameSite=Lax with a 10-minute idle timeout and 24-hour absolute lifetime by default
- CORS is restricted to the configured frontend origin
- Helmet adds standard HTTP security headers
- Task queries enforce ownership using `req.session.userId`
- Profile and account operations include trusted-origin middleware
- Email changes remain pending until the new address is verified; the previous address is notified
- Profile pictures are decoded, size-limited, and normalized to JPEG before storage

## Production Notes

- Set `NODE_ENV=production`
- Set `CLIENT_ORIGIN` to the deployed frontend URL
- Set `VITE_API_BASE_URL` to the deployed API URL
- Use HTTPS for both frontend and backend
- Set a strong, persistent `SESSION_SECRET`
- The PostgreSQL pool is configured for SSL; adapt `src/config/database.js` only if the deployment provider does not use SSL

## Health Check

With the server running:

```bash
curl http://localhost:5000/api/health
```

## License

ISC
