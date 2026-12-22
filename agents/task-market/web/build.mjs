import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.',import.meta.url));
await build({absWorkingDir:here,entryPoints:['app.mjs'],outfile:'public/app.js',bundle:true,format:'esm',
  platform:'browser',target:'es2022',minify:true,legalComments:'eof'});
