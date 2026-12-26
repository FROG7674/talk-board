/* Talk Board offline support. Saves the whole app on the device so it opens and talks with no internet.
   Each file is listed with a fingerprint of its content, so an update only downloads what changed. */
var VERSION = '568cdff408';
var CACHE = 'talkboard-' + VERSION;
var FIRST = {
  "index.html": "7caf58ae15",
  "manifest.webmanifest": "1bd18837a9",
  "icon_180.png": "b68685dd48",
  "icon_192.png": "433d9e22e5",
  "icons.js": "8406bbc0f7",
  "vocab.js": "c6cabc51c5",
  "symbols.js": "73e81f13a7",
  "tawasol.js": "b7b0eee205",
  "voice_us_f_1.js": "67500eaaae",
  "voice_us_f_2.js": "376400839f"
};
var REST = {
  "help_ai.mp4": "329fd2d20e",
  "help_categories.mp4": "f708076427",
  "help_grid.mp4": "b94c9736ae",
  "help_lock.mp4": "a67705903f",
  "help_photos.mp4": "c4a3b60445",
  "icon_512.png": "26be1b8b61",
  "library_1.js": "773e72e067",
  "library_2.js": "a9ad3fee14",
  "voice_uk_f_1.js": "a5822bf683",
  "voice_uk_f_2.js": "c9e3732fb4",
  "voice_uk_m_1.js": "ab3a9ac9b3",
  "voice_uk_m_2.js": "6b07196411",
  "voice_us_m_1.js": "bfd4aebcba",
  "voice_us_m_2.js": "c6dbf64e45"
};
var ALL = Object.assign({}, FIRST, REST);
var filling = null;

function url(f) { return new URL(f, self.registration.scope).href; }
/* Takes a file from an older saved version when its content is the same, otherwise downloads it. */
function put(cache, f) {
  return cache.match(url(f)).then(function (have) {
    if (have) return;
    return caches.keys().then(function (names) {
      return names.filter(function (n) { return n.indexOf('talkboard-') === 0 && n !== CACHE; }).reduce(function (p, n) {
        return p.then(function (hit) {
          return hit || caches.open(n).then(function (c) { return c.match(url(f)); }).then(function (r) { return r && r.headers.get('X-Fingerprint') === ALL[f] ? r : null; });
        });
      }, Promise.resolve(null));
    }).then(function (old) {
      if (old) return cache.put(url(f), old);
      return fetch(url(f), { cache: 'reload' }).then(function (r) {
        if (!r.ok) throw new Error(f + ' ' + r.status);
        return r.blob().then(function (b) {
          return cache.put(url(f), new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || '', 'Content-Length': String(b.size), 'X-Fingerprint': ALL[f] } }));
        });
      });
    });
  });
}
function tell(have, done) {
  return self.clients.matchAll({ includeUncontrolled: true }).then(function (cs) { cs.forEach(function (c) { c.postMessage({ type: 'offline', have: have, all: Object.keys(ALL).length, done: done }); }); });
}
/* Saves whatever is still missing, one file at a time, and reports progress to the page. */
function fill() {
  if (filling) return filling;
  filling = caches.open(CACHE).then(function (cache) {
    var have = 0;
    return Object.keys(ALL).reduce(function (p, f) {
      return p.then(function () { return put(cache, f).then(function () { have++; return tell(have, false); }, function () { /* tried again next time */ }); });
    }, Promise.resolve()).then(function () { return tell(have, true); });
  }).then(function () { filling = null; }, function () { filling = null; });
  return filling;
}

self.addEventListener('install', function (e) {
  /* The board, its pictures and one voice must all be saved before this version is used. */
  e.waitUntil(caches.open(CACHE).then(function (cache) { return Promise.all(Object.keys(FIRST).map(function (f) { return put(cache, f); })); }));
});
self.addEventListener('activate', function (e) {
  /* Finish copying unchanged files over before old versions are removed. */
  e.waitUntil(self.clients.claim().then(fill).then(function () { return caches.keys(); }).then(function (names) {
    return Promise.all(names.filter(function (n) { return n.indexOf('talkboard-') === 0 && n !== CACHE; }).map(function (n) { return caches.delete(n); }));
  }));
});
self.addEventListener('message', function (e) {
  if (e.data === 'go') self.skipWaiting();
  if (e.data === 'fill') e.waitUntil(fill());
});
/* Video players ask for pieces of a file, so saved videos are answered in pieces too. */
function piece(req, res) {
  var m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return res;
  return res.blob().then(function (b) {
    var end = m[1] && m[2] ? Math.min(+m[2], b.size - 1) : b.size - 1, start = m[1] ? +m[1] : Math.max(0, b.size - +m[2]);
    if (start >= b.size) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + b.size } });
    return new Response(b.slice(start, end + 1), { status: 206, headers: { 'Content-Type': res.headers.get('Content-Type') || 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + start + '-' + end + '/' + b.size, 'Content-Length': String(end - start + 1) } });
  });
}
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.href.indexOf(self.registration.scope) !== 0) return;
  var key = e.request.mode === 'navigate' ? url('index.html') : u.origin + u.pathname;
  e.respondWith(caches.open(CACHE).then(function (c) { return c.match(key); }).then(function (r) { return r ? piece(e.request, r) : fetch(e.request); }));
});
