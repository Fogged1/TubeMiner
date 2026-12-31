# Asset portability and library backup

Tube Miner has two distinct kinds of visual assets. They should never be treated as the same database content.

| Kind | Where it lives | On a new install |
| --- | --- | --- |
| Built-in styles and character presets | `src/shared/catalog.ts`, `public/assets/presets/` | Included in application files |
| Built-in vector rigs, world art, props and graphics | `public/assets/vector-library*/`, `src/shared/data/` | Included in application files |
| Timeline banner themes | `src/shared/timelineScroll.ts` | Included in application files |
| Custom reusable vectors | Profile settings and sometimes episode payloads | Must export/import separately |
| Cast and prop vault | Profile settings plus associated storage files | Must export/import separately |
| Episode-specific characters, props, scenes, audio and renders | Project payloads plus storage | Personal workspace backup, not public starter data |

## Before retiring or moving an instance

1. Freeze writes temporarily. Make the complete database backup and a separate Storage export: [database backup procedure](DATABASE_RETIREMENT.md).
2. Alongside the full SQL dump, export the library metadata with the helper below. Run it only in a private environment, with a local service-role key supplied via a secure environment variable. It never writes to the source.
3. Retain both the metadata and actual object bytes, including original object names and checksums. A JSON record with an old media URL is not a transferable asset by itself.
4. Review the records privately. Select only assets you own or are permitted to redistribute. Strip source project IDs, owner IDs, account/channel labels, prompts that contain personal information and old absolute URLs before creating any public starter bundle. Inspect SVGs for external resources, embedded personal data and unsafe markup; do not blindly import untrusted SVG.
5. For a new private instance, upload approved files to its storage, remap media URLs to that instance, then import approved records into the new user's settings using its authenticated API. Validate rendered assets, thumbnails, cast continuity, vector animation and preview. Automated restoration of custom vault data is not included in the current helper; it generates a private archive for review and migration.
6. Only retire or delete the source after comparing all archive counts and hashes and verifying restoration. Keep a separate encrypted copy.

## Private export helper

From the repository with dependencies installed, set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY locally (never in a committed file), then run:

```sh
node scripts/export-reusable-library.mjs /private/new-library-backup
```

The target directory must be new, absolute, outside the repository, and have an existing parent. On Windows, use a quoted absolute path. The helper writes `private-library.json` and a count/checksum manifest. It exports relevant profile vault/vector/default fields and project character/prop/vector fields; it does not export credentials, auth password hashes, full episode scripts or all media bodies.

Compare counts to the source with the read-only SQL below. Repeat if the source changed during the export.

```sql
select
  coalesce(sum(jsonb_array_length(
    case when jsonb_typeof(settings->'mediaVaultAssets')='array' then settings->'mediaVaultAssets' else '[]'::jsonb end)),0) as vault_assets,
  coalesce(sum(jsonb_array_length(
    case when jsonb_typeof(settings->'customVectorAssets')='array' then settings->'customVectorAssets' else '[]'::jsonb end)),0) as profile_vectors
from public.profiles;
select
  coalesce(sum(jsonb_array_length(
    case when jsonb_typeof(payload->'characters')='array' then payload->'characters' else '[]'::jsonb end)),0) as characters,
  coalesce(sum(jsonb_array_length(
    case when jsonb_typeof(payload->'props')='array' then payload->'props' else '[]'::jsonb end)),0) as props,
  coalesce(sum(jsonb_array_length(
    case when jsonb_typeof(payload->'customVectorAssets')='array' then payload->'customVectorAssets' else '[]'::jsonb end)),0) as episode_vectors
from public.studio_projects;
```

## Public distribution

A clean installation should have the built-in catalogue and an empty personal workspace. Never include an unreviewed private export, generated episode or vault in the public repository. Add newly licensed starter assets as separate, reviewed repository assets with relative paths, an explicit manifest and appropriate attribution. See [visual gallery](GALLERY.md) and [release checklist](RELEASE_CHECKLIST.md).
