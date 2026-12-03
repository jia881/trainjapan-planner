import { useEffect, useState } from 'react';
import { TrainFront, Wifi, WifiOff } from 'lucide-react';

export const DISCLAIMER_TEXT =
  'Curated representative offline reference timetable — not an official timetable or fare source.';

function readOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

/** Live indicator driven by navigator.onLine and window online/offline events (Requirement 16). */
export function OfflineIndicator() {
  const [online, setOnline] = useState<boolean>(readOnline);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    // Re-sync in case the state changed between first render and effect subscription.
    setOnline(readOnline());
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-indicator"
      data-state={online ? 'online' : 'offline'}
      className={`inline-flex items-center gap-2 rounded-sm border px-2.5 py-1 text-xs font-bold tracking-wide ${
        online
          ? 'border-white/60 bg-white/10 text-white'
          : 'border-stamp bg-stamp text-white shadow-[0_0_0_2px_rgba(255,255,255,0.35)]'
      }`}
    >
      {online ? (
        <Wifi aria-hidden="true" className="h-4 w-4" />
      ) : (
        <WifiOff aria-hidden="true" className="h-4 w-4" />
      )}
      <span>{online ? 'Online · Cached Ready' : 'OFFLINE MODE ACTIVE — LOCAL TIMETABLE'}</span>
    </div>
  );
}

export default function Header() {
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

        <div className="ml-auto">
          <OfflineIndicator />
        </div>
      </div>
    </header>
  );
}
