# Backup, migrate or retire a Studio database safely

A new installation starts empty and does not require historical workspace data. The baseline migration preserves application tables, indexes, policies and triggers; it does not back up live records or storage. Before retiring any instance, verify a full backup and its restore.

## Private full backup

1. Stop production writes and background jobs for the backup window, without
   deleting any resources. Obtain the current counts and sizes in SQL Editor:

   ```sql
   select count(*) from auth.users;
   select count(*) from public.profiles;
   select count(*) from public.studio_projects;
   select count(*) as objects,
          coalesce(sum((metadata->>'size')::bigint), 0) as bytes
   from storage.objects where bucket_id = 'studio-media';
   ```

2. Use the current Supabase CLI and Docker to export roles, schema and data
   according to the official [backup/restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
   and [self-hosted restore guide](https://supabase.com/docs/guides/self-hosting/restore-from-platform).
   Check `supabase db dump --help` for the connection flag in your installed
   version (`--remote` in current documentation; `--db-url` in older
   versions). Run these from a private directory outside Git:

   ```sh
   supabase db dump --remote="$DATABASE_URL" -f roles.sql --role-only
   supabase db dump --remote="$DATABASE_URL" -f schema.sql
   supabase db dump --remote="$DATABASE_URL" -f data.sql --use-copy --data-only
   supabase db dump --remote="$DATABASE_URL" -f auth_storage.sql --schema auth,storage
   ```

   Supply the connection string locally via a secure prompt or secret manager.
   Never paste it into a chat, commit it, or enable shell tracing. The data
   dump also contains sensitive authentication data; encrypt and restrict
   access to these files. Preserve custom Auth/Storage policies and triggers
   separately; do not replay managed schema definitions blindly.

3. Back up actual media from the Storage API using the repository's read-only
   helper. Node 22+ and `bun install --frozen-lockfile` are required. Supply the original project URL
   and service-role key only in the local process environment as
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Do not put the key in
   a VITE_ variable or Git. Choose a new absolute directory on encrypted
   storage, outside the repo; the existing parent directory must exist.

   ```sh
   node scripts/backup-studio-media.mjs export /private/studio-media-backup OBJECT_COUNT TOTAL_BYTES
   node scripts/backup-studio-media.mjs verify /private/studio-media-backup OBJECT_COUNT TOTAL_BYTES
   ```

   Substitute the counts from step 1 and your actual local path (Windows:
   use a quoted absolute path such as `D:\\PrivateBackups\\studio-media`).
   The tool lists recursively with pagination, downloads each object, checks
   sizes, records original object names and content types in a private
   manifest, checks the source listing again, and verifies local SHA-256
   digests. The files use hashed filenames to avoid unsafe path handling.
   A partially written directory is not a successful backup; leave it
   separate and retry to a new path. Never publish the manifest or the files.
   This tool handles only the studio-media bucket; export any additional
   buckets separately. It is not an auth/database restore tool.

4. Record auth provider configuration, function deployment configuration,
   custom DNS/redirect settings, extensions and secret *names*, never values.
   Redeploy functions using new credentials rather than copying secrets.

5. Restore into a disposable isolated target; confirm table and auth counts,
   restore the media objects to their original names using the manifest,
   compare counts/bytes and verify representative playback and project access.
   Recreate auth/storage custom policies and triggers via reviewed migrations.
   Old absolute media URLs embedded in project JSON must be remapped to
   the new project when restoring; a successful file export alone does not
   establish that the restored app can play its media.

## Disconnect after verification

- Keep the original repository private. For public distribution, create a
  fresh repository from the audited release tree, without old Git history.
- Disable automatic deployment workflows targeting the old project.
- Disconnect the old project-scoped Vercel/Supabase and GitHub/Supabase
  integration and remove old project environment variables (check for shared
  variables and deployments first). Replace old credentials with new values
  only on independently configured instances.
- Retire or disable the old AI runner, revoke old dedicated AI credentials
  where they are not shared, and review active sessions.
- Only after owner approval and verified backup/restore, retire the old
  project. Deleting a Supabase project is irreversible.

