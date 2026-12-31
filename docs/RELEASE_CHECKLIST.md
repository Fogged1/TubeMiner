# Open-source release gates

- [x] Preserve baseline migration and function source; no hardcoded owner URLs in edited provider/runner code.
- [x] Add local/cloud installation configuration, owner allowlist, local BYOK setup, opt-in remote deployment, Docker and CI definitions.
- [x] Remove tracked project/settings files from release branch and ignore local data.
- [x] Release snapshot CI passed (build, lint, local smoke, container and persistent-volume smoke). Re-run on the final public snapshot.
- [ ] Verify private backup and restore for any existing instance before retiring it.
- [ ] Test a clean Supabase install, RLS and auth/Edge allowlist, including invalid token and unapproved user tests.
- [ ] Test local Windows/macOS/Linux and Docker actual render/export; verify persistent volume and BYOK restart.
- [ ] Complete authenticated private media design before confidential or multi-tenant deployment. Until then, document public media links.
- [ ] Full security review: outbound media retrieval, auth/ownership, upload size limits, job quotas, secret handling and dependencies.
- [ ] Audit Git history, third-party assets, fonts, brand references, dependencies, generated content. The original private repository has tracked project data in history; removing files from the new tree does not erase history.
- [x] Owner approved MIT for original project code only; see LICENSE and [asset rights](ASSET_RIGHTS.md). Third-party and bundled media provenance remains a separate release gate.
- [ ] Prefer a new, clean public repository from an audited snapshot rather than flipping the old repo public. Verify no data/, backups, secrets or private upstream history in that snapshot.
- [ ] Publish only after owner approval and successful real production test. Do not use owner keys in demos.

Use a new database and deployment for testing. Never include private backups, live credentials, or historical workspace material.
