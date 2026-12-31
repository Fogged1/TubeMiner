# Open-source release gates

- [x] Preserve baseline migration and function source; no hardcoded owner URLs in edited provider/runner code.
- [x] Add local/cloud installation configuration, owner allowlist, local BYOK setup, opt-in remote deployment, Docker and CI definitions.
- [x] Remove tracked project/settings files from release branch and ignore local data.
- [x] Clean public snapshot CI passed (build, lint, local smoke, container and persistent-volume smoke). Re-run on subsequent code changes.
- [ ] For retirement of any existing instance, verify required private backups. A complete restore is necessary when historical records must be preserved; otherwise document the owner's explicit decision to relinquish them.
- [ ] Test a clean Supabase install, RLS and auth/Edge allowlist, including invalid token and unapproved user tests.
- [ ] Test local Windows/macOS/Linux and Docker actual render/export; verify persistent volume and BYOK restart.
- [ ] Complete authenticated private media design before confidential or multi-tenant deployment. Until then, document public media links.
- [ ] Full security review: outbound media retrieval, auth/ownership, upload size limits, job quotas, secret handling and dependencies.
- [x] Verify clean public Git history and owner-confirmed original/AI-generated bundled asset provenance.
- [ ] Independently review third-party dependencies, fonts, brand references and provider terms; preserve applicable notices.
- [x] Owner approved MIT for original project code only; see LICENSE and [asset rights](ASSET_RIGHTS.md). The owner confirmed original or AI-generated bundled media with redistribution rights; see [asset rights](ASSET_RIGHTS.md). Third-party obligations and new contributions remain separate.
- [x] New public repository created from a clean root commit with a GitHub no-reply identity. Tracked text and SVG scan found no known private project identifiers or identifiable provider secrets. The private archive and historical user data are not included.
- [ ] Publish only after owner approval and successful real production test. Do not use owner keys in demos.

Use a new database and deployment for testing. Never include private backups, live credentials, or historical workspace material.
