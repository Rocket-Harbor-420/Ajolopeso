# Ajolopeso Node

The node reads Base Mainnet through two independent HTTPS RPC endpoints. It verifies the pinned contract code and public roles, reconciles the initial mint and purchase transfers, and stores a finalized-block cursor. It cannot sign transactions or move funds.

The checked-in `config.json` describes the deployment recorded in `docs/launch/ajop-direct-base-deployment-20261222.json`. The node waits for the launch block to finalize before reporting readiness. The sale activation may finalize later than the launch. Check the snapshot's `paused` field before directing buyers to the sale.

## Run locally

Install Node.js 22 or newer and run `npm ci` from the repository root. Set `AJOP_RPC_PRIMARY` and `AJOP_RPC_SECONDARY` to distinct Base Mainnet HTTPS endpoints. Keep private endpoint credentials out of Git and logs.

Run `AJOP_NODE_CONFIG=deploy/ajop-node/config.json npm run node:ajop` in a POSIX shell. In PowerShell, set `$env:AJOP_NODE_CONFIG = "deploy/ajop-node/config.json"` and run `npm run node:ajop`. The default listener is loopback port 8787. Set `AJOP_NODE_STATE_DIR` to a persistent directory for the cursor.

## Run with Docker

From this directory, set both RPC environment variables and run `docker compose up --build -d`. The named volume preserves the cursor across restarts. The HTTP endpoints are bound to the host's loopback interface. Use a separately secured service or reverse proxy if remote access is needed.

## Endpoints and recovery

- `/healthz` reports process liveness.
- `/readyz` reports whether both RPCs agree and the finalized cursor has caught up.
- `/snapshot` reports the latest verified state, including sale pause status and cumulative reconciled volume.
- `/receipts` returns up to the latest 500 reconciled purchases. The cumulative count and volume persist separately.

The node fails closed when RPCs disagree, code or roles change, a receipt cannot be reconciled, or the saved cursor is no longer canonical. Preserve the state file for investigation. After reviewing the chain and configuration, use a new state directory to replay from the launch block. Do not treat the node as a custodian or a replacement for wallet confirmation.
