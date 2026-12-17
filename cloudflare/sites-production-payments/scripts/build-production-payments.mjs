import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

// An optional external directory can supply the pinned build dependencies.
const deps=process.env.AJOP_BUILD_DEPS;
const require=createRequire(deps ? path.join(path.resolve(deps),"package.json") : import.meta.url);
const {build}=require("esbuild");
const root=fileURLToPath(new URL("../",import.meta.url));
await build({absWorkingDir:root,entryPoints:["worker/production-payments.mjs"],
  outfile:"worker/production-payments.bundle.js",nodePaths:deps ? [path.join(path.resolve(deps),"node_modules")] : [],
  bundle:true,format:"iife",globalName:"AjolopesoProductionPayments",platform:"browser",
  target:"es2022",minify:true,legalComments:"eof"});
