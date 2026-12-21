## Changes

Describe the user-facing or operational effect and link the relevant evidence.

## Release verification

- [ ] I checked whether this change affects the paths in `scripts/production-source-manifest.mjs`.
- [ ] If affected, I staged new source files, ran `node scripts/production-source-manifest.mjs --write`, and included the updated index.
- [ ] I committed the source and index, then ran `node scripts/production-source-manifest.mjs --check` against the committed tree.
- [ ] I reviewed the Base router release check and documented any remaining limitations.

## Financial or operational changes

Identify any changes to contract parameters, roles, payment intake, costs, or recovery. State `None` if none apply.
