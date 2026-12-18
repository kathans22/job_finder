# Local API

GET /api/health returns HTTP 200 with success true, message Running and data.status ok. GET /api/health/ready checks PostgreSQL and Redis, returning 200 with data.status ready or 503 with success false, errorCode NOT_READY, safe message and requestId. Neither checks provider keys or schema availability. No user endpoints are exposed.

Loopback only. Default PORT 3000, ALLOWED_ORIGIN http://127.0.0.1:5173. VITE_API_URL may override the local API origin. Responses are uncached and carry X-Request-ID. JSON limit 16 KiB, 120 requests/minute/IP.
