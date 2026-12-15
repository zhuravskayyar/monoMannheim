# Mannheim room API

Vercel root: `server/`. Neon `DATABASE_URL` is a sensitive production environment variable. Frontend remains on GitHub Pages. `GET /api/room` checks health; `POST` supports create, join, begin, state, op and close. A secret per browser identifies the player; the server hashes it. The bank engine validates operations, PostgreSQL optimistic concurrency prevents lost updates, and operation IDs prevent duplicate charges. No WebRTC host is necessary. Current frontend polls every 1.8 s. The physical board and classic rules remain unchanged.
