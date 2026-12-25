# fichero-studio — upstream `gueritta/Fichero` + our bridge integration

This is the upstream **"Fichero Studio"** (React 19 + TS + Fabric 7 + Vite) with the
Phase-0/1 integration from `../audit/plan-integrate-upstream-fichero.md` applied, so its
print path talks to **our** `fichero-bridge/bridge.py` (the only place the BLE protocol lives).

**Connection is platform-adaptive** (`src/utils/transport.ts`):
- **Phone / Chrome** → Web Bluetooth (`navigator.bluetooth`), no companion needed.
- **Desktop / any browser without Web Bluetooth** → HTTP bridge (`http://<host>:8096`).
- Auto-detected on boot (bridge reachable → bridge; else Web Bluetooth if present);
  the Printer modal lets you switch explicitly.

Run on the phone (proot has node 24 / npm 11):

```sh
cd fichero-studio
npm install --legacy-peer-deps     # bun lock → npm needs the flag (esbuild peer)
npm run dev                        # tsx server.ts → http://<phone>:3000
# or: npm run build && NODE_ENV=production npm start
```

Then set the Studio's **Printer Bridge URL** (Printer modal) to the LAN address of the box
running `fichero-bridge/bridge.py` (default port 8096) — the bridge is what owns the BLE radio.

## What we changed vs upstream (`00b3b76`)

| File | Change |
|---|---|
| `src/components/PrintReviewModal.tsx` | `handleSendToBridge` now renders the 1-bit raster **client-side** and POSTs `{pages: [[base64(raw_bitmap), wBytes, height], …], copies: 1}` via `printerClient.sendPages` — with the 8-byte `GS v 0` header **stripped** (`encodeGsV0().bytes.slice(8)`); the transport builds the header itself. Covers single / N-up / counter (stamped per copy) / divide tiles. Added `bytesToBase64` + a `wBytes`/`height` guard. |
| `src/utils/transport.ts` **(new)** | Platform auto-detect: Web Bluetooth vs HTTP bridge (probe `/health`, honour user pref) + `normalizeBridgeUrl`. |
| `src/utils/webBleTransport.ts` **(new)** | Web Bluetooth transport — faithful port of `ble-web/index.html` (ff01/ff02/ff03, credit/MTU, GS v 0, stop ack). |
| `src/utils/printerClient.ts` **(new)** | One client over both backends: `detect()`, `status()`, `sendPages()`, `cancel()`; `setChoice('webble'|'bridge')`. |
| `src/components/PrinterInfoModal.tsx` | Connection picker (Web Bluetooth vs HTTP bridge), Connect (Web Bluetooth) button, bridge URL field. |
| `src/App.tsx` | Auto-detect on boot; polling via `printerClient.status()`; `shutTimeMin` mapping; server-hydrated scenes go through `ensureElementIds`. |
| `src/components/PrinterInfoModal.tsx` | bridge URL placeholder → `http://127.0.0.1:8096` (our bridge default). |

Bridge side (in `../fichero-bridge/bridge.py`):

| Change | Contract |
|---|---|
| `GET /api/printer` | `/status` + `density` (from `10 FF 70` info), `shutTimeMin` (`10 FF 13`), `speed` (null — speed-get has no reply on this firmware) |
| `POST /api/cancel` | feed-cut + stop, drains the stop ack (`0xAA`/`OK`) |
| CORS | `Access-Control-Allow-Origin: *` + `OPTIONS` preflight (Studio is a different origin) |

## Verified on the phone (2026-12-25)

- `python3 fichero-bridge/test_bridge.py` → all tests passed (incl. `test_printer_info_and_cancel`)
- `python3 fichero-bridge/test_http.py` → `/status`, `/api/printer` (density 20, shutTimeMin 20),
  `/api/cancel`, `/print-pages` all ok
- `npx tsc --noEmit` → clean; `npx vite build` → built
- `npx tsx server.ts` → `/` 200, `/api/scene` 200
- studio-shaped `/print-pages` payload (16×25 mm → 527×824 dots, wBytes 66) → bridge `ok:true`,
  GS v 0 header `1d 76 30 00 42 00 38 03` = wBytes 66 / height 824

## Phone note (BLE)

The Android proot has no HCI/BlueZ, so `bridge.py` itself cannot run on this phone — the bridge
stays on a Mac/Linux box (or Pi) on the LAN. The phone's browser (Chrome) can do Web Bluetooth
(`../ble-web/` is the proven path); a Web Bluetooth transport for the Studio would be a follow-up.
