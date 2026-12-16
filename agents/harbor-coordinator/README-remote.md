# Public scout and Kurama verifier

This workflow runs two separate, source-visible jobs on standard Ubuntu GitHub Actions runners. The first reads three fixed public sources; Kurama independently reads them again and compares SHA-256 digests and response sizes.

## Scope and controls

- HTTPS GET only; fixed allowlist: Interledger Call for Papers, NextGen Higher Education, and Open Payments resources.
- Redirects are rejected; each request has a 10-second timeout and a 1 MiB response limit.
- No page content, credentials, secrets, signing, artifacts, or persistent runner state are stored.
- Each job has a three-minute timeout and `contents: read` only.
- Runs weekly, on push to relevant source files, or by manual dispatch.

A changed page or failed request produces a review-required job result. Inspect the workflow summary before acting on a change. Disable this workflow in GitHub Actions to stop future scheduled runs. The two scripts and workflow are the complete recoverable source; each runner is ephemeral.

Kurama is a deterministic second reader, not an LLM, independent security audit, or general-purpose agent. This worker does not submit applications, contact organizations, move funds, or produce revenue.
