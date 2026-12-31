# Vercel deployment

1. Fork the released repository into your account; import it as a new Vercel project. Set framework Vite, build command `bun run build`, install command `bun install --frozen-lockfile`, output directory dist, and a supported Node version compatible with Vite.
2. Follow SUPABASE_SETUP.md first. Vercel is cloud mode only: local filesystem storage is not a durable deployment mode. Set all cloud variables in the chosen Vercel environment(s). Do not give preview deployments production credentials unless explicitly intended.
3. Rebuild after changing public VITE_ variables. Open the app, sign in with an approved account, and run readiness checks.
4. Use browser export for supported workloads. The current Vercel function has a configured 60-second maximum and server rendering may need FFmpeg/long-running compute unavailable on the platform. For longer jobs use optional authenticated Edge runner or a persistent Node/Docker server.
5. Verify production URL, auth callback, schema, project creation, generation, media and export. Keep signups closed and provider billing controls enabled.

Do not link your Supabase integration globally across unrelated deployments. Use a dedicated Supabase project for each installation.
