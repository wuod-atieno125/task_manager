# Release notes

## Unreleased

These notes summarize the current uncommitted changes.

### Product and interface

- Refreshed the landing page and its copy while retaining the existing page structure.
- Applied a consistent dark palette based on the supplied template, removed the light/dark toggle and its persisted theme state, and added the supplied background and low-opacity logo watermark across app pages.
- Updated the dashboard welcome area with the account profile image, redesigned weekly-focus progress, and clearer task summaries.
- Added shared workspace navigation for dashboard, tasks, calendar, reminders, habits, and account settings. Removed redundant Home links and moved the reminder entry from page headers into navigation.
- Added the Habit Tracker at `/habits`. It supports adding and removing habits, weekly check-ins, progress summaries, and per-account browser storage.
- Updated the logo and app title across landing, authentication, and footer areas; refined copy and empty states on the About, account, calendar, reminders, and tasks pages.
- Added page-specific document titles, app metadata and favicon, a not-found page, and a render error boundary.

### Authentication and security

- Enforced a shared password policy on registration and password changes: 6–72 characters, including letters, digits, and special characters.
- Regenerate session IDs after login and registration; configure rolling sessions and secure cookie attributes; expire sessions after 10 minutes of inactivity with a one-minute warning, session extension, and sign-out actions.
- Added persistent login throttling, defaulting to five failed attempts per 15 minutes per IP and normalized email. `LOGIN_RATE_LIMIT` and `LOGIN_RATE_WINDOW_MS` can override these defaults.
- Added trusted-origin checks for authentication and task mutations, configurable proxy-hop handling through `TRUST_PROXY_HOPS`, and verified PostgreSQL TLS certificates with optional `DB_SSL_CA`.
- Prevent caching of API responses, return JSON for unknown API routes, and handle duplicate-email registration conflicts without a server error.
- Switched account deletion to `POST /api/auth/account/delete` rather than sending a request body with `DELETE`.

### Task handling and database operations

- Validate task IDs and prevent updates to completed tasks with conditional database operations. Record task update and completion timestamps.
- Added database connection, migration-status, and migration commands: `npm run db:check`, `npm run db:status`, and `npm run db:migrate` from `server/`.
- Added a migration for task timestamps, the user timezone, a task lookup index, and persistent login-attempt storage.
- Require `VITE_API_BASE_URL` for production builds.

### Cleanup

- Removed the unused `express-validator` dependency, coming-soon navigation placeholders, outdated favicon and branding assets, and obsolete local/archive files.
- Removed personal social and phone links from the footer.

### Rollout and validation

- Apply `server/migrations/20261203_security_updates.sql` before deploying the task timestamp changes.
- Configure `VITE_API_BASE_URL`, `CLIENT_ORIGIN`, `TRUST_PROXY_HOPS`, and the database TLS CA as appropriate for the deployment. Use a shared registrable domain for the frontend and API when relying on `SameSite=Lax` session cookies.
- Client lint and build passed in the prior verification; the build still reports a warning for the removed `/galaxy-web-light.svg` asset.
- See [SECURITY-REVIEW.md](./SECURITY-REVIEW.md) for the recorded security changes and deployment considerations.
