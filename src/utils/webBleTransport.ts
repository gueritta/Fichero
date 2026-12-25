/**
 * Web Bluetooth transport for the FICHERO_6181.
 *
 * The wire protocol is the one verified in `ble-web/index.html` + NOTES.md:
 *   service 0000ff00-…: ff01 notify (replies/ack), ff02 write (data),
 *                       ff03 notify (credit + MTU)
 *   wakeup 00 x12 | enable 10 FF FE 01 | GS v 0 raster | feed 1B 4A 50 |
 *   stop 10 FF FE 45 (ack = first byte 0xAA or "OK")
 *   credit-gated chunked writes (credit from ff03 01 xx, MTU from 02 lo hi)
 *
 * No GS v 0 header is expected in the bitmap passed to printPages — this class
 * builds it, like bridge.py does.
 */

export const WEB_BLE_ERROR = {
  NOT_SUPPORTED: 'Web Bluetooth is not available in this browser.',
  NOT_CONNECTED: 'No printer connected. Tap Connect to pick the FICHERO device.',
  NO_DEVICE: 'No FICHERO device was chosen.',
} as const;

const SERVICE = '0000ff00-0000-1000-8000-00805f9b34fb';
const FF01 = '0000ff01-0000-1000-8000-00805f9b34fb';
const FF02 = '0000ff02-0000-1000-8000-00805f9b34fb';
const FF03 = '0000ff03-0000-1000-8000-00805f9b34fb';
const CHUNK_MAX = 180;
const MTU_DEFAULT = 20;

export interface WebBlePrinterInfo {
  online: boolean;
  battery: number | null;
  model: string | null;
  version: string | null;
  serial: string | null;
}

// Minimal structural types for the Web Bluetooth API (not in default TS DOM lib).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBluetooth = any;

export class WebBleTransport {
  private device: AnyBluetooth = null;
  private server: AnyBluetooth = null;
  private writeChar: AnyBluetooth = null;
  private notify1: AnyBluetooth = null;
  private notify3: AnyBluetooth = null;

  private credit = 0;
  private mtu: number = MTU_DEFAULT;
  private replyBuf: number[] = [];
  private waiters: Array<() => void> = [];
  private discarded = false;
  private connected = false;

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  isConnected(): boolean {
    return this.connected;
  }

  /** Prompt the user to pick a print device, connect, and subscribe. */
  async connect(): Promise<void> {
    if (!this.isSupported()) throw new Error(WEB_BLE_ERROR.NOT_SUPPORTED);
    const bt = (navigator as unknown as { bluetooth: AnyBluetooth }).bluetooth;

    // Prefer the 0000ff00 service; fall back to any device so a noisy scan
    // still lets the user choose the FICHERO by name.
    this.device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: [SERVICE],
    }).catch(async () => {
      return bt.requestDevice({
        filters: [{ namePrefix: 'FICHERO' }],
        optionalServices: [SERVICE],
      });
    });

    this.device.addEventListener('gattserverdisconnected', () => {
      this.connected = false;
    });

    this.server = await this.device.gatt.connect();
    const svc = await this.server.getPrimaryService(SERVICE);
    this.writeChar = await svc.getCharacteristic(FF02);
    this.notify1 = await svc.getCharacteristic(FF01);
    this.notify3 = await svc.getCharacteristic(FF03);

    this.connected = true;
    this.credit = 0;
    this.mtu = MTU_DEFAULT;
    this.replyBuf = [];
    this.discarded = false;

    await this.notify1.startNotifications();
    await this.notify3.startNotifications();

    this.notify1.addEventListener('characteristicvaluechanged', (e: AnyBluetooth) => {
      const b = this.bytesOf(e.target.value);
      for (const x of b) this.replyBuf.push(x);
      this.ingestReport(b);
    });
    this.notify3.addEventListener('characteristicvaluechanged', (e: AnyBluetooth) => {
      const b = this.bytesOf(e.target.value);
      if (b[0] === 0x01) {
        this.credit += b[1] || 0;
        this.wakeWaiters();
      } else if (b[0] === 0x02 && b.length >= 3) {
        this.mtu = b[1] | (b[2] << 8);
        this.wakeWaiters();
      }
    });
  }

  async disconnect(): Promise<void> {
    try {
      if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    } catch {
      // ignore
    }
    this.connected = false;
  }

  // ---- helpers ---------------------------------------------------------

  private bytesOf(value: AnyBluetooth): number[] {
    const dv: DataView = value;
    return Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
  }

  private wakeWaiters(): void {
    const ws = this.waiters.splice(0);
    for (const fn of ws) fn();
  }

  private async waitCredit(timeoutMs = 3000): Promise<void> {
    if (this.credit > 0) {
      this.credit--;
      return;
    }
    await new Promise<void>((resolve) => {
      let done = false;
      const t = setTimeout(() => {
        if (!done) {
          done = true;
          resolve();
        }
      }, timeoutMs);
      this.waiters.push(() => {
        if (done) return;
        done = true;
        clearTimeout(t);
        if (this.credit > 0) this.credit--;
        resolve();
      });
    });
  }

  /** A hung GATT write has no timeout of its own (see ble-web). */
  private writePart(part: Uint8Array, timeoutMs = 4000): Promise<void> {
    return Promise.race([
      this.writeChar.writeValueWithoutResponse(part),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  private async writeBytes(data: Uint8Array, useCredit = false): Promise<void> {
    const size = Math.max(1, Math.min(this.mtu - 3, CHUNK_MAX));
    for (let i = 0; i < data.length; i += size) {
      if (this.discarded) throw new Error('Printer is discarding data (FF 10) — aborting.');
      if (useCredit) await this.waitCredit();
      await this.writePart(data.subarray(i, i + size));
      if (i % (size * 20) === 0) await new Promise((r) => setTimeout(r, 5));
    }
  }

  private ingestReport(data: number[]): void {
    for (let i = 0; i + 1 < data.length; i++) {
      if (data[i] === 0xff && data[i + 1] === 0x10) {
        this.discarded = true;
        break;
      }
    }
  }

  // ---- protocol --------------------------------------------------------

  private async query(cmd: number[], timeoutMs = 1200): Promise<number[]> {
    this.replyBuf = [];
    await this.writeBytes(new Uint8Array(cmd));
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.replyBuf.length > 0) break;
      await new Promise((r) => setTimeout(r, 30));
    }
    const out = this.replyBuf.slice();
    this.replyBuf = [];
    return out;
  }

  async readInfo(): Promise<WebBlePrinterInfo> {
    if (!this.isConnected()) return { online: false, battery: null, model: null, version: null, serial: null };
    try {
      const model = await this.query([0x10, 0xff, 0x20, 0xf0]);
      const version = await this.query([0x10, 0xff, 0x20, 0xf1]);
      const serial = await this.query([0x10, 0xff, 0x20, 0xf2]);
      const battery = await this.query([0x10, 0xff, 0x50, 0xf1]);
      return {
        online: true,
        model: this.ascii(model) || null,
        version: this.ascii(version) || null,
        serial: this.ascii(serial) || null,
        battery: battery.length >= 2 ? ((battery[0] << 8) | battery[1]) : null,
      };
    } catch {
      return { online: false, battery: null, model: null, version: null, serial: null };
    }
  }

  private ascii(bytes: number[]): string {
    return bytes.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '')).join('').trim();
  }

  /** pages: [base64(raw_bitmap), wBytes, height]; builds the GS v 0 header. */
  async printPages(pages: Array<[string, number, number]>, copies = 1): Promise<{ ok: boolean; pages: number; error: string }> {
    if (!this.isConnected()) return { ok: false, pages: 0, error: WEB_BLE_ERROR.NOT_CONNECTED };
    try {
      const decoded = pages.map(([b64, w, h]) => ({
        bitmap: this.b64ToBytes(b64),
        wBytes: w,
        height: h,
      }));
      for (const p of decoded) {
        if (p.wBytes <= 0 || p.height <= 0) throw new Error('bad raster geometry');
        if (p.bitmap.length < p.wBytes * p.height) throw new Error('raster is short');
      }

      let okAll = true;
      for (let c = 0; c < Math.max(1, copies); c++) {
        for (const p of decoded) {
          const header = new Uint8Array([
            0x1d, 0x76, 0x30, 0x00,
            p.wBytes & 0xff, (p.wBytes >> 8) & 0xff,
            p.height & 0xff, (p.height >> 8) & 0xff,
          ]);
          const job = new Uint8Array(header.length + p.bitmap.length);
          job.set(header, 0);
          job.set(p.bitmap, header.length);

          this.discarded = false;
          this.replyBuf = [];
          await this.writeBytes(new Uint8Array(12));            // wakeup
          await new Promise((r) => setTimeout(r, 150));
          await this.writeBytes(new Uint8Array([0x10, 0xff, 0xfe, 0x01])); // enable
          await new Promise((r) => setTimeout(r, 150));
          await this.writeBytes(job, true);                      // credit-gated raster
          await new Promise((r) => setTimeout(r, 300));
          await this.writeBytes(new Uint8Array([0x1b, 0x4a, 0x50])); // feed
          await new Promise((r) => setTimeout(r, 150));
          await this.writeBytes(new Uint8Array([0x10, 0xff, 0xfe, 0x45])); // stop
          await new Promise((r) => setTimeout(r, 600));

          if (!this.completionOk()) okAll = false;
          if (this.discarded) okAll = false;
        }
      }
      return { ok: okAll, pages: decoded.length * Math.max(1, copies), error: okAll ? '' : 'printer did not ack (no AA/OK)' };
    } catch (e) {
      return { ok: false, pages: 0, error: e instanceof Error ? e.message : String(e) };
    }
  }

  /** SDK filter: first byte 0xAA, or the text "OK" somewhere in the buffer. */
  private completionOk(): boolean {
    const b = this.replyBuf;
    if (b.length && b[0] === 0xaa) return true;
    for (let i = 0; i + 1 < b.length; i++) if (b[i] === 0xaa && b[i + 1] !== 0x00) return true;
    for (let i = 0; i + 1 < b.length; i++) if (b[i] === 0x4f && b[i + 1] === 0x4b) return true;
    return false;
  }

  private b64ToBytes(b64: string): Uint8Array {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
}
