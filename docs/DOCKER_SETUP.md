# Docker deployment

Install Docker Engine or Desktop with Compose. Copy .env.example to .env. Leave STUDIO_MODE=local and Supabase values empty for local mode. Run `docker compose up --build -d`. Open http://localhost:3000 (or the PORT in .env). The Compose published port is deliberately 127.0.0.1 only; the service binds inside the container so Docker can forward that port.

The named studio-data volume persists projects and local keys across rebuilds. Use `docker compose down` to stop, not `docker compose down -v` (which removes data). Protect and back up the volume locally. If overriding the host path, ensure the container's node user has write access. No secrets are passed as build arguments; the only build-time values are the public Supabase URL/key and Edge enable flag.

For cloud mode, follow SUPABASE_SETUP.md, set STUDIO_MODE=cloud and all required variables in .env, then rebuild so the frontend's public variables match the backend. Publish behind an HTTPS reverse proxy only after testing authentication; don't expose local mode. Cloud-mode private media isn't yet supported. Use the Node/Docker server for long work needing FFmpeg, rather than assuming serverless hosts support it.
