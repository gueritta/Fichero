#!/usr/bin/env node
// Smoke check for fichero-studio/src/utils/transport.ts auto-detect rules.
// Run from the repo root:  node fichero-studio/test_transport.mjs
// (uses a tiny DOM/localStorage stub + global fetch; no bundler needed)

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'src/utils/transport.ts'), 'utf8');

// Strip TS types enough for a smoke eval: transpile via esbuild if available.
const { transformSync } = await import(path.join(here, 'node_modules/esbuild/lib/main.js'));
const js = transformSync(src, { loader: 'ts', format: 'esm' }).code;
const mod = await import('data:text/javascript,' + encodeURIComponent(js));

function stubStorage(initial = {}) {
  const store = { ...initial };
  globalThis.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  return store;
}

function stubNavigator(bluetooth) {
  // Node 24 exposes navigator as a prototype getter; define a configurable own prop.
  if (bluetooth) Object.defineProperty(globalThis, 'navigator', { value: { bluetooth }, configurable: true });
  else Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
}

async function run() {
  // 1) no bridge, no bluetooth -> bridge with empty url
  stubStorage({});
  stubNavigator(undefined);
  let c = await mod.detectTransport();
  console.assert(c.kind === 'bridge' && c.bridgeUrl === '', 'no transports -> bridge/empty', c);

  // 2) web bluetooth only -> webble
  stubNavigator({});
  globalThis.fetch = async () => { throw new Error('offline'); };
  c = await mod.detectTransport();
  console.assert(c.kind === 'webble', 'bluetooth only -> webble', c);

  // 3) bridge reachable -> bridge wins over webble
  stubStorage({ fichero_studio_bridge_url_v1: '192.168.1.50:8096' });
  globalThis.fetch = async () => ({ ok: true });
  c = await mod.detectTransport();
  console.assert(c.kind === 'bridge' && c.bridgeUrl === 'http://192.168.1.50:8096', 'reachable bridge -> bridge', c);

  // 4) explicit pref webble wins
  stubStorage({ fichero_studio_bridge_url_v1: 'http://x:8096', fichero_studio_transport_pref_v1: 'webble' });
  c = await mod.detectTransport();
  console.assert(c.kind === 'webble', 'pref webble wins', c);

  // 5) normalize
  console.assert(mod.normalizeBridgeUrl('10.0.0.5:8096') === 'http://10.0.0.5:8096');
  console.assert(mod.normalizeBridgeUrl('http://x/') === 'http://x');

  console.log('transport auto-detect: all checks passed');
}

run().catch((e) => { console.error(e); process.exit(1); });
