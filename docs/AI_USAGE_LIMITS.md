# ASCEND AI usage budget

The server enforces one shared daily allowance across Barrett, Chico, Sean, Duo, Trio, guides, photo analysis, and personal plans. Quotas are attached to the browser's ASCEND client ID and reinforced with IP/network limits because the app currently has no accounts.

## Weighted credits

| Operation | Credits |
| --- | ---: |
| One mentor text reply | 1 |
| One mentor reply with a photo | 4 |
| Barrett photo analysis | 3 |
| Guide generation/refinement | 2 |
| Duo text reply (two mentor calls) | 2 |
| Duo reply with a photo | 5 |
| Trio text reply (three mentor calls) | 3 |
| One automatic Duo/Trio follow-up reply | 1 |
| Trio reply with a photo | 6 |
| New 30-day plan | 10 |
| New plan with photos | 13 |
| Plan revision | 5 |
| Plan revision with photos | 8 |

These are operation-weighted credits, not USD or exact provider-token measurements. They make expensive multi-mentor, image, and plan operations consume more of the daily allowance.

## Default limits

- 100 credits per browser profile per UTC day.
- 15 credits per profile per minute.
- 300 credits per IP address per UTC day and 40 per minute.
- 10,000 credits across the entire service per UTC day.
- 2 simultaneous AI requests per profile.
- 2 new plans, 4 plan revisions, and 5 photo-based AI requests per profile per UTC day.
- All daily counters expire automatically after at most 3 days; minute counters expire after 2 minutes and in-flight reservations after 4 minutes.

The IP allowance is intentionally higher than the per-profile allowance to avoid treating every person behind a shared household, school, or office network as one user. It also limits quota resets through client-ID rotation.

## Required production storage

Production uses Upstash Redis REST for atomic, shared reservations across Vercel serverless instances. Configure these Vercel Production and Preview environment variables from the Upstash database's REST connection details:

- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (canonical names), or
- `UPSTASH_REDIS_REST_KV_REST_API_URL` and `UPSTASH_REDIS_REST_KV_REST_API_TOKEN` (the names created by the Vercel Upstash integration when its prefix is `UPSTASH_REDIS_REST`).

ASCEND accepts either pair. Use the standard REST API token, not the read-only token. Keep it server-only and do not paste it into chat, source code, or client-side variables.

Without Redis, production AI routes fail closed with `AI_QUOTA_STORE_UNAVAILABLE`; Preview and local development use an in-process fallback only for testing. That fallback is not a production-safe shared quota.

The Redis standard token is server-only and must never be exposed to browser code.

## Environment overrides

Optional server-side overrides:

- `AI_USER_DAILY_CREDITS` (default 100)
- `AI_USER_MINUTE_CREDITS` (default 15)
- `AI_IP_DAILY_CREDITS` (default 300)
- `AI_IP_MINUTE_CREDITS` (default 40)
- `AI_GLOBAL_DAILY_CREDITS` (default 10000)
- `AI_USER_MAX_CONCURRENT` (default 2)
- `AI_DAILY_PLAN_GENERATIONS` (default 2)
- `AI_DAILY_PLAN_REVISIONS` (default 4)
- `AI_DAILY_PHOTO_REQUESTS` (default 5)

Counters use UTC calendar days. Redis stores hashes of the browser client ID and IP address, not the raw values, and does not store prompts, chat messages, or images.
