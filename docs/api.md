# Local API

The API listens on loopback. The default port is 3000 and the allowed browser origin is http://127.0.0.1:5173. The web client can set VITE_API_URL to its local API origin. Send cookies with requests. Responses use no-store and X-Request-ID. The API accepts at most 16 KiB of JSON and applies a global limit of 120 requests per minute per IP.

## Public health checks

GET /api/health returns HTTP 200 with data.status set to ok. GET /api/health/ready checks PostgreSQL and Redis connectivity. It returns 200 with ready or 503 with NOT_READY and a request ID. Neither endpoint checks the schema or provider credentials.

## Owner access

| Method and route | Request | Successful response |
|---|---|---|
| GET /api/auth/challenge | No session required | Five-minute HttpOnly challenge cookie and a single-use CSRF token |
| POST /api/auth/login | Exact allowed Origin, challenge cookie, X-CSRF-Token and JSON containing only passcode | Replaces the previous session, sets an HttpOnly cookie and returns csrfToken and expiresAt in epoch milliseconds |
| GET /api/auth/session | Valid session cookie | Current csrfToken and absolute expiresAt |
| POST /api/auth/logout | Valid session cookie, exact allowed Origin and session X-CSRF-Token | Revokes the session, clears the cookie and returns signedOut true |

Login permits five challenge-validated attempts per IP in 15 minutes. Request a fresh challenge for each attempt. Invalid input returns 400, wrong credentials or an absent session 401, denied origin or CSRF 403, overlapping verification 409 and rate limiting 429. Cookies use SameSite Strict and the Secure flag for HTTPS.

One in-memory session expires after eight hours. A successful replacement login or API restart invalidates it. If sign-out cannot be confirmed, the mounted page stays locked. Reloading can reuse a surviving session. Restart the local API before leaving the machine in that case.

Keep passcodes, cookies and CSRF tokens out of browser storage, logs and URLs. All application routes and downloads require authentication. Business APIs are still pending.
