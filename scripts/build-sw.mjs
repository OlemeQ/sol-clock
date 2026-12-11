import { readFile, writeFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
async function walk(dir) {
  const out = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const path = `${dir}/${item.name}`;
    if (item.isDirectory()) out.push(...(await walk(path)));
    else if (item.name !== "sw.js") out.push(path);
  }
  return out;
}
const files = (await walk("dist")).sort();
const hash = createHash("sha256");
hash.update(await readFile(new URL(import.meta.url)));
for (const file of files) {
  hash.update(file);
  hash.update(await readFile(file));
}
const assets = files.map((f) => `./${f.slice(5)}`);
await writeFile(
  "dist/sw.js",
  `// Generated from the exact build contents; no external runtime resources.
const PREFIX='sol-clock:'+self.registration.scope+':';
const CACHE=PREFIX+'${hash.digest("hex").slice(0, 16)}';
const ASSETS=${JSON.stringify(assets)};
const urls=ASSETS.map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
 if(request.mode==='navigate')event.respondWith(fetch(request).catch(()=>caches.open(CACHE).then(cache=>cache.match(new URL('./index.html',self.registration.scope)))));
 else if(urls.includes(url.href))event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(request,{ignoreVary:true}))||fetch(request)));
});
`,
);
console.log(
  `PWA cache: ${assets.length} files, content-versioned, relative scope`,
);
