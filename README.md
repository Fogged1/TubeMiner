<div align="center">

<img src="docs/images/tube-miner-gallery.png" alt="Tube Miner — a visual production studio for every story" width="100%">

# Tube Miner

**Turn an idea into an illustrated, voiced, ready-to-render video.**

A self-hosted AI-assisted production studio with three creative engines, reusable visual libraries and bring-your-own AI provider keys.

[Quick start](#quick-start) · [Production engines](#three-production-engines) · [Gallery](docs/GALLERY.md) · [Setup guides](#setup-guides)

</div>

> **Release candidate.** Prepared for open-source distribution; release security, licensing and clean-repository checks are still required. No hosted AI service or provider credits are included.

## Three production engines

<img src="docs/images/production-engines.png" alt="Illustrative overview of generated media, vector animation and chronological timeline cards" width="100%">

| Engine | Designed for | How it works |
| --- | --- | --- |
| **Generated images & video** | Visual essays, stories, cinematic explainers | Create illustrated scenes, direct camera movement and effects, optionally generate or upload animated video clips. |
| **Vector & character animation** | Educational explainers, talking characters, diagrams | Compose reusable SVG rigs, props and environments with deterministic frame-driven motion. |
| **Timeline side-scroll cards** | Progressions, transformations, chronological stories | Build a sequence of portrait panels with editable banners, captions and character continuity. |

The artwork above is an illustrative overview, not a screenshot of a private workspace.

## From concept to final cut

| Stage | What you do |
| --- | --- |
| **01 · Direction** | Choose audience, story angle, aspect ratio, visual style, character art, budget tier, models and voice setup. |
| **02 · Script** | Build the opening hook, narrative acts and cast; refine narration or use AI-assisted rewriting. |
| **03 · Storyboard** | Review shot timing, framing, art, camera motion, scene assets and optional AI video. |
| **04 · Audio** | Generate or supply narration, preview voices and manage the audio configuration. |
| **05 · Preview** | Check shot progression, effects, captions and pacing with an animatic; approve the sample before export. |
| **06 · Render** | Export the production using supported browser or server rendering. |

## Visual library

Choose from **22 visual directions, 22 character art presets and two vector asset packs with 100 declared assets**. The bundled libraries are part of the application, independent of any personal database or project.

| Cozy storytelling | Amber noir | Pixel theater | Painted graphic novel |
| :---: | :---: | :---: | :---: |
| <img src="public/assets/presets/cards/styles/A4-cozy-storytelling.webp" width="205" alt="Cozy storytelling"> | <img src="public/assets/presets/cards/styles/A6-amber-noir.webp" width="205" alt="Amber noir"> | <img src="public/assets/presets/cards/styles/B7-pixel-theater.webp" width="205" alt="Pixel theater"> | <img src="public/assets/presets/cards/styles/A8-painted-graphic-novel.webp" width="205" alt="Painted graphic novel"> |

| Stylized 3D | Claymation | Clean vector | Paper cutout |
| :---: | :---: | :---: | :---: |
| <img src="public/assets/presets/cards/characters/3d-stylized-feature.webp" width="205" alt="Stylized 3D"> | <img src="public/assets/presets/cards/characters/3d-claymation-stop-motion.webp" width="205" alt="Claymation"> | <img src="public/assets/presets/cards/characters/2d-clean-vector-flat.webp" width="205" alt="Clean vector"> | <img src="public/assets/presets/cards/characters/layered-paper-cutout.webp" width="205" alt="Paper cutout"> |

| Vector narrator | Environment | Prop | Graphic |
| :---: | :---: | :---: | :---: |
| <img src="public/assets/vector-library/previews/cards/characters/01-narrator-teal.webp" width="205" alt="Vector narrator"> | <img src="public/assets/vector-library/previews/cards/environments/01-sunlit-courtyard.webp" width="205" alt="Courtyard"> | <img src="public/assets/vector-library/previews/cards/props/01-bound-book.webp" width="205" alt="Bound book"> | <img src="public/assets/vector-library/previews/cards/graphics/01-growth-chart.webp" width="205" alt="Growth chart"> |

**[Explore the full visual gallery →](docs/GALLERY.md)**

## Quick start

### Option 1 · Local workspace (recommended)

Local mode begins with an empty personal workspace. You do not need Supabase to get started.

**Requirements:** Node.js 22.12+, Bun 1.3.5, FFmpeg and ffprobe for server-side exports. A recent Chromium browser is recommended for browser exports.

Clone or download the repository, open its directory, then:

```sh
cp .env.example .env
bun install --frozen-lockfile
bun run dev
```

Windows PowerShell: replace `cp .env.example .env` with `Copy-Item .env.example .env`.

1. Open http://localhost:3000.
2. Choose **Local Workspace** and complete setup.
3. Add your own provider keys in setup or in the private environment configuration.
4. Create a project, choose a production engine and begin in Direction.

Manual editing can be used without paid AI. For local production use, run `bun run build` and start with `NODE_ENV=production` using `bun run start`. [Full local guide](docs/LOCAL_SETUP.md).

### Option 2 · Docker

Keep the default local settings in your private `.env`, then:

```sh
docker compose up --build -d
```

Open http://localhost:3000. The default container publishes to loopback and uses a persistent named volume. [Docker setup and persistence](docs/DOCKER_SETUP.md).

### Option 3 · Your own cloud instance

For authenticated remote access, create a **new Supabase project** in your account and follow the cloud guide. Deploy on a persistent Node/Docker host or use Vercel for supported workloads. Do not reuse another installation's credentials.

| Configuration | Purpose |
| --- | --- |
| `STUDIO_MODE=cloud` | Enable the authenticated cloud workspace |
| `VITE_SUPABASE_URL`, `SUPABASE_URL` | Your new Supabase API URL |
| `VITE_SUPABASE_ANON_KEY` | Browser-safe publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Private server-only credential |
| `STUDIO_ALLOWED_USER_IDS` | Approved Supabase user UUIDs |
| `APP_URL` | Your deployment's origin |
| Provider API variables | Your own server-side keys |

Apply the checked-in database migration and reviewed security setup, create an approved account, configure Auth redirect URLs and validate the connection before generating content. Keep Edge execution disabled unless configured and tested on your own project.

[Supabase setup](docs/SUPABASE_SETUP.md) · [Vercel setup](docs/VERCEL_SETUP.md)

## Bring your own AI

Use OpenRouter as a unified starting point, or configure a supported direct provider for a task. Studio Settings lets you select models for direction, imagery, voice, video and vector generation as supported. Model availability and prices change, so verify the models on your account and set provider spending controls. No API credits are included.

Keys belong in private environment configuration or the local setup store, never in the repository. Server-only Supabase and AI keys must never be exposed through a VITE_ variable.

## Setup guides

| Guide | What it covers |
| --- | --- |
| [Local installation](docs/LOCAL_SETUP.md) | Windows, macOS, Linux, local persistence |
| [Docker](docs/DOCKER_SETUP.md) | Container deployment and persistent data |
| [Supabase](docs/SUPABASE_SETUP.md) | Schema, authentication, storage and isolation |
| [Vercel](docs/VERCEL_SETUP.md) | Cloud variables and deployment constraints |
| [AI providers](docs/AI_PROVIDERS.md) | Bring your own keys, task routing and billing |
| [Visual gallery](docs/GALLERY.md) | Actual bundled images and vector artwork |
| [Asset portability](docs/ASSET_PORTABILITY.md) | Private vault backups, reusable asset migration |
| [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) | Development and responsible disclosure |

## Privacy and deployment limitations

- Local mode is single-user and loopback-only. Never expose it to the internet.
- Cloud mode requires an explicit approved-user allowlist. It is not a public multi-tenant SaaS deployment.
- The current cloud media design uses public bucket URLs. Do not use confidential media until private media access is implemented.
- Provider requests can incur charges. Serverless runtime, FFmpeg availability and browser memory/codec support can limit renders; a persistent Node/Docker host is preferred for long workloads.
- A new installation does not need historical user data. Never commit keys, personal media, private archives or a previous deployment's credentials.
- The owner confirmed the provenance and redistribution permission of the bundled media. Third-party notices and independent provider-term checks remain separate; see the [release checklist](docs/RELEASE_CHECKLIST.md).


## Licence

Original TubeMiner software is released under the [MIT licence](LICENSE). Bundled media, third-party materials and trademarks are not covered by that grant; see the [asset rights and third-party notices](docs/ASSET_RIGHTS.md). The project owner confirmed creation/generation and redistribution permission for the bundled media; this is not a blanket downstream media licence.
