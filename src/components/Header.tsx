import { useEffect, useState } from 'react';
import { SignalZero, TrainFront, Wifi, WifiOff } from 'lucide-react';

export const DISCLAIMER_TEXT =
  'Curated representative offline reference timetable — not an official timetable or fare source.';

function readOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

/** True when a Service Worker currently controls this page. Never throws. */
function readServiceWorkerActive(): boolean {
  try {
    return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
  } catch {
    return false;
  }
}

/**
 * Live indicator driven by navigator.onLine and window online/offline events (Requirement 16).
 * `simulated` forces the red tunnel state without touching the real connection.
 */
export function OfflineIndicator({ simulated = false }: { simulated?: boolean }) {
  const [online, setOnline] = useState<boolean>(readOnline);
  const [swActive, setSwActive] = useState<boolean>(readServiceWorkerActive);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const syncSw = () => setSwActive(readServiceWorkerActive());
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    let container: ServiceWorkerContainer | undefined;
    try {
      container = 'serviceWorker' in navigator ? navigator.serviceWorker : undefined;
    } catch {
      container = undefined;
    }
    container?.addEventListener('controllerchange', syncSw);
    // Re-sync in case the state changed between first render and effect subscription.
    setOnline(readOnline());
    syncSw();
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      container?.removeEventListener('controllerchange', syncSw);
    };
  }, []);

  const offline = simulated || !online;
  const message = simulated
    ? 'TUNNEL SIGNAL LOST — 100% LOCAL TIMETABLE'
    : online
      ? 'Online · Cached Ready'
      : 'OFFLINE MODE ACTIVE — LOCAL TIMETABLE';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="status"
        aria-live="polite"
        data-testid="offline-indicator"
        data-state={offline ? 'offline' : 'online'}
        data-simulated={simulated ? 'true' : undefined}
        className={`inline-flex items-center gap-2 rounded-sm border px-2.5 py-1 text-xs font-bold tracking-wide ${
          offline
            ? 'border-stamp bg-stamp text-white shadow-[0_0_0_2px_rgba(255,255,255,0.35)]'
            : 'border-white/60 bg-white/10 text-white'
        }`}
      >
        {offline ? (
          <WifiOff aria-hidden="true" className="h-4 w-4" />
        ) : (
          <Wifi aria-hidden="true" className="h-4 w-4" />
        )}
        <span>{message}</span>
      </div>
      {offline && (
        <span
          data-testid="offline-badge"
          className="tabular inline-flex items-center gap-1.5 rounded-sm border border-white bg-white px-2 py-1 text-[0.7rem] font-black leading-none text-stamp"
        >
          <span>0 API Calls</span>
          <span aria-hidden="true">/</span>
          <span className={swActive ? 'text-midori' : 'text-[#5b5040]'}>
            {swActive ? 'SW Active' : 'SW Not Active'}
          </span>
        </span>
      )}
    </div>
  );
}
export default function Header() {
  const [tunnelSim, setTunnelSim] = useState(false);

  return (
    <header className="no-print border-b-4 border-ink bg-midori text-white shadow-[0_3px_0_rgba(0,0,0,0.25)]">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-white text-midori"
          >
            <TrainFront className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-black leading-tight tracking-wide sm:text-2xl">
              TrainJapan Planner
            </h1>
            <p lang="ja" className="text-sm font-bold tracking-[0.2em] text-white/90">
              オフライン時刻表・みどりの窓口
            </p>
          </div>
        </div>

        <p className="order-3 w-full text-xs leading-snug text-white/90 md:order-none md:w-auto md:max-w-md md:flex-1">
          <span className="mr-1 rounded-sm bg-white/90 px-1 py-0.5 text-[0.65rem] font-black text-midori">
            注意
          </span>
          {DISCLAIMER_TEXT}
        </p>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={tunnelSim}
            onClick={() => setTunnelSim((v) => !v)}
            title="Simulate losing signal in a tunnel. The app keeps working from local data."
            className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-xs font-bold tracking-wide ${
              tunnelSim
                ? 'border-white bg-white text-stamp'
                : 'border-white/60 bg-transparent text-white hover:bg-white/10'
            }`}
          >
            <SignalZero aria-hidden="true" className="h-4 w-4" />
            Tunnel Test <span lang="ja">トンネル模擬</span>
          </button>
          <OfflineIndicator simulated={tunnelSim} />
        </div>
      </div>
    </header>
  );
}
