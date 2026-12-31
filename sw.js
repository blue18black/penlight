// アプリとして入れたときの裏方。一度読んだファイルを端末に残し、電波がないときはそれで動かす。
// つながっているときは必ず新しいファイルを使う。
const STORE = 'penlight-2';
// 中身が変わらない外の部品(3Dと文字)。残してあれば、そのまま使う
const FIXED = /^https:\/\/(cdn\.jsdelivr\.net\/npm\/three@|fonts\.gstatic\.com\/)/, OUTSIDE = /^https:\/\/fonts\.googleapis\.com\//;
const THREE = 'https://cdn.jsdelivr.net/npm/three@0.170.0/'; // index.html の importmap と同じ版にする
const CORE = ['./', 'images/venue-wide.jpg', 'images/venue-mid.jpg', 'images/venue-tall.jpg', 'data/members.js', 'data/photos.js', 'music/home.mp3', 'music/game.mp3', 'music/finale.mp3', 'manifest.webmanifest', 'images/app/192.png', 'people.js', 'live.js', THREE + 'build/three.module.js', THREE + 'examples/jsm/environments/RoomEnvironment.js'];

const keyOf = (href) => { const u = new URL(href, self.registration.scope); return u.origin === location.origin ? u.origin + u.pathname : u.href; }; // ?v= などが付いていても、同じファイル
const mark = (r) => r.headers.get('etag') || r.headers.get('last-modified');
async function keep(key, res) {
  const store = await caches.open(STORE), old = await store.match(key), now = mark(res);
  if (old && now && mark(old) === now) { await res.body?.cancel(); return; } // 変わっていなければ、書き直さない
  await store.put(key, res);
}
async function save(list) {
  for (const f of list) try { const r = await fetch(new URL(f, self.registration.scope)); if (r.status === 200) await keep(keyOf(f), r); } catch { /* 次に開いたときに、また試す */ }
}

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(save(CORE)); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('penlight-') && k !== STORE) await caches.delete(k);
  await self.clients.claim();
})()));

// 曲は「ここから先だけ」と頼まれるので、残してあるファイルから切り出して返す
async function part(res, range) {
  const buf = await res.arrayBuffer(), m = /bytes=(\d+)-(\d*)/.exec(range), from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], buf.byteLength - 1) : buf.byteLength - 1;
  if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${buf.byteLength}` } });
  return new Response(buf.slice(from, to + 1), { status: 206, headers: { 'Content-Type': res.headers.get('content-type') || 'audio/mpeg', 'Content-Range': `bytes ${from}-${to}/${buf.byteLength}`, 'Accept-Ranges': 'bytes', 'Content-Length': String(to - from + 1) } });
}

self.addEventListener('fetch', (e) => {
  const q = e.request, mine = new URL(q.url).origin === location.origin, fixed = FIXED.test(q.url);
  if (q.method !== 'GET' || !(mine || fixed || OUTSIDE.test(q.url))) return;
  const key = keyOf(q.url), range = q.headers.get('range');
  e.respondWith((async () => {
    const saved = async () => (await caches.open(STORE)).match(key);
    if (fixed) { const old = await saved(); if (old) return old; }
    let res;
    try { res = await fetch(q); } catch (err) {
      const old = await saved();
      if (old) return range ? part(old, range) : old;
      throw err;
    }
    if (!range && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) e.waitUntil(keep(key, res.clone()).catch(() => {})); // 端末の空きがなくても、遊ぶのには困らない
    return res;
  })());
});
