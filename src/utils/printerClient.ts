/**
 * One printer client, two backends — picked by detectTransport().
 *
 *   webble  → WebBleTransport (browser talks BLE directly; phone / Chrome)
 *   bridge  → fichero-bridge/bridge.py over HTTP (desktop / LAN box)
 *
 * The Studio only talks to this module: getPrinterStatus(), sendPages(), cancel().
 */

import { WebBleTransport, type WebBlePrinterInfo } from './webBleTransport';
import {
  detectTransport,
  normalizeBridgeUrl,
  rememberTransport,
  type TransportChoice,
} from './transport';

export interface PrinterStatusInfo {
  online: boolean;
  battery: number | null;
  model: string | null;
  version: string | null;
  serial: string | null;
  density: number | null;
  speed: number | null;
  shutTimeMin: number | null;
  /** For the UI: which backend answered. */
  transport: 'webble' | 'bridge';
  lastError: string | null;
}

const EMPTY_STATUS: PrinterStatusInfo = {
  online: false,
  battery: null,
  model: null,
  version: null,
  serial: null,
  density: null,
  speed: null,
  shutTimeMin: null,
  transport: 'bridge',
  lastError: null,
};

export class PrinterClient {
  private webble = new WebBleTransport();
  private choice: TransportChoice | null = null;

  /** Re-run platform detection (also called on boot). */
  async detect(): Promise<TransportChoice> {
    this.choice = await detectTransport();
    return this.choice;
  }

  getChoice(): TransportChoice | null {
    return this.choice;
  }

  getTransportKind(): 'webble' | 'bridge' {
    return this.choice?.kind ?? 'bridge';
  }

  /** Persist an explicit user choice (e.g. "use bridge" / "use Web Bluetooth"). */
  setChoice(kind: 'webble' | 'bridge', bridgeUrl?: string): TransportChoice {
    const url = normalizeBridgeUrl(bridgeUrl ?? this.choice?.bridgeUrl ?? '');
    this.choice = { kind, bridgeUrl: kind === 'bridge' ? url : '', reason: 'user preference' };
    rememberTransport(this.choice);
    return this.choice;
  }

  isWebBleSupported(): boolean {
    return this.webble.isSupported();
  }

  isWebBleConnected(): boolean {
    return this.webble.isConnected();
  }

  /** Ask the browser to pick a printer and connect (Web Bluetooth only). */
  async connectWebBle(): Promise<void> {
    await this.webble.connect();
  }

  async disconnectWebBle(): Promise<void> {
    await this.webble.disconnect();
  }

  /** Unified status for the UI pill. Pass `bridgeUrl` to override the stored choice. */
  async status(bridgeUrl?: string): Promise<PrinterStatusInfo> {
    if (!this.choice) await this.detect();
    if (this.choice?.kind === 'webble') {
      const info: WebBlePrinterInfo = await this.webble.readInfo();
      return {
        ...EMPTY_STATUS,
        ...info,
        transport: 'webble',
        lastError: info.online ? null : 'Printer not connected (tap Connect).',
      };
    }
    const base = normalizeBridgeUrl(bridgeUrl ?? this.choice?.bridgeUrl ?? '');
    if (!base) {
      return { ...EMPTY_STATUS, transport: 'bridge', lastError: 'No bridge URL configured.' };
    }
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 3000);
      const resp = await fetch(`${base}/api/printer`, { signal: ctl.signal });
      clearTimeout(t);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      return {
        online: Boolean(data.online),
        battery: typeof data.battery === 'number' ? data.battery : null,
        model: data.model ?? null,
        version: data.version ?? data.firmware ?? null,
        serial: data.serial ?? data.sn ?? null,
        density: typeof data.density === 'number' ? data.density : null,
        speed: typeof data.speed === 'number' ? data.speed : null,
        shutTimeMin: typeof data.shutTimeMin === 'number' ? data.shutTimeMin : null,
        transport: 'bridge',
        lastError: data.error ?? null,
      };
    } catch (e) {
      return {
        ...EMPTY_STATUS,
        transport: 'bridge',
        lastError: e instanceof Error ? e.message : 'Bridge unreachable',
      };
    }
  }

  /** Send raw 1-bit pages (base64 bitmap, wBytes, height) to whichever backend is active.
   *  `density` is the head burn level (0..5) for the bridge; omitted leaves the
   *  printer's register alone. Web Bluetooth has no density packet here. */
  async sendPages(
    pages: Array<[string, number, number]>,
    copies = 1,
    density?: number
  ): Promise<{ ok: boolean; pages: number; error: string }> {
    if (!this.choice) await this.detect();
    if (this.choice?.kind === 'webble') {
      return this.webble.printPages(pages, copies);
    }
    const base = normalizeBridgeUrl(this.choice?.bridgeUrl || '');
    if (!base) return { ok: false, pages: 0, error: 'No bridge URL configured.' };
    try {
      const resp = await fetch(`${base}/print-pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pages, copies, density }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      return {
        ok: Boolean(data.ok),
        pages: Number(data.pages) || 0,
        error: data.error ?? '',
      };
    } catch (e) {
      return { ok: false, pages: 0, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async cancel(): Promise<{ ok: boolean; error: string }> {
    if (!this.choice) await this.detect();
    if (this.choice?.kind === 'webble') {
      // Web Bluetooth has no cancel endpoint; the stop command is best-effort.
      return { ok: false, error: 'Cancel is not supported over Web Bluetooth.' };
    }
    const base = normalizeBridgeUrl(this.choice?.bridgeUrl || '');
    if (!base) return { ok: false, error: 'No bridge URL configured.' };
    try {
      const resp = await fetch(`${base}/api/cancel`, { method: 'POST' });
      const data = await resp.json();
      return { ok: Boolean(data.ok), error: data.error ?? '' };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}

/** Shared instance. */
export const printerClient = new PrinterClient();
