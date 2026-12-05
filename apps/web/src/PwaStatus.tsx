import { applyUpdate, dismissOfflineReady, usePwa } from "./pwa.ts";

/** "Offline" pill for the top bar. */
export function OfflineBadge() {
  const { online } = usePwa();
  if (online) return null;
  return (
    <span className="offline-badge" role="status" title="You're offline. Puzzles, primers, labs and playgrounds still work, and progress is saved on this device.">
      Offline
    </span>
  );
}

/** Bottom toast: a new version is ready, or the site has just been saved for offline use. */
export function PwaToast() {
  const { updateReady, offlineReady } = usePwa();
  if (updateReady)
    return (
      <div className="pwa-toast" role="status">
        <span>A new version of the site is ready.</span>
        <button className="primary" onClick={applyUpdate}>
          Reload
        </button>
      </div>
    );
  if (offlineReady)
    return (
      <div className="pwa-toast" role="status">
        <span>Saved for offline use. The site now works without internet.</span>
        <button className="secondary" onClick={dismissOfflineReady}>
          OK
        </button>
      </div>
    );
  return null;
}
