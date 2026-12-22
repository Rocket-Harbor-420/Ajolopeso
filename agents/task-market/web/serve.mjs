import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const files = new Map([['/','index.html'],['/index.html','index.html'],['/app.js','app.js'],['/style.css','style.css'],['/auction-config.json','auction-config.json']]);
const types = {html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json'};
createServer(async (req,res) => {
  const name = files.get(new URL(req.url,'http://127.0.0.1').pathname);
  if (req.method !== 'GET' || !name) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(new URL(`./public/${name}`,import.meta.url));
    res.writeHead(200,{'Content-Type':types[name.split('.').pop()],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(body);
  } catch { res.writeHead(500).end(); }
}).listen(4173,'127.0.0.1',()=>console.log('Preview: http://127.0.0.1:4173/'));
