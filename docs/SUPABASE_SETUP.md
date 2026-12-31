# Bring your own Supabase

This is a dedicated personal/approved-user deployment, not a shared public SaaS. Create a new Supabase project in your own organisation. Use credentials belonging only to your own installation.

1. Install the Supabase CLI and verify `supabase --version`. Read `supabase link --help` and `supabase db push --help`. Initialize local CLI configuration with `supabase init` if missing (never overwrite migrations), log in, and link to your NEW project ref.
2. Review and apply the checked-in migration `supabase/migrations/20261125000001_initial_studio_schema.sql` with `supabase db push`, after verifying the linked project ID. Or use SQL Editor on a blank project to apply the baseline, recording its deployment separately; do not combine both strategies without reconciling migration history.
3. Review `supabase/setup-security.sql` and execute on the fresh project. Confirm RLS, trigger, profiles, studio_projects, indexes and studio-media bucket. Inspect Supabase security advisors. The server uses service role and explicitly scopes project and settings queries to the verified user.
4. In Auth, configure Site URL and exact callback URLs for your deployment, disable public signup unless explicitly needed, and create/confirm your user. Copy that user's UUID.
5. Configure these variables in your private hosting environment:
   - STUDIO_MODE=cloud
   - VITE_SUPABASE_URL and SUPABASE_URL: same project API URL
   - VITE_SUPABASE_ANON_KEY: browser-safe anon/publishable key
   - SUPABASE_SERVICE_ROLE_KEY: private server credential; never VITE_-prefix
   - STUDIO_ALLOWED_USER_IDS: comma-separated approved user UUIDs (required)
   - APP_URL: your own site URL
   - Your AI provider keys, server-side only.
6. Rebuild and restart, sign in, and run setup. Test that an unapproved user receives a forbidden response. Run a full project creation, media upload, export and persistence check on your test instance.

## Optional edge runner

By default the client uses the Node API. For a Vercel instance that needs longer generation, deploy the authenticated runner only to your project. Configure STUDIO_ALLOWED_USER_IDS (same list) and your provider secrets through Edge Function Secrets. Verify the target ref. Run `supabase functions deploy ai-long-runner --project-ref YOUR_PROJECT_REF --no-verify-jwt`; the function verifies tokens itself against Supabase Auth, rejects unapproved UUIDs, and does not accept an anon key as a session. Enable VITE_ENABLE_EDGE_RUNNER=true and rebuild. Test unauthorized and approved requests before relying on it. Avoid automatic retries when a paid job's result is unknown.

The GitHub workflows are disabled unless ENABLE_SUPABASE_DEPLOY=true is explicitly set, triggered manually and the exact reference is confirmed. Use a protected supabase-deploy environment with only the new owner's project secrets. No provider secrets are automatically synced by CI.

## Media privacy limitation

The historical baseline creates a public studio-media bucket and the current code stores public media URLs. These files are accessible to anyone with the URL. Do not store confidential media; do not advertise this as private multi-tenant storage. Migrating to a private bucket requires durable authenticated media access and regression tests for preview, video rendering and exports.

## References

- https://supabase.com/docs/guides/local-development/database-migrations
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
