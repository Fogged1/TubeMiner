# Security

Tube Miner is designed for single-owner installations. Local mode is localhost-only. Cloud mode requires approved Supabase user UUIDs and server-only credentials; cloud media URLs are currently public, so do not upload confidential assets.

Report suspected issues privately to the repository owner. Do not publish keys or private project data in issues. Revoke exposed provider credentials immediately; do not assume removal from Git history revokes them. Keep provider spend limits, dependency updates and explicit instance access controls. The local key file is protected by host permissions, not encryption at rest.

Security review is pending for public release; see docs/RELEASE_CHECKLIST.md.
