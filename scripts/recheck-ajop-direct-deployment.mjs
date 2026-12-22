import { readFile } from "node:fs/promises";
import { compileDirect } from "./compile-ajop-direct.mjs";
import { verifyDirectLaunch } from "./verify-ajop-direct-launch.mjs";

const config = JSON.parse(await readFile("deploy/ajop-node/config.json", "utf8"));
const urls = [process.env.AJOP_RPC_PRIMARY ?? "https://base.gateway.tenderly.co",
  process.env.AJOP_RPC_SECONDARY ?? "https://base-rpc.publicnode.com"];
const launch = await verifyDirectLaunch(compileDirect(), {
  transactionHash: config.launchTransactionHash, coordinator: config.addresses.coordinator, operator: config.roles.operator,
  launch: { operatorRecipient: config.roles.operatorRecipient, teamBeneficiary: config.roles.teamBeneficiary,
    teamProceedsRecipient: config.roles.teamRecipient, saleOwner: config.roles.saleOwner }
}, urls);
console.log(JSON.stringify({ launch, scope: "historical_launch_block", signed: false, broadcast: false }, null, 2));
