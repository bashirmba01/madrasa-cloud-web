import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('registry seed settings must not block the cloud pull (source contract)', () => {
  const ds = readFileSync(new URL('../src/services/dataService.ts', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../src/components/auth/LoginView.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

  it('updateSettings supports localOnly seed writes', () => {
    expect(ds).toMatch(/updateSettings\(settings: Partial<MadrasaSettings>, opts\?: \{ localOnly\?: boolean \}\)/);
    expect(ds).toMatch(/opts\?\.localOnly \? \{ localOnly: true \} : undefined/);
  });

  it('cloud-login registry seed write is localOnly', () => {
    expect(login).toMatch(/\}, \{ localOnly: true \}\);/);
  });

  it('App branding sync seed write is localOnly', () => {
    expect(app).toMatch(/\}, \{ localOnly: true \}\);/);
  });

  it('pull guard treats seed-like local settings as generic vs real cloud branding', () => {
    expect(ds).toMatch(/seedAddress/);
    expect(ds).toMatch(/localIsGenericDefaults && remoteHasRealBranding/);
    expect(ds).toMatch(/remoteTables\[k\]\?\.logoUrl/);
  });
});
