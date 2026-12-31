# Local setup

Install Node.js 22.12+ and Bun 1.3.5. Install FFmpeg and ffprobe for server render/audio normalization; on Windows use your package manager or a trusted FFmpeg distribution and add both binaries to PATH. Verify using `node --version`, `bun --version`, `ffmpeg -version`, `ffprobe -version`.

Copy `.env.example` to `.env`. Keep STUDIO_MODE=local and all Supabase values empty. Use STUDIO_DATA_DIR to choose a persistent directory outside the source tree if desired. Do not place the data directory in a public web root. The default directory is data/ and is ignored by Git.

Run `bun install --frozen-lockfile` and `bun run dev`. Open http://localhost:3000. Choose Local Workspace, then follow the setup checks. Use Settings to route tasks and choose models. The setup screen supports saving local provider keys; environment-managed keys need a restart after changing them. The key file is private to the host but is not encrypted at rest; protect the machine, filesystem, backups and Docker volume. Never share data/.provider-keys.json.

For production: `bun run build` then `NODE_ENV=production bun run start` on macOS/Linux. In PowerShell set `$env:NODE_ENV = "production"` then `bun run start`. Keep the default loopback bind. For remote use, use authenticated cloud mode on a private/secured Node host instead.

Back up the project data directory separately from keys. Restore by stopping the server, restoring the directory, and restarting with the same STUDIO_DATA_DIR. Never overwrite an active workspace without a verified backup.

No cloud credentials are required. Demo projects are not automatically seeded unless STUDIO_SEED_DEMOS=true. Browser export depends on browser codecs and memory; server export needs FFmpeg.
