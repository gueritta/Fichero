/**
 * Platform-adaptive printer connection (Fichero Studio).
 *
 * The 6181 can be driven two ways:
 *   1. Web Bluetooth  — the browser's navigator.bluetooth talks to the printer
 *                       directly. Works on the phone (Chrome/Android), no
 *                       companion service needed.
 *   2. HTTP bridge    — fichero-bridge/bridge.py on a Mac/Linux/Pi with a real
 *                       Bluetooth stack (bleak), reached over LAN. Used on desktop
 *                       or on phones whose browser lacks Web Bluetooth.
 *
 * `detectTransport()` picks whichever is actually available; the result is
 * persisted so a user who explicitly chose a bridge keeps it.
 */

export type TransportKind = 'webble' | 'bridge';

export const BRIDGE_URL_KEY = 'fichero_studio_bridge_url_v1';
export const TRANSPORT_PREF_KEY = 'fichero_studio_transport_pref_v1';

export interface TransportChoice {
  kind: TransportKind;
  /** The normalised bridge URL (empty for webble). */
  bridgeUrl: string;
  /** Why this transport was picked (for the UI/log). */
  reason: string;
}

export function normalizeBridgeUrl(raw: string): string {
  const s = String(raw || '').trim().replace(/\/$/, '');
  return s && !/^https?:\/\//i.test(s) ? `http://${s}` : s;
}

function storedBridgeUrl(): string {
  try {
    return normalizeBridgeUrl(localStorage.getItem(BRIDGE_URL_KEY) || '');
  } catch {
    return '';
  }
}

function storedPref(): TransportKind | null {
  try {
    const v = localStorage.getItem(TRANSPORT_PREF_KEY);
    return v === 'webble' || v === 'bridge' ? v : null;
  } catch {
    return null;
  }
}

export function hasWebBluetooth(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

/** Is the bridge actually reachable? (quick /health probe; never throws). */
export async function probeBridge(bridgeUrl: string, timeoutMs = 1200): Promise<boolean> {
  const base = normalizeBridgeUrl(bridgeUrl);
  if (!base) return false;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch(`${base}/health`, { signal: ctl.signal });
    clearTimeout(t);
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Decide where print traffic should go.
 *
 * Rules (in order):
 *  1. An explicit user preference wins, if it is still usable
 *     (pref=bridge → there must be a URL; pref=webble → the API must exist).
 *  2. A configured bridge URL that answers /health → bridge.
 *  3. navigator.bluetooth exists → webble (the phone, no companion needed).
 *  4. Configured bridge URL (unreachable right now) → bridge (the caller will
 *     surface "offline" rather than silently switching backends).
 *  5. Nothing usable → webble-less fallback: 'bridge' with an empty URL so the
 *     UI shows "Printer bridge offline".
 */
export async function detectTransport(): Promise<TransportChoice> {
  const webble = hasWebBluetooth();
  const url = storedBridgeUrl();
  const pref = storedPref();

  if (pref === 'webble' && webble) {
    return { kind: 'webble', bridgeUrl: '', reason: 'preference: Web Bluetooth' };
  }
  if (pref === 'bridge' && url) {
    return { kind: 'bridge', bridgeUrl: url, reason: 'preference: HTTP bridge' };
  }
  if (url) {
    const alive = await probeBridge(url);
    if (alive) return { kind: 'bridge', bridgeUrl: url, reason: 'bridge reachable' };
  }
  if (webble) {
    return { kind: 'webble', bridgeUrl: '', reason: 'Web Bluetooth available (no bridge needed)' };
  }
  if (url) {
    return { kind: 'bridge', bridgeUrl: url, reason: 'bridge configured (offline)' };
  }
  return { kind: 'bridge', bridgeUrl: '', reason: 'no transport available' };
}

export function rememberTransport(choice: TransportChoice): void {
  try {
    localStorage.setItem(TRANSPORT_PREF_KEY, choice.kind);
    if (choice.kind === 'bridge' && choice.bridgeUrl) {
      localStorage.setItem(BRIDGE_URL_KEY, choice.bridgeUrl);
    }
  } catch {
    // ignore storage failures
  }
}

/** Reset the auto-detect preference (call from a "Detect again" button). */
export function clearTransportPreference(): void {
  try {
    localStorage.removeItem(TRANSPORT_PREF_KEY);
  } catch {
    // ignore
  }
}
