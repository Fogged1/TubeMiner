# Contributing

Work on a branch with a local installation and test credentials belonging to you. Use the existing Bun lockfile, run bun run test:deployment, bun run lint, bun run build, and the relevant manual production flow. Never commit .env files, media generated from private projects, dumps, local settings or keys. Database changes should be versioned as migrations and tested against a fresh disposable project. Never target a contributor's live database from CI. Discuss large rendering or schema changes before merge.
