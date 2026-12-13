# Jipange360 — Security Audit and Remediation Plan

**Assessment date:** 12 December 2026  
**Assessment type:** Static source-code review  
**Source reviewed:** `project(1).zip` uploaded in this conversation  
**Scope:** Authentication, account profile changes, session configuration, API request controls, email action links, reminder delivery worker, image upload validation, health endpoint, and CI workflow.

> **Important limitation:** This is a static review of the supplied source archive. The application was not started; no production or staging environment, live database, real user accounts, mail provider, browser session, or penetration-test tooling was used. Findings describe code-visible weaknesses and must be validated in a deployed environment. Absence of a finding is not proof of security.

## 1. Executive summary

The project contains several sound baseline controls: bcrypt password hashing, PostgreSQL-backed sessions, HttpOnly cookies, production Secure cookies, parameterized SQL in the reviewed paths, trusted-origin checks on many state-changing authentication routes, hashed email-verification tokens, and transactional email-verification processing.

The review identified **five remediation findings** that warrant engineering attention:

| ID | Severity | Finding | Confidence |
|---|---|---|---|
| SEC-01 | Medium | Changing the account email does not reset the verified state or trigger verification of the new address. | Confirmed in source |
| SEC-02 | Medium | Email action tokens are checked and consumed in separate, non-atomic database operations. | Confirmed in source |
| SEC-03 | Medium | Reminder jobs and delivery records are marked `sent` before provider delivery is fully confirmed. | Confirmed in source |
| SEC-04 | Medium | Login throttling is keyed by IP address **and** email, without a separate account-wide threshold. | Confirmed in source |
| SEC-05 | Low–Medium | Rolling inactivity expiry is configured, but no absolute maximum session lifetime is visible in the session configuration. | Confirmed configuration gap; runtime impact requires validation |

Two additional hardening observations are included:
- **OBS-01 (Low):** Profile-picture validation checks the data-URL format, size, and file signature, but does not visibly decode and re-encode the image using an image-processing library.
- **OBS-02 (Low):** CI runs migrations, server tests, client lint, and client build, but no secret-scanning step is visible in the supplied workflow.

The earlier broad assessment also mentioned health-endpoint disclosure and account enumeration. On this archive, the health endpoint exposes only a basic API/worker status, and the reviewed source did not establish enough evidence to treat either item as a confirmed vulnerability. They are therefore not counted as findings in this report.

**No High-severity vulnerability was confirmed by this static review.** This is not a certification that the project has no high-severity vulnerabilities; authorization, deployment, database permissions, dependencies, and live behaviour still require testing.

## 2. Severity definitions

- **High:** A plausible attack could directly compromise accounts, expose or alter significant user data, or materially compromise the service with limited prerequisites.
- **Medium:** A meaningful security weakness could enable abuse, unauthorized action under particular conditions, or compromise of an important security property.
- **Low:** A limited-impact weakness or missing defence-in-depth control. It should be corrected, but it is not presently assessed as a direct account-compromise path.
- **Observation:** A hardening recommendation where the available source does not establish an exploitable vulnerability.

Severity is a prioritization judgement based on the supplied source, not a formal CVSS score.

## 3. Findings and remediation details

### SEC-01 — Account email can be changed without re-verifying the new address

**Severity:** Medium  
**Status:** Confirmed in source  
**Affected files:**
- `server/src/services/authServices.js`, lines 295–338 (especially 309–333)
- `server/src/repositories/userRepository.js`, lines 57–69

**Evidence:** The service requires the current password when the email changes (lines 309–312), which is a useful safeguard. It then calls `updateUserProfile()`. The repository updates `email` but does not set `email_verified = false`, create a verification token, or otherwise start a verification flow. It returns the existing `email_verified` value.

**Security impact:** An account can retain a verified state after its email address has been replaced. The application may then treat an address as verified even though ownership of the new address has not been demonstrated. This weakens the integrity of the account's verified contact identity and could affect future recovery or security notifications if those features rely on `email_verified`.

**Recommended code changes:**
1. Detect an actual normalized email change in the service layer.
2. In one database transaction, update the pending/new email state and set `email_verified = false` (or use a separate `pending_email` field while retaining the old verified address).
3. Create a fresh, cryptographically random verification token; store only its hash and an expiry.
4. Send the verification message to the new address.
5. Do not treat the new address as verified until the token is successfully consumed.
6. Notify the old address that an email-change request was initiated.
7. Consider requiring a fresh login or current-password confirmation (already present in the reviewed path) and invalidate other sessions if the risk policy requires it.

**Suggested implementation approach:** Prefer a `pending_email` column so the currently verified email remains authoritative until the new address is verified. If the product deliberately replaces the email immediately, make the change and `email_verified=false` update atomic, then issue the verification token.

**Acceptance tests:**
- Changing the email requires the current password.
- Successful email change cannot leave the new address marked verified.
- The verification token is random, stored only as a hash, expires, and is single-use.
- A failed verification leaves the new address unverified.
- A verified new address becomes verified only after successful token consumption.
- The previous address receives a security notification.
- Two concurrent attempts to verify the same token cannot both succeed.
- Existing users with unchanged email addresses retain their current verification state.

### SEC-02 — Email action token validation and consumption are not atomic

**Severity:** Medium  
**Status:** Confirmed in source  
**Affected file:** `server/app.js`, lines 76–113 (especially 76–83 and 91–110)

**Evidence:** `getActionToken()` performs a `SELECT` for an unused, unexpired token. The POST handler then separately updates `used_at` by token ID and performs the task/reminder mutation. The update does not include `AND used_at IS NULL AND expires_at > now()` and does not check that exactly one row was updated. The token lookup, token consumption, and business action are not in a single transaction.

**Security impact:** Two concurrent POST requests can both pass the initial token lookup before either marks the token used. This creates a replay/race condition. In addition, if the task action fails after the token is marked used, the user may lose the action link without the requested operation completing.

**Recommended code changes:**
1. Start a database transaction.
2. Atomically claim the token using a conditional `UPDATE ... WHERE used_at IS NULL AND expires_at > now() RETURNING ...`.
3. Continue only if exactly one row is returned.
4. Verify the reminder/task relationship and user ownership inside the same transaction.
5. Apply the requested action in the same transaction.
6. Commit only after both token consumption and the action succeed; otherwise roll back.
7. Keep GET strictly read-only. The current GET handler displays a confirmation form, which is preferable to mutating state on link preview.

**Suggested SQL pattern:**

```sql
UPDATE email_action_tokens
SET used_at = now()
WHERE token_hash = $1
  AND used_at IS NULL
  AND expires_at > now()
RETURNING id, user_id, reminder_id, action;
```

Use the returned row as the authority for the action. Do not perform a separate prior `SELECT` and then trust its result.

**Acceptance tests:**
- A valid token succeeds once.
- Replaying a consumed token fails.
- Two concurrent POST requests result in exactly one successful token claim and one business action.
- Expired, unknown, or malformed tokens fail without changing task/reminder data.
- If the business action fails, token consumption rolls back.
- A token for one user's reminder cannot change another user's task.
- GET requests, link previews, and email-security scanners do not consume tokens or mutate tasks.

### SEC-03 — Reminder delivery state can claim success before delivery is confirmed

**Severity:** Medium  
**Status:** Confirmed in source  
**Affected file:** `server/worker.js`
- `sendDueReminders()`, lines 27–60
- reminder worker, approximately lines 187–268

**Evidence:**
- `sendDueReminders()` changes a reminder's status to `sent` when it is selected for queueing (lines 31–45), before the delivery worker has sent the email.
- The delivery worker inserts a `notification_deliveries` row with `status='sent'` and `sent_at=now()` before the email provider request (lines 204–209).
- The provider request happens later (lines 221–247); a non-OK response changes the delivery row to failed (lines 248–255).
- The database transaction remains open while the external provider request is made.

**Security/reliability impact:** The database can temporarily or permanently represent a notification as sent when it has only been queued or when provider delivery is still pending. Failures between the database operations and the external request can lead to inconsistent state, poor auditability, duplicate delivery on retries, and misleading operational reporting. Holding a database transaction open during network I/O also increases lock duration and connection pressure.

**Recommended code changes:**
1. Separate reminder lifecycle state from delivery state. For example: `scheduled`, `processing`, `sent`, `failed`, `cancelled`.
2. When queueing, move the reminder to `processing` or record a claim/attempt, not `sent`.
3. Create/update a delivery attempt as `processing`.
4. Make the provider request outside the database transaction.
5. After provider acceptance, record `sent`, `sent_at`, and provider message ID in a short transaction.
6. On failure, record `failed`, the error category, attempt count, and `next_attempt_at`.
7. Use a stable idempotency key across retries. Use provider-side idempotency if the provider supports it; a custom email header alone is not necessarily provider-enforced idempotency.
8. Ensure worker recovery distinguishes jobs that were claimed but never delivered from jobs accepted by the provider.
9. Apply bounded exponential backoff and a terminal/dead-letter state after the retry limit.

**Acceptance tests:**
- Queueing a reminder does not mark it delivered.
- Provider success records `sent` only after a successful provider response.
- Provider failure records `failed` and schedules a bounded retry.
- Worker crash before provider call is recoverable.
- Worker crash after provider acceptance does not create uncontrolled duplicates.
- Duplicate queue jobs do not create duplicate in-app notifications or duplicate provider sends where idempotency is supported.
- A delivery record's `sent_at` is null until provider acceptance.
- The worker does not hold a database transaction open during external network I/O.

### SEC-04 — Login rate limit can be distributed across multiple IP addresses

**Severity:** Medium  
**Status:** Confirmed limitation in source  
**Affected file:** `server/src/middleware/loginRateLimiter.js`, lines 77–96

**Evidence:** The limiter key is built as `IP|normalized-email` (lines 81–85), with a default limit of five attempts per window. This constrains attempts from one IP/email pair. It does not create a separate account-wide counter keyed only by normalized email.

**Security impact:** A distributed attacker can use multiple source IP addresses to avoid the per-key threshold while targeting one account. This does not mean the limiter is ineffective; it means it is only one layer of protection.

**Recommended code changes:**
1. Retain IP-based throttling.
2. Add a separate normalized-account/email-based counter independent of IP.
3. Consider a broader IP/network threshold to limit spraying across many accounts.
4. Use progressive delays or risk-based challenges after repeated failures.
5. Keep error responses generic and avoid permanent account lockout that can be abused for denial of service.
6. Monitor repeated failures and unusual source diversity.
7. Ensure proxy trust configuration is correct so `req.ip` cannot be spoofed through untrusted forwarded headers.

**Acceptance tests:**
- Five attempts from one IP/email pair are throttled according to configuration.
- Attempts against one email from multiple IPs trigger the account-level control.
- Attempts from one IP against many emails trigger the IP-level control.
- Successful authentication clears or decays the appropriate failure counters.
- Spoofed `X-Forwarded-For` headers do not bypass limits when sent through an untrusted proxy path.
- Legitimate users are not permanently locked out by an attacker.

### SEC-05 — No absolute maximum session lifetime is visible

**Severity:** Medium  
**Status:** Configuration gap confirmed; exploitability depends on deployment and session policy  
**Affected file:** `server/src/config/session.js`, lines 10–30

**Evidence:** The session uses a 10-minute cookie `maxAge` and `rolling: true` (lines 10 and 24–30). This implements a rolling inactivity expiry. The reviewed configuration does not show an independent creation timestamp or absolute expiry that caps total session age.

**Security impact:** If a session is stolen and remains active, rolling expiry may allow it to remain usable beyond the intended maximum session lifetime. This is a defence-in-depth concern; the actual exposure also depends on session-store expiry, rotation, and other session-management behaviour.

**Recommended code changes:**
1. Preserve the 10-minute inactivity timeout if that is the intended policy.
2. Store a server-side `createdAt` or `absoluteExpiresAt` in the session.
3. Reject and destroy sessions that exceed the configured absolute lifetime, regardless of activity.
4. Regenerate session identifiers after authentication and privilege changes.
5. Invalidate relevant sessions on password changes and account-security events.
6. Require fresh authentication for sensitive actions such as changing credentials or account email.

**Acceptance tests:**
- An inactive session expires at the idle timeout.
- A continuously active session expires at the absolute maximum.
- Extending a session does not extend its absolute lifetime.
- Logout invalidates the server-side session.
- Password change invalidates other sessions according to the documented policy.
- Session IDs are regenerated after authentication and are not fixed across login.

## 4. Additional hardening observations

### OBS-01 — Profile-picture validation does not visibly decode/re-encode images

**Severity:** Low  
**Affected file:** `server/src/services/authServices.js`, lines 277–292

The service checks the data URL, restricts formats to PNG/JPEG/WebP, limits decoded bytes to 1 MB, and checks a format signature. These are useful controls. The reviewed code does not visibly decode and re-encode the image with a maintained image-processing library.

**Recommendation:** Decode the image with a maintained library, enforce pixel/dimension limits, re-encode to a known safe format, strip metadata where appropriate, and reject malformed or decompression-bomb inputs. Retain the request-body size limit and storage limits.

**Acceptance tests:** Malformed image, signature-only fake, oversized dimensions, truncated image, unsupported format, and oversized payload are rejected; valid images are normalized and stored safely.

### OBS-02 — No secret-scanning step is visible in the CI workflow

**Severity:** Low  
**Affected file:** `.github/workflows/ci.yml`

The workflow runs server dependency installation, migrations, server tests, client installation, lint, and build. No Gitleaks or equivalent secret-scanning step is visible in the supplied workflow.

**Recommendation:** Add secret scanning to pull requests and pushes, configure a baseline for known historical findings, and rotate any credential that has ever been committed. A scanner does not replace secret rotation or repository-history review.

**Acceptance tests:** A deliberately introduced test secret causes CI to fail; approved false positives are documented; no real credentials are committed.

## 5. Controls observed in the supplied source

The following controls were visible in the reviewed paths and should be retained:

| Control | Source evidence | Review note |
|---|---|---|
| Password verification uses bcrypt | `server/src/services/authServices.js` | Positive baseline; review cost and password policy periodically. |
| Email-verification tokens are random and stored hashed | `server/src/services/authServices.js`, lines 195–202 | Good token storage approach. |
| Email verification uses a transaction and row lock | `server/src/services/authServices.js`, lines 221–248 | The account-verification flow is stronger than the separate email-action flow. |
| PostgreSQL-backed session store | `server/src/config/session.js`, lines 16–20 | Avoids relying on the in-memory development store. |
| HttpOnly and production Secure cookie flags | `server/src/config/session.js`, lines 25–29 | Good baseline; validate deployment topology and HTTPS. |
| Trusted-origin middleware on authentication mutations | `server/src/routes/authRoutes.js`, lines 22–32 | Verify all state-changing routes and production origin configuration. |
| Parameterized SQL in reviewed token/task paths | `server/app.js`, lines 78–81 and 99–110 | Good SQL-injection defence in these reviewed statements. |
| Request body size limit | `server/app.js`, line 54 | `2mb`; ensure endpoint-specific limits for uploads and parsers. |
| Helmet security headers | `server/app.js`, line 47 | Good baseline; review CSP and deployment-specific policy. |

These observations are limited to the reviewed source paths. They do not prove that every route, query, or production configuration has the same protections.

## 6. Prioritized remediation plan

| Order | Work item | Finding | Suggested priority |
|---|---|---|---|
| 1 | Correct email-change verification state and flow | SEC-01 | First |
| 2 | Make email action-token claim and business action atomic | SEC-02 | First |
| 3 | Correct reminder state machine and delivery retry/idempotency | SEC-03 | First |
| 4 | Add account-wide login throttling alongside IP throttling | SEC-04 | Next |
| 5 | Add absolute session lifetime and session invalidation policy | SEC-05 | Next |
| 6 | Decode/re-encode profile images and enforce pixel limits | OBS-01 | Hardening |
| 7 | Add automated secret scanning to CI | OBS-02 | Hardening |

## 7. Security verification checklist

Use this checklist after the fixes are implemented:

### Authentication and account identity
- [ ] Changing email requires current-password confirmation.
- [ ] New email is unverified until its verification token is consumed.
- [ ] Verification token is hashed at rest, expires, and is single-use.
- [ ] Previous email receives a security notification.
- [ ] Duplicate and concurrent email-change requests are handled safely.

### Email action links
- [ ] Token consumption is an atomic conditional update.
- [ ] Token claim and requested action are in one transaction.
- [ ] Only one concurrent request can claim a token.
- [ ] GET/link-preview requests never mutate state.
- [ ] Cross-user token/task access is denied.

### Reminder delivery
- [ ] Queueing is distinct from successful delivery.
- [ ] Provider calls occur outside database transactions.
- [ ] Delivery status changes to sent only after provider acceptance.
- [ ] Retry count, backoff, and terminal failure are bounded.
- [ ] Worker restarts and duplicate jobs are tested.
- [ ] Provider idempotency is used where supported.

### Login and session management
- [ ] Login limits operate by IP and by account.
- [ ] Proxy trust is configured for the real deployment topology.
- [ ] Idle expiry works.
- [ ] Absolute expiry works even for active sessions.
- [ ] Logout and password change invalidate sessions as designed.
- [ ] Sensitive account changes require reauthentication.

### CI and upload hardening
- [ ] CI includes secret scanning.
- [ ] Test secrets fail the build.
- [ ] Image processing decodes and re-encodes uploads.
- [ ] Image dimensions and decoded pixel count are bounded.
- [ ] Malformed and oversized files are rejected.

## 8. Runtime and deployment checks still required

The source archive alone cannot answer the following. Verify them before production release:

1. **Authorization:** Test cross-user access for tasks, subtasks, habits, reminders, notifications, focus sessions, exports, and all Phase 2 routes.
2. **CSRF and origin:** Test every state-changing endpoint from an untrusted origin, including endpoints outside the authentication router.
3. **Proxy and cookies:** Confirm TLS termination, `TRUST_PROXY_HOPS`, cookie domain, SameSite behaviour, and frontend/API site relationship.
4. **Database permissions:** Confirm the production database user has least privilege and TLS is enforced.
5. **Secrets:** Confirm production secrets are not in Git history, logs, build artifacts, or client bundles; rotate exposed credentials.
6. **Dependencies:** Run dependency and software-composition analysis against the lockfiles.
7. **Migrations:** Test both clean installation and upgrade from the currently deployed schema.
8. **Monitoring:** Alert on login abuse, verification abuse, token replay, reminder delivery failure, worker heartbeat loss, and unusual account changes.
9. **Backup and recovery:** Perform a restore drill and verify session/token cleanup behaviour after restoration.
10. **Penetration testing:** Conduct authenticated and unauthenticated testing against a staging deployment after remediation.

## 9. Scope and confidence statement

This report is based on the contents of `project(1).zip` as uploaded for this task. Source line numbers refer to the archive version reviewed and may shift after edits. The application was not executed and the findings were not validated through live exploitation. No High-severity issue was confirmed, but the review was not exhaustive enough to rule one out.

**Recommended release gate:** Do not treat the security work as complete until SEC-01 through SEC-05 are fixed, their acceptance tests pass in CI, the cross-user and CSRF test suites pass, and the deployment checks in Section 8 are completed.
