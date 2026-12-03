/* TrainJapan Planner service worker: cache-first, same-origin only, no external requests. */

const CACHE_NAME = 'trainjapan-jikokuhyo-v1';

// App shell paths, relative to this script (sw.js sits at the app root).
const SHELL_PATHS = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

// Matches script src and stylesheet/modulepreload href values that point at ./assets/...
const ASSET_PATTERN = /<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["'](\.\/assets\/[^"'?#]+)["']/gi;

function appUrl(path) {
  return new URL(path, self.location.href);
}

function extractAssetUrls(html) {
  const urls = [];
  for (const match of html.matchAll(ASSET_PATTERN)) {
    urls.push(new URL(match[1], self.location.href).href);
  }
  return [...new Set(urls)];
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      // Read index.html from the network so the asset list reflects the current build.
      const indexUrl = appUrl('./index.html');
      const indexResponse = await fetch(new Request(indexUrl, { cache: 'reload' }));
      if (!indexResponse.ok) {
        throw new Error(`Failed to fetch index.html during install: ${indexResponse.status}`);
      }
      const html = await indexResponse.clone().text();
      const assetUrls = extractAssetUrls(html);

      const shellUrls = SHELL_PATHS.map((path) => appUrl(path).href);
      const allUrls = [...new Set([...shellUrls, indexUrl.href, ...assetUrls])];

      await Promise.all(
        allUrls.map((url) => cache.add(new Request(url, { cache: 'reload' })))
      );

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  event.respondWith(handleFetch(request));
});

async function handleFetch(request) {
  const cache = await caches.open(CACHE_NAME);

  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response && response.status === 200 && response.type === 'basic') {
      try {
        await cache.put(request, response.clone());
      } catch (error) {
        console.error('Failed to cache response', error);
      }
    }
    return response;
  } catch (error) {
    if (request.mode === 'navigate') {
      const fallback = await cache.match(appUrl('./index.html'));
      if (fallback) {
        return fallback;
      }
    }
    throw error;
  }
}
