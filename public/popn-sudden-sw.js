// SUDDEN+計算 (/popn-sudden) をオフラインで開けるようにする Service Worker。
// GitHub Pages では /ssdh233-tools/ の下に置かれるので、パスは自分の場所から求める。
const CACHE = "popn-sudden-v1";
const BASE = self.location.pathname.replace(/[^/]*$/, ""); // "/ssdh233-tools/" or "/"
const PAGE = BASE + "popn-sudden";
const EXTRA = [
  BASE + "manifest.json",
  BASE + "icons/icon-192x192.png",
  BASE + "icons/icon-512x512.png",
];
// オフラインでなくても電波が弱いときは、この時間でキャッシュに切り替える
const NETWORK_TIMEOUT_MS = 3000;

// インストール時にページと、そのページが読み込む _next/static の JS/CSS をまとめてキャッシュする
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const res = await fetch(PAGE, { cache: "no-store" });
      if (!res.ok) throw new Error(`failed to fetch ${PAGE}: ${res.status}`);
      const html = await res.clone().text();
      await cache.put(PAGE, res);
      await cache.addAll([...new Set([...staticAssets(html), ...EXTRA])]);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("popn-sudden-") && k !== CACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(navigate(event));
  } else if (url.pathname.startsWith(BASE + "_next/static/")) {
    // ファイル名にハッシュが入っているので、一度取れたものは変わらない
    event.respondWith(cacheFirst(req));
  } else if (EXTRA.includes(url.pathname)) {
    event.respondWith(cacheFirst(req));
  }
});

function staticAssets(html) {
  const re = /(?:src|href)="([^"]*\/_next\/static\/[^"]+)"/g;
  return [...html.matchAll(re)].map((m) => m[1]);
}

// ページ本体は最新を優先し、取れなければ (または遅ければ) キャッシュを返す
async function navigate(event) {
  const cache = await caches.open(CACHE);
  const network = fetch(event.request).then(async (res) => {
    if (res.ok && !res.redirected) {
      const copy = res.clone();
      event.waitUntil(
        (async () => {
          await cache.put(PAGE, copy.clone());
          // 新しいデプロイの JS/CSS も先に取っておく
          const html = await copy.text();
          await Promise.all(
            staticAssets(html).map(async (a) => {
              if (!(await cache.match(a))) await cache.add(a).catch(() => {});
            })
          );
        })()
      );
    }
    return res;
  });
  const cached = await cache.match(PAGE);
  if (!cached) return network;
  const timeout = new Promise((resolve) =>
    setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS)
  );
  return Promise.race([network.catch(() => cached), timeout]);
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
