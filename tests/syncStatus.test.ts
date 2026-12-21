import { describe, it, expect } from 'vitest';
import { nextSyncStatus, syncStatusLabel } from '../src/utils/syncStatus';
import { readFileSync } from 'node:fs';

describe('sync status transitions', () => {
  it('401 marks unauthorized; only a successful call clears it', () => {
    expect(nextSyncStatus('synced', 'unauthorized')).toBe('unauthorized');
    expect(nextSyncStatus('unauthorized', 'network_error')).toBe('unauthorized');
    expect(nextSyncStatus('unauthorized', 'push_started')).toBe('unauthorized');
    expect(nextSyncStatus('unauthorized', 'push_ok')).toBe('synced');
    expect(nextSyncStatus('unauthorized', 'pull_ok')).toBe('synced');
  });

  it('network errors read as offline, recovery reads as synced', () => {
    expect(nextSyncStatus('synced', 'network_error')).toBe('offline');
    expect(nextSyncStatus('offline', 'push_started')).toBe('syncing');
    expect(nextSyncStatus('syncing', 'push_ok')).toBe('synced');
  });

  it('labels never claim Sync Active while paused', () => {
    expect(syncStatusLabel('unauthorized', true)).toMatch(/Paused/);
    expect(syncStatusLabel('synced', true)).toMatch(/Sync Active/);
    expect(syncStatusLabel('offline', true)).toMatch(/Offline/);
  });
});

describe('sync status wiring (source contract)', () => {
  const ds = readFileSync(new URL('../src/services/dataService.ts', import.meta.url), 'utf8');
  const sidebar = readFileSync(new URL('../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../src/components/auth/LoginView.tsx', import.meta.url), 'utf8');
  const settings = readFileSync(new URL('../src/components/settings/SettingsView.tsx', import.meta.url), 'utf8');

  it('dataService records 401/network outcomes and broadcasts status', () => {
    expect(ds).toMatch(/recordSyncEvent\('unauthorized'\)/);
    expect(ds).toMatch(/recordSyncEvent\('network_error'\)/);
    expect(ds).toMatch(/madrasa_sync_status/);
    expect(ds).toMatch(/scheduleTokenRefresh/);
  });

  it('sidebar indicator is live, not a static Sync Active claim', () => {
    expect(sidebar).toMatch(/syncStatusLabel\(syncStatus, isEn\)/);
    expect(sidebar).toMatch(/madrasa_sync_status/);
  });

  it('login schedules a background token refresh on transient verify failure', () => {
    expect(login).toMatch(/scheduleTokenRefresh\(username\.trim\(\), password\.trim\(\)\)/);
  });

  it('settings save warns when the save only landed on-device', () => {
    expect(settings).toMatch(/Saved on this device only/);
    expect(settings).toMatch(/getSyncStatus\(\) === 'unauthorized'/);
  });
});
