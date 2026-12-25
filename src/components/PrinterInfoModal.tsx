import React, { useState } from 'react';
import { X, RefreshCw } from 'lucide-react';
import type { PrinterStatus } from '../types/studio';

interface PrinterInfoModalProps {
  open: boolean;
  status: PrinterStatus;
  onClose: () => void;
  onSaveBridgeUrl: (url: string) => void;
  onSaveThreshold: (pct: number) => void;
  onPollNow: () => void;
  /** Which backend the auto-detect picked (webble = phone, bridge = LAN box). */
  transportKind?: 'webble' | 'bridge';
  webBleSupported?: boolean;
  webBleConnected?: boolean;
  onConnectWebBle?: () => void;
  onUseWebBle?: () => void;
  onUseBridge?: () => void;
}

export const PrinterInfoModal: React.FC<PrinterInfoModalProps> = ({
  open,
  status,
  onClose,
  onSaveBridgeUrl,
  onSaveThreshold,
  onPollNow,
  transportKind = 'bridge',
  webBleSupported = false,
  webBleConnected = false,
  onConnectWebBle,
  onUseWebBle,
  onUseBridge,
}) => {
  const [urlDraft, setUrlDraft] = useState(status.bridgeUrl);

  if (!open) return null;

  // Build SVG sparkline points for session battery history
  const hist = status.batteryHistory;
  const sparkPath =
    hist.length > 1
      ? hist
          .map((p, i) => {
            const x = (i / (hist.length - 1)) * 220;
            const y = 44 - (Math.max(0, Math.min(100, p.pct)) / 100) * 38;
            return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 md:p-4" onClick={onClose}>
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl md:rounded-xl bg-[#17181c] border border-[#2f333d] shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#292c34]">
          <div>
            <h2 className="text-[15px] font-semibold text-[#eceef2]">Printer Connection</h2>
            <p className="text-[11px] text-[#98a0ae]">
              {status.connected
                ? transportKind === 'webble'
                  ? 'Connected over Web Bluetooth (this device)'
                  : 'Connected to hardware bridge'
                : 'Offline · local PNG / GS v 0 export ready'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#98a0ae] hover:text-white hover:bg-[#262932]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3 rounded-lg bg-[#111214] border border-[#292c34] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#98a0ae]">Connection</span>
              <span className="text-[11px] font-mono text-[#eceef2]">
                {transportKind === 'webble' ? 'Web Bluetooth' : 'HTTP bridge'}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onUseWebBle}
                disabled={!webBleSupported}
                className={`flex-1 px-2 py-1.5 rounded text-[11px] ${
                  transportKind === 'webble'
                    ? 'bg-[#e85d2a] text-white'
                    : 'bg-[#262932] text-[#eceef2] hover:bg-[#323642]'
                } disabled:opacity-40`}
              >
                Web Bluetooth
              </button>
              <button
                type="button"
                onClick={onUseBridge}
                className={`flex-1 px-2 py-1.5 rounded text-[11px] ${
                  transportKind === 'bridge'
                    ? 'bg-[#e85d2a] text-white'
                    : 'bg-[#262932] text-[#eceef2] hover:bg-[#323642]'
                }`}
              >
                HTTP bridge
              </button>
            </div>
            {!webBleSupported && (
              <p className="text-[10px] text-[#7f8796]">
                This browser has no Web Bluetooth (use Chrome/Android, or the HTTP bridge).
              </p>
            )}
            {transportKind === 'webble' && (
              <button
                type="button"
                onClick={onConnectWebBle}
                className="w-full px-2 py-1.5 rounded bg-[#262932] hover:bg-[#323642] text-[11px] text-[#eceef2]"
              >
                {webBleConnected ? 'Re-pick printer…' : 'Connect printer…'}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] text-[#98a0ae] block">Local bridge URL</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="http://127.0.0.1:8096"
                className="studio-input font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={() => onSaveBridgeUrl(urlDraft.trim())}
                className="px-3 py-1.5 rounded-md bg-[#262932] hover:bg-[#323642] text-[12px] text-[#eceef2] whitespace-nowrap shrink-0"
              >
                Save
              </button>
            </div>
            <p className="text-[11px] text-[#7f8796]">
              Polls <span className="font-mono">/api/printer</span> for battery, firmware, serial, and print dispatch.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-3 border-t border-[#292c34] text-[12px]">
            <div>
              <div className="text-[10px] text-[#7f8796]">Model</div>
              <div className="font-mono text-[#eceef2]">{status.model || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#7f8796]">Firmware</div>
              <div className="font-mono text-[#eceef2]">{status.firmware || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#7f8796]">Serial</div>
              <div className="font-mono text-[#eceef2]">{status.serial || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#7f8796]">Battery</div>
              <div className="font-mono tabular-nums text-[#eceef2]">
                {status.batteryPct !== null ? `${status.batteryPct}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#7f8796]">Device density / speed</div>
              <div className="font-mono tabular-nums text-[#eceef2]">
                {status.density ?? '—'} / {status.speed ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#7f8796]">Auto shut-off</div>
              <div className="font-mono tabular-nums text-[#eceef2]">
                {status.shutTimeMin !== null ? `${status.shutTimeMin} min` : '—'}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-[#292c34]">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#98a0ae]">Low-battery pre-print warning</span>
              <span className="font-mono tabular-nums text-[#eceef2]">{status.lowBatteryThreshold}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={50}
              step={5}
              value={status.lowBatteryThreshold}
              onChange={(e) => onSaveThreshold(Number(e.target.value))}
              className="w-full studio-slider"
            />
          </div>

          <div className="pt-3 border-t border-[#292c34]">
            <div className="flex items-center justify-between text-[11px] text-[#98a0ae] mb-1.5">
              <span>Session battery history</span>
              <span className="font-mono tabular-nums">{hist.length} samples</span>
            </div>
            <div className="h-[52px] rounded-md bg-[#111214] border border-[#292c34] flex items-center justify-center">
              {sparkPath ? (
                <svg viewBox="0 0 220 48" className="w-full h-full px-2">
                  <path d={sparkPath} fill="none" stroke="#e85d2a" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
              ) : (
                <span className="text-[11px] text-[#7f8796]">No bridge samples recorded yet</span>
              )}
            </div>
          </div>

          {status.lastError && (
            <p className="text-[11px] text-[#e8a47f] font-mono break-all">Last response: {status.lastError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onPollNow}
              className="px-3 py-1.5 rounded-md bg-[#262932] hover:bg-[#323642] text-[12px] text-[#eceef2] flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Poll status
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
