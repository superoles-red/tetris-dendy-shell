// Run python3 tools/refresh-offline.py after modifying the game.
// BEGIN GENERATED OFFLINE BUNDLE
const BUILD = 'a5fcb97993f7bb4283ca';
const FILES = [
  ["app.js", "sha256-B7tUNTbuRxfQNGPiDnsdTSKQMG09k7vIJSNe64m6I2U="],
  ["assets/fonts/cart-cyrillic.ttf", "sha256-It6HVXqOc9XJxKf8ztQgb0iMjaqRik/8k4xam58Sh+c="],
  ["assets/icons/apple-touch.png", "sha256-bg4lntYiQDgetMxcYVFjfQ92e6WaxhEasSUinCI74xI="],
  ["assets/icons/icon-192.png", "sha256-4LK/4fighYGXQ8A3rZhMaPPpRA4FZZlDoQ8k5JiRx8o="],
  ["assets/icons/icon-512.png", "sha256-w2hyvP64Zm4IOQvjpqHgoDy5rlvYLFdnwI1e5VVKYDc="],
  ["assets/icons/maskable.png", "sha256-BLfSaobSz4L4/NjzBmHbth+5oA8eTNxEL2pWO6yfqko="],
  ["audio-output.js", "sha256-RrxJzRADmzWO6b/nJyyQZgX3pIE5kClIUBh/ioTw1Ag="],
  ["cartridge-audio.js", "sha256-TsbLnLh13IkLLZhEQEWs+yxi8P15h5kpJ8JZkM2Ps2A="],
  ["cartridge.js", "sha256-wjd2r3zZAM20p6HjeZoca9IGN0VJ4q9ihXETHx9rP4Y="],
  ["compositor.js", "sha256-G6tJDsK+OqHwxbubCf2sXr4gQ+gp1mTnR/9ux22UzH8="],
  ["controls.css", "sha256-xkpBll23knL3EdD85/PnRwy8GffHWTu5aHwDs/MFR8Q="],
  ["controls.js", "sha256-XYKQEWK4ZOd2MqWd3BXDsGxtXSRDucsRXW+yUD1BeBo="],
  ["engine.js", "sha256-SFIinAxNPGVBiMDYXkgdFlRADe0AtRxpIpQV5ThtwM4="],
  ["game-package.js", "sha256-fwbbg4F/IFpoNARDbNDCongMAVKQFuCXRO+e72FCueg="],
  ["game-zip.mjs", "sha256-7rPThK9CTNmFm84nD1g7S8oBkq1XeZfv4vNYYC/bFGE="],
  ["index.html", "sha256-RxDqhUxnM6WTREAwkatk9CijKTajdUPXWV7xjL4giPk="],
  ["install.css", "sha256-DiCI1WaVGT0i5MpGwbGMilupVoIbC13TTs5HOnFNO28="],
  ["install.js", "sha256-Qahpe9nE25pyk3WckRPt/kCwEv7CKlBDsmbyIuRFBTQ="],
  ["locale.js", "sha256-HFYY79hsd7wfJvsM6J4xgzV7fIl/wm75i4wAu6ziZao="],
  ["manifest.webmanifest", "sha256-wL/KqtE0YpZPSoBQoAEImp+yebFNIUlN+0He7YoX/aA="],
  ["rankings.js", "sha256-mZ3m6fVSju8x66gmxhd6ak9gi84hWBwGQb6ZFhvniVg="],
  ["saved-run.js", "sha256-tst1iw17LOmAuhKQ3lhtKGEC7n4upmP9Ba+vGw0/YxM="],
  ["share-build.css", "sha256-NAeftxyx8/09s0V+S1Y0hV8dTxN0qlAx6EjXzTJ9KVs="],
  ["share-build.mjs", "sha256-tQ653tf+CWS5we8xa8VPuykPjLi0kqzEGXSx8FX7iHc="],
  ["style.css", "sha256-92xV/XWjt1TIaDg5otckN3H0N4ruY12bg8XfGj/zOCw="],
  ["title-screen.js", "sha256-ty/eSUpDIbZ2071VuYOk3vEQHcqns6JeMOuG6w/giNQ="],
  ["vendor/jsnes.js", "sha256-uIpOhApFnEU+rBKvQIrwLSzTCYdZfLlWyfLQ5pRXMPs="],
  ["viewport.js", "sha256-WbUSmMQWKacnoOhK9aqRfJ7L9GV99teYxVt1SoHpRow="]
];
// END GENERATED OFFLINE BUNDLE

const scope = new URL(self.registration.scope);
const prefix = 'tengen-tetris:' + scope.pathname + ':';
const cacheName = prefix + BUILD;
const metadataName = prefix + 'metadata';
const metaURL = name => new URL('.pwa/' + name, scope).href;

async function read(meta, key) {
  const response = await meta.match(metaURL(key));
  return response ? response.text() : null;
}
function write(meta, key, value) {
  return meta.put(metaURL(key), new Response(value));
}
function gameWindow(client) {
  return client.url.startsWith(scope.href);
}
const entry = new URL('index.html', scope).href;
const releasePath = new URL('release.json', scope).pathname;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const existed = await caches.has(cacheName);
    const cache = await caches.open(cacheName);
    // addAll writes the set atomically. Integrity also guards against an edge
    // serving an old module while publication updates the remaining files.
    try {
      await cache.addAll(FILES.map(([file, integrity]) => new Request(new URL(file, scope), {
        cache: 'reload', integrity
      })));
      await self.skipWaiting();
    } catch (error) {
      if (!existed) await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const meta = await caches.open(metadataName);
    const previous = await read(meta, 'active');
    const windows = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(gameWindow);
    const livePins = new Set();
    const keep = new Set([cacheName, metadataName]);
    for (const client of windows) {
      const key = 'pin/' + client.id;
      let release = await read(meta, key);
      if (!release) {
        release = previous || BUILD;
        await write(meta, key, release);
      }
      keep.add(prefix + release);
      livePins.add(metaURL(key));
    }
    await write(meta, 'active', BUILD);
    await self.clients.claim();
    for (const request of await meta.keys()) {
      if (request.url.startsWith(metaURL('pin/')) && !livePins.has(request.url)) await meta.delete(request);
    }
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && !keep.has(name)) await caches.delete(name);
    }
    for (const client of windows) client.postMessage({ type: 'tetris-release-ready' });
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'tetris-activate-release') {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (event.data?.type !== 'tetris-check-release' || !event.source?.id) return;
  event.waitUntil((async () => {
    const meta = await caches.open(metadataName);
    const documentBuild = await read(meta, 'pin/' + event.source.id) || BUILD;
    event.ports[0]?.postMessage({ fresh: documentBuild === BUILD, documentBuild, activeBuild: BUILD });
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname === releasePath) return;
  const home = request.mode === 'navigate' && (url.pathname === scope.pathname || url.origin + url.pathname === entry);
  event.respondWith((async () => {
    const meta = await caches.open(metadataName);
    if (home) {
      // The new document deliberately starts on the latest complete release.
      // Keep the previous document's pin until its own navigation finishes.
      if (event.resultingClientId) await write(meta, 'pin/' + event.resultingClientId, BUILD);
      return (await (await caches.open(cacheName)).match(entry)) || fetch(request);
    }
    // An existing game keeps all late resources (second ROM, music, graphics)
    // from its own release even after a different tab installs a newer worker.
    const release = event.clientId && await read(meta, 'pin/' + event.clientId);
    const cache = await caches.open(prefix + (release || BUILD));
    return (await cache.match(url.origin + url.pathname)) || fetch(request);
  })());
});
