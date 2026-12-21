/**
 * Cloud sync health state shown to the user.
 *
 * A tenant session can outlive its backend sync token (rate-limited
 * token refresh, expired token). Saves then succeed locally while
 * every cloud push returns 401 — the UI must say sync is paused
 * instead of claiming "Sync Active", or the admin believes data is
 * backed up when it never left the device.
 */

export type SyncStatus = 'synced' | 'unauthorized' | 'offline' | 'syncing';

export type SyncEvent =
  | 'push_ok'
  | 'pull_ok'
  | 'unauthorized'
  | 'network_error'
  | 'push_started';

export function nextSyncStatus(current: SyncStatus, event: SyncEvent): SyncStatus {
  switch (event) {
    case 'unauthorized':
      return 'unauthorized';
    case 'network_error':
      // An auth failure is more specific than a network failure:
      // once unauthorized, only a successful call clears it.
      return current === 'unauthorized' ? 'unauthorized' : 'offline';
    case 'push_started':
      return current === 'unauthorized' ? 'unauthorized' : 'syncing';
    case 'push_ok':
    case 'pull_ok':
      return 'synced';
    default:
      return current;
  }
}

export function syncStatusLabel(status: SyncStatus, isEn: boolean): string {
  switch (status) {
    case 'unauthorized':
      return isEn ? '● Sync Paused — Sign In Again' : '● ہم آہنگی رکی — دوبارہ لاگ ان کریں';
    case 'offline':
      return isEn ? '● Offline — Will Sync Later' : '● آف لائن — بعد میں ہم آہنگ ہوگا';
    case 'syncing':
      return isEn ? '● Syncing…' : '● ہم آہنگی جاری…';
    default:
      return isEn ? '● Sync Active' : '● ہم آہنگی فعال';
  }
}
