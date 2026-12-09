/* Vietnam Trip Planner — offline app shell + normalized map tile cache */
const SHELL = 'vn-trip-shell-v18';
const TILES = 'vn-trip-tiles-v3';
const SHELL_URLS = [
  './',
  './index.html',
  './vietnam-trip-planner.html',
  './manifest.webmanifest',
  './frontend/styles/app.css',
  './frontend/styles/translate.css',
  './frontend/main.js',
  './frontend/modules/planner/app.js',
  './frontend/modules/translate/index.js',
  './frontend/modules/translate/parsers.js',
  './frontend/modules/translate/audio-codec.js',
  './frontend/modules/translate/ui.js',
  './frontend/modules/translate/adapters/instant-speech.js',
  './frontend/modules/translate/adapters/gemini-live.js',
  './frontend/modules/translate/adapters/gemini-http.js',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.allSettled(SHELL_URLS.map(u => {
      const req = u.startsWith('http') ? u : new Request(u, {cache:'reload'});
      return cache.add(req);
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, TILES]);
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !keep.has(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isTile(url){
  return /arcgisonline\.com\/ArcGIS\/rest\/services\/.*\/MapServer\/tile\//.test(url)
      || /tile\.openstreetmap\.org\//.test(url)
      || /tile\.opentopomap\.org\//.test(url);
}

/* Canonicalize subdomain (a/b/c/d -> a) and strip @2x so pre-cached 1x tiles
   satisfy HiDPI screens (e.g. Galaxy S23 Ultra) and all subdomains offline. */
function canonicalTileUrl(url){
  return url
    .replace(/^https:\/\/[a-d]\.basemaps\.cartocdn\.com\//, 'https://a.basemaps.cartocdn.com/')
    .replace(/@2x(\.png)(\?.*)?$/i, '$1');
}

function isBypassUrl(url){
  return url.includes('firestore.googleapis.com')
      || url.includes('firebasestorage.googleapis.com')
      || url.includes('identitytoolkit.googleapis.com')
      || url.includes('securetoken.googleapis.com')
      || url.includes('firebaseinstallations.googleapis.com')
      || url.includes('www.googleapis.com/storage')
      || url.includes('generativelanguage.googleapis.com')
      || url.includes('translate.googleapis.com')
      || url.includes('api.mymemory.translated.net')
      || url.includes('/api/');
}

async function handleTile(req){
  const cache = await caches.open(TILES);
  const canon = canonicalTileUrl(req.url);
  const exact = await cache.match(req, {ignoreSearch:true, ignoreVary:true});
  if(exact) return exact;
  const canonHit = await cache.match(canon, {ignoreSearch:true, ignoreVary:true});
  if(canonHit) return canonHit;
  try{
    const res = await fetch(req);
    if(res && res.ok){
      cache.put(canon, res.clone());
    }
    return res;
  }catch(e){
    return canonHit || Response.error();
  }
}

async function staleWhileRevalidate(req){
  const cache = await caches.open(SHELL);
  const hit = await cache.match(req, {ignoreVary:true});
  const net = fetch(req).then(res => {
    if(res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if(req.method !== 'GET') return;
  const url = req.url;
  if(isBypassUrl(url)) return;

  if(isTile(url)){
    event.respondWith(handleTile(req));
    return;
  }

  if(req.mode === 'navigate'){
    event.respondWith((async () => {
      try{
        const res = await fetch(req, {cache:'no-cache'});
        if(res && res.ok){
          const cache = await caches.open(SHELL);
          const u = new URL(req.url);
          if(u.pathname.endsWith('/vietnam-trip-planner.html')){
            cache.put('./vietnam-trip-planner.html', res.clone());
          } else {
            cache.put(req, res.clone());
          }
        }
        return res;
      }catch(e){
        return (await caches.match('./vietnam-trip-planner.html'))
            || (await caches.match('./index.html'))
            || Response.error();
      }
    })());
    return;
  }

  event.respondWith(staleWhileRevalidate(req).catch(() => caches.match(req)));
});

self.addEventListener('message', event => {
  const data = event.data || {};
  const reply = msg => { if(event.source) event.source.postMessage(msg); };

  if(data.type === 'TILE_CACHE_STATUS'){
    event.waitUntil((async () => {
      const cache = await caches.open(TILES);
      const keys = await cache.keys();
      reply({type:'TILE_CACHE_STATUS', count:keys.length});
    })());
    return;
  }

  if(data.type === 'CLEAR_TILES'){
    event.waitUntil((async () => {
      await caches.delete(TILES);
      reply({type:'TILE_CACHE_STATUS', count:0});
    })());
    return;
  }

  if(data.type === 'CACHE_TILES' && Array.isArray(data.urls)){
    event.waitUntil((async () => {
      const cache = await caches.open(TILES);
      let ok = 0, skipped = 0, fail = 0;
      const chunk = 8;
      for(let i = 0; i < data.urls.length; i += chunk){
        const slice = data.urls.slice(i, i + chunk);
        const results = await Promise.allSettled(slice.map(async u => {
          const canon = canonicalTileUrl(u);
          const existing = await cache.match(canon, {ignoreSearch:true, ignoreVary:true});
          if(existing) return 'skipped';
          const res = await fetch(canon, {mode:'cors'});
          if(!res.ok) throw new Error('HTTP ' + res.status);
          await cache.put(canon, res);
          return 'ok';
        }));
        results.forEach(r => {
          if(r.status === 'fulfilled'){
            if(r.value === 'skipped') skipped++;
            else ok++;
          } else {
            fail++;
          }
        });
        reply({type:'CACHE_TILES_PROGRESS', ok, skipped, fail, total:data.urls.length});
      }
      const keys = await cache.keys();
      reply({type:'CACHE_TILES_DONE', ok, skipped, fail, total:data.urls.length, cachedCount:keys.length});
    })());
  }
});
