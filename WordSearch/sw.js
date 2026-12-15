'use strict';
if (!['https://dev.gomergames.com','http://127.0.0.1:8875'].includes(self.location.origin) || new URL(self.registration.scope).pathname !== '/WordSearch/') throw new Error('Dev Word Search worker target required.');

importScripts('category-backgrounds.js');

const APP_SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = `wordsearch-dev-${encodeURIComponent(APP_SCOPE.pathname)}-`;
const CACHE_NAME = `${CACHE_PREFIX}5ba04062e55ceac2623a0aae8da0fdbbf01b3c5b-offline-readiness-1-find-stats-1-banner-preview-1-adsense-loader-1-offline-recovery-2-letter-size-1-no-retired-banner-1-appearance-3-board`;
// Keep a frozen copy of the installed game apart from network-first runtime
// updates. A newer file fetched by another tab must not change an offline page.
const INSTALLED_CACHE_NAME = `${CACHE_NAME}-installed`;
const INDEX_URL = new URL('index.html', APP_SCOPE).href;
const MANIFEST_URL = new URL('seeds/manifest.json', APP_SCOPE).href;
const BUNDLE_METADATA_URL = new URL('.wordsearch-bundle.json', APP_SCOPE).href;
const BACKGROUND_PATH = /^backgrounds\/[A-Za-z0-9_-]+\.(?:svg|webp|png|jpg|jpeg)$/;
const BACKGROUND_FILES = Object.freeze([
  'backgrounds/home-sky-portrait-v1.webp',
  ...Object.values(globalThis.WordSearchCategoryBackgrounds || {}),
]);
const STATIC_FILES = [
  'account.html', 'dev-account.css', 'dev-account.mjs', 'dev-bootstrap.mjs',
  'dev-target.mjs', 'dev-firebase.mjs', 'dev-account-core.mjs', 'dev-public-config.json', 'dev-stage.mjs',
  'vendor/firebase-sdk.mjs',
  './',
  'index.html',
  'styles.css',
  'game.js',
  'appearance.js',
  'account-session.mjs',
  'avatars.mjs',
  'engine.js',
  'journey.js',
  'journey-store.js',
  'cloud-config.js',
  'cloud-sync.js',
  'category-backgrounds.js',
  'progression-config.js',
  'celebrations.js',
  'icon.svg',
  'assets/bonus-gift-v1-320.png',
  'assets/gem-128.png',
  'assets/lock-gold-v1.png',
  'manifest.webmanifest',
  'seeds/manifest.json',
];
// A controlled page and its executable files stay on one installed release.
// Optional pictures remain independent presentation resources.
const CORE_URLS = new Set(STATIC_FILES.filter(file => /\.(?:html|css|m?js|json|webmanifest)$/.test(file))
  .map(file => new URL(file, APP_SCOPE).href));

function isAppURL(url) {
  return url.origin === APP_SCOPE.origin &&
    url.pathname.startsWith(APP_SCOPE.pathname);
}

function canCache(response) {
  return response.ok && response.type !== 'opaque' &&
    (!response.url || isAppURL(new URL(response.url)));
}

// Seeds and scenery rarely change between releases. Each is revalidated against
// the copy an earlier release cached, so an unchanged file is not downloaded again.
async function previousCaches() {
  const names = (await caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX) &&
    name !== CACHE_NAME && !name.endsWith('-installed'));
  return Promise.all(names.map((name) => caches.open(name)));
}
async function revalidate(url, previous) {
  let old;
  for (const earlier of previous) if ((old = await earlier.match(url))) break;
  const headers = {};
  const etag = old?.headers.get('etag'), modified = old?.headers.get('last-modified');
  if (etag) headers['If-None-Match'] = etag;
  else if (modified) headers['If-Modified-Since'] = modified;
  let response;
  try { response = await fetch(new Request(url, { cache: 'no-store', headers })); }
  catch (error) {
    // A dropped connection mid-update must not cost the player their offline copy.
    if (old) return old;
    throw error;
  }
  if (response.status === 304 && old) return old;
  // Only a file that is really gone is dropped; any other failure keeps the earlier copy.
  if (!response.ok && old && response.status !== 404 && response.status !== 410) return old;
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const previous = await previousCaches();
    await cache.addAll(STATIC_FILES.map((file) =>
      new Request(new URL(file, APP_SCOPE), { cache: 'reload' })));

    const response = await cache.match(MANIFEST_URL);
    const manifest = await response.json();
    if (manifest.version !== 2 || manifest.catalogGeneration !== 'replacement-v1' || !Array.isArray(manifest.seeds) || !manifest.seeds.length) {
      throw new Error('The WordSearch seed manifest is invalid.');
    }

    const seedURLs = new Set(), seedHashes = new Map();
    for (const seed of manifest.seeds) {
      // Every required entry belongs to this immutable replacement generation.
      if (typeof seed?.id !== 'string' || !/^WS2_[A-Za-z_]+_(?:Easy|Medium|Hard)_\d{6}$/.test(seed.id) ||
        seed.path !== `seeds/${seed.id}.json`) throw new Error('The offline library contains a retired or invalid identity.');
      seedURLs.add(new URL(seed.path, APP_SCOPE).href);
      if (!/^[a-f0-9]{64}$/.test(seed.contentSha256 || '')) throw new Error('Missing immutable seed hash.');
      seedHashes.set(new URL(seed.path, APP_SCOPE).href, seed.contentSha256);
    }
    // Do not publish a partial offline release: every required board must match
    // this manifest before the installed bundle replaces its predecessor.
    const missingSeeds = [];
    await Promise.all([...seedURLs].map(async (url) => {
      try {
        const response = await revalidate(url, previous);
        if (!canCache(response)) throw new Error(`HTTP ${response.status}`);
        if (!await matchesSeedHash(response, seedHashes.get(url))) throw new Error('Seed hash mismatch.');
        await cache.put(url, response);
      } catch {
        seedURLs.delete(url);
        missingSeeds.push(url);
      }
    }));
    if (missingSeeds.length) {
      throw new Error(`The replacement offline library is incomplete: ${missingSeeds.length} missing seed(s).`);
    }

    // Scenery is optional presentation: cache the home and category artwork when
    // available, without preventing a core game update after a transient image
    // failure. Gameplay falls back to the solid page background.
    await Promise.all(BACKGROUND_FILES.map(async (file) => {
      const url = new URL(file, APP_SCOPE).href;
      try {
        const image = await revalidate(url, previous);
        if (canCache(image)) await cache.put(url, image);
      } catch { /* Optional artwork can be fetched by cache-first later. */ }
    }));

    // A previous failed install may have left a partial cache. Only retain the
    // successfully installed shell and the seeds in this release's manifest.
    const ledger = { version: 1, cacheName: CACHE_NAME, files: {} };
    for (const url of CORE_URLS) {
      const response = await cache.match(url);
      if (!response || !canCache(response)) throw new Error('The installed game bundle is incomplete.');
      ledger.files[url] = await responseHash(response);
    }
    await cache.put(BUNDLE_METADATA_URL, ledgerResponse(ledger));
    const installedURLs = new Set([
      ...STATIC_FILES.map((file) => new URL(file, APP_SCOPE).href),
      ...seedURLs,
      ...BACKGROUND_FILES.map((file) => new URL(file, APP_SCOPE).href),
      BUNDLE_METADATA_URL,
    ]);
    await Promise.all((await cache.keys())
      .filter((request) => !installedURLs.has(request.url))
      .map((request) => cache.delete(request)));
    // Publish the matching shell, scripts and seed catalog together. Artwork is
    // independent of gameplay and stays in the runtime cache to avoid copying it.
    await caches.delete(INSTALLED_CACHE_NAME);
    const installed = await caches.open(INSTALLED_CACHE_NAME);
    for (const url of new Set([
      ...STATIC_FILES.map((file) => new URL(file, APP_SCOPE).href), ...seedURLs, BUNDLE_METADATA_URL,
    ])) {
      const response = await cache.match(url);
      if (response) await installed.put(url, response);
    }
    // Let an update wait until all pages using the previous worker close.
    // Installing can finish after play starts, especially in the Android app.
    // Taking over now would replace its offline bundle during a live round.
  })());
});

async function offlineBundleIsReady(event) {
  const bundle = await bundleLedger(event);
  if (!bundle) return false;
  const { ledger, installed, runtime } = bundle;
  const manifest = await verifiedLocalFile(installed, runtime, MANIFEST_URL, ledger.files[MANIFEST_URL], event);
  const catalog = manifest && await manifest.json();
  if (catalog?.version !== 2 || catalog.catalogGeneration !== 'replacement-v1' ||
      !Array.isArray(catalog.seeds) || !catalog.seeds.length) return false;
  const required = Object.entries(ledger.files).filter(([url]) => url !== MANIFEST_URL);
  for (const seed of catalog.seeds) {
    if (typeof seed?.id !== 'string' || seed.path !== 'seeds/' + seed.id + '.json' ||
        !/^[a-f0-9]{64}$/.test(seed.contentSha256)) return false;
    required.push([new URL(seed.path, APP_SCOPE).href, seed.contentSha256]);
  }
  // Bound simultaneous Cache API reads and digests on mobile devices.
  for (let offset = 0; offset < required.length; offset += 8) {
    const available = await Promise.all(required.slice(offset, offset + 8).map(async ([url, hash]) =>
      !!await verifiedLocalFile(installed, runtime, url, hash, event)));
    if (!available.every(Boolean)) return false;
  }
  return true;
}
self.addEventListener('message', event => {
  const port = event.ports[0];
  if (event.data?.type !== 'wordsearch-check-offline' || !port) return;
  event.waitUntil(offlineBundleIsReady(event).catch(() => false).then(ready => {
    port.postMessage({type:'wordsearch-offline-status', ready});
  }));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // No previous controlled page remains, so its caches can now be retired.
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME && name !== INSTALLED_CACHE_NAME)
      .map((name) => caches.delete(name)));
    // The parent hub worker may have cached old game requests before this
    // scope existed. Remove only retired Word Search URLs, never another game.
    for (const name of names.filter(name => name.startsWith('gomer-hub-'))) {
      const cache = await caches.open(name);
      await Promise.all((await cache.keys()).filter(request => {
        const url = new URL(request.url), path = url.pathname.slice(APP_SCOPE.pathname.length);
        return isAppURL(url) && (path.startsWith('seeds/') ||
          /^backgrounds\/(?:dog-breeds|pets)-/.test(path));
      }).map(request => cache.delete(request)));
    }
    // Existing uncontrolled pages may have loaded different HTML. Control starts
    // on their next navigation; never take over or reload a live first session.
  })());
});

// Only the game page receives the frozen shell. Other in-scope navigation must
// not replace it with a README, a JSON response, or a server error page.
function isShellPath(request) {
  const scopedPath = new URL(request.url).pathname.slice(APP_SCOPE.pathname.length);
  return scopedPath === '' || scopedPath === 'index.html';
}
function isShellResponse(request, response) {
  return isShellPath(request) && canCache(response) &&
    (response.headers.get('content-type') || '').startsWith('text/html');
}

// A weak signal must not keep the player waiting on a blank page.
const SEED_REPAIR_TIMEOUT_MS = 4000;
const NETWORK_TIMEOUT_MS = 4000;
function ledgerResponse(ledger) {
  return new Response(JSON.stringify(ledger), { headers: { 'content-type': 'application/json' } });
}
function validLedger(value) {
  return value?.version === 1 && value.cacheName === CACHE_NAME && value.files &&
    typeof value.files === 'object' && !Array.isArray(value.files) &&
    Object.keys(value.files).length === CORE_URLS.size &&
    [...CORE_URLS].every(url => /^[a-f0-9]{64}$/.test(value.files[url] || ''));
}
async function bundleLedger(event) {
  const installed = await caches.open(INSTALLED_CACHE_NAME), runtime = await caches.open(CACHE_NAME);
  const read = async cache => {
    try {
      const response = await cache.match(BUNDLE_METADATA_URL);
      const value = response && await response.json();
      return validLedger(value) ? value : null;
    } catch { return null; }
  };
  const [first, second] = await Promise.all([read(installed), read(runtime)]);
  // Disagreement is not authority to pick either release. A valid surviving
  // replica belongs to this exact worker namespace, never a waiting worker's.
  if (first && second && [...CORE_URLS].some(url => first.files[url] !== second.files[url])) return null;
  const ledger = first || second;
  if (!ledger) return null;
  if (!first) event.waitUntil(installed.put(BUNDLE_METADATA_URL, ledgerResponse(ledger)).catch(() => {}));
  if (!second) event.waitUntil(runtime.put(BUNDLE_METADATA_URL, ledgerResponse(ledger)).catch(() => {}));
  return { ledger, installed, runtime };
}
function coreURL(request) {
  const url = new URL(request.url);
  url.search = '';
  return CORE_URLS.has(url.href) ? url.href : null;
}
function unavailableCore() {
  return new Response('The saved Word Search files could not be verified. Reconnect and try again. An available app update may be needed. Saved progress has not been changed.',
    { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
function unavailablePage() {
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Word Search needs recovery</title><main style="max-width:32rem;margin:3rem auto;padding:1rem;font:18px/1.5 system-ui"><h1>Word Search could not open safely</h1><p>Reconnect and try again. If this continues, close other Word Search tabs and reopen to check for an app update. Retrying alone may not restore missing game files.</p><p>Your saved progress has not been changed.</p><p><a href="./">Try again</a></p></main></html>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
// A verified runtime copy can restore an evicted or truncated installed file offline.
async function verifiedLocalFile(installed, runtime, key, expected, event) {
  for (const cache of [installed, runtime]) {
    try {
      const response = await cache.match(key);
      if (response && canCache(response) && await matchesSeedHash(response, expected)) {
        if (cache === runtime) event.waitUntil(installed.put(key, response.clone()).catch(() => {}));
        return response;
      }
    } catch { /* Continue with the independent copy. */ }
  }
  return null;
}

async function bundleResource(request, event) {
  try {
    const url = coreURL(request), bundle = await bundleLedger(event);
    if (!url || !bundle) return unavailableCore();
    const { ledger, installed, runtime } = bundle, expected = ledger.files[url];
    const cached = await verifiedLocalFile(installed, runtime, url, expected, event);
    if (cached) return cached;
    const response = await fetchWithinDeadline(new Request(url), expected);
    if (!response) return unavailableCore();
    // A late or wrong-release reply never reaches these writes. Storage failure
    // cannot hold up a complete, verified response or change another generation.
    event.waitUntil(Promise.all([installed.put(url, response.clone()), runtime.put(url, response.clone())]).catch(() => {}));
    return response;
  } catch { return unavailableCore(); }
}
async function navigate(event) {
  const { request } = event;
  if (!isShellPath(request)) {
    const response = await fetchWithinDeadline(request);
    if (response && response.status < 500) return response;
  }
  // Do not serve new HTML while this worker still owns the installed scripts.
  // No per-client marker is required, so a corrupt marker cannot switch releases.
  const requestForShell = new Request(INDEX_URL);
  const shell = await bundleResource(requestForShell, event);
  return isShellResponse(requestForShell, shell) ? shell : unavailablePage();
}
async function responseHash(response) {
  const copy = response.clone();
  const body = await copy.arrayBuffer();
  const bytes = await crypto.subtle.digest('SHA-256', body);
  return [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, '0')).join('');
}
async function matchesSeedHash(response, expected) {
  return await responseHash(response) === expected;
}

async function replacementSeed(event) {
  const { request } = event;
  const installed = await caches.open(INSTALLED_CACHE_NAME);
  let manifest;
  try {
    const response = await bundleResource(new Request(MANIFEST_URL), event);
    manifest = response && await response.json();
  } catch { /* An unreadable catalog cannot authorize a seed fallback. */ }
  if (manifest?.version !== 2 || manifest.catalogGeneration !== 'replacement-v1' || !Array.isArray(manifest.seeds)) {
    return new Response('Replacement library not installed.', { status: 503 });
  }
  const entry = manifest.seeds.find(seed => typeof seed?.id === 'string' &&
    seed.path === `seeds/${seed.id}.json` && new URL(seed.path, APP_SCOPE).href === request.url);
  if (!entry || !/^WS2_[A-Za-z_]+_(?:Easy|Medium|Hard)_\d{6}$/.test(entry.id) || entry.path !== `seeds/${entry.id}.json`) {
    return new Response('Retired puzzle.', { status: 410 });
  }
  if (!/^[a-f0-9]{64}$/.test(entry.contentSha256 || '')) return new Response('Replacement puzzle unavailable.', { status: 503 });
  const runtime = await caches.open(CACHE_NAME);
  const cached = await verifiedLocalFile(installed, runtime, request, entry.contentSha256, event);
  if (cached) return cached;

  // Seeds are immutable. A verified installed copy needs no network request.
  // Only repair a missing/damaged copy, and bound both fetching and hashing its
  // body so a stalled connection cannot leave the round waiting indefinitely.
  const controller = new AbortController();
  let timer;
  try {
    const verified = (async () => {
      const response = await fetch(request, { cache: 'no-store', signal: controller.signal });
      return canCache(response) && await matchesSeedHash(response, entry.contentSha256) ? response : null;
    })().catch(() => null);
    const response = await Promise.race([
      verified,
      new Promise(resolve => {
        timer = setTimeout(() => { controller.abort(); resolve(null); }, SEED_REPAIR_TIMEOUT_MS);
      }),
    ]);
    if (response) {
      // Only a response verified before the deadline may schedule repair. Keep
      // the write alive separately: slow storage or quota failure must not hold
      // up this already verified round response.
      event.waitUntil(Promise.all([installed.put(request, response.clone()), runtime.put(request, response.clone())]).catch(() => {}));
      return response;
    }
    return new Response('Replacement puzzle unavailable.', { status: 503 });
  } finally { clearTimeout(timer); }
}

async function fetchWithinDeadline(request, expected = '') {
  const controller = new AbortController();
  const network = (async () => {
    const response = await fetch(request, { cache: 'no-store', signal: controller.signal });
    // The same deadline covers headers, complete body, and any required hash.
    if (expected) return canCache(response) && await matchesSeedHash(response, expected) ? response : null;
    if (canCache(response)) await response.clone().arrayBuffer();
    return response;
  })().catch(() => null);
  let timer;
  try {
    return await Promise.race([network, new Promise(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve(null); }, NETWORK_TIMEOUT_MS);
    })]);
  } finally { clearTimeout(timer); }
}
async function networkFirst(request, event) {
  const cache = await caches.open(CACHE_NAME);
  try {
    // Mutable noncore resources retain bounded network-first behavior.
    const response = await fetchWithinDeadline(request);
    // Only the timely winner may change caches. Even a fetch that ignores abort
    // cannot publish a late success or remove a copy already used as fallback.
    if (!response) return await cache.match(request) || Response.error();
    // A temporary server failure is no reason to discard a working local file.
    // Real removals still pass through below so they cannot return offline later.
    if (response.status >= 500) return await cache.match(request) || response;
    if (canCache(response)) {
      // Storage latency or quota failure must not delay a ready script. Keep
      // this write alive independently of the response sent to the page.
      event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
    } else if (response.status === 404 || response.status === 410) {
      // Removed mutable resources must not return on the next offline load.
      await cache.delete(request).catch(() => {});
      const installed = await caches.open(INSTALLED_CACHE_NAME);
      await installed.delete(request).catch(() => {});
    }
    return response;
  } catch {
    return await cache.match(request) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (canCache(response)) await cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !isAppURL(url)) return;

  // These private cache records are not network-refreshable app resources.
  if (url.pathname === new URL(BUNDLE_METADATA_URL).pathname) {
    event.respondWith(new Response('Not found.', { status: 404 }));
    return;
  }

  const scopedPath = url.pathname.slice(APP_SCOPE.pathname.length);
  if (scopedPath.startsWith('seeds/') && scopedPath !== 'seeds/manifest.json') {
    event.respondWith(replacementSeed(event));
    return;
  }
  if (url.pathname === new URL('icon.svg', APP_SCOPE).pathname ||
    url.pathname === new URL('assets/bonus-gift-v1-320.png', APP_SCOPE).pathname ||
    url.pathname === new URL('assets/gem-128.png', APP_SCOPE).pathname ||
    url.pathname === new URL('assets/lock-gold-v1.png', APP_SCOPE).pathname ||
    (!url.search && BACKGROUND_PATH.test(scopedPath))) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (request.mode === 'navigate' && isShellPath(request)) {
    event.respondWith(navigate(event));
  } else if (coreURL(request)) {
    event.respondWith(bundleResource(request, event));
  } else if (request.mode === 'navigate') {
    event.respondWith(navigate(event));
  } else if (/\.(?:html|css|m?js|json|webmanifest)$/.test(url.pathname)) {
    event.respondWith(networkFirst(request, event));
  }
});
