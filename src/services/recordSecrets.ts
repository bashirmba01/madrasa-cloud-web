/**
 * Record-level secret preservation across cloud pulls and backup
 * restores.
 *
 * The cloud backend strips credential fields (`password`, `pin`, …)
 * from every sync payload in both directions, so the cloud copy of
 * the users/teachers tables never carries a password hash. Applying
 * a cloud pull wholesale therefore wiped the locally stored admin
 * password hash on every login sync: portal sign-in still worked
 * (the cloud login path re-writes the hash, then the post-login
 * pull wiped it again), but any later local verification against
 * the stored hash — e.g. the Finance PIN reset's admin-password
 * check — failed with "password incorrect" for the valid password.
 *
 * Settings secrets already survive pulls via mergeSettingsSecrets;
 * these helpers give record tables (users, teachers, students) the
 * same protection: an incoming record whose secret field is
 * missing, blank or redacted keeps the local value, while a real
 * new secret in the incoming copy still wins.
 */

export const SECRET_RECORD_KEYS = [
  'password',
  'pinHash',
  'portalPin',
  'twoFactorSecret',
  'twoFactorBackupCode',
] as const;

export function isBlankSecretValue(v: unknown): boolean {
  return v === undefined || v === null || String(v).trim() === '' || v === '***REDACTED***';
}

function isPlainObject(v: unknown): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Merge one incoming record over its local counterpart, preserving
 * local secrets the incoming copy lacks. A redacted value anywhere
 * merges back to the local value (backup-restore semantics); a
 * blank/missing secret field keeps the local secret. Non-secret
 * fields always come from the incoming record.
 */
export function mergeRecordSecrets<T extends Record<string, any>>(incoming: T, existing: Record<string, any> | null | undefined): T {
  if (!isPlainObject(incoming) || !isPlainObject(existing)) return incoming;
  const out: Record<string, any> = { ...incoming };
  for (const key of SECRET_RECORD_KEYS) {
    if (isBlankSecretValue(out[key]) && !isBlankSecretValue(existing[key])) {
      out[key] = existing[key];
    }
  }
  for (const [k, v] of Object.entries(out)) {
    if (v === '***REDACTED***' && existing[k] !== undefined) {
      out[k] = existing[k];
    } else if (isPlainObject(v) && isPlainObject(existing[k])) {
      out[k] = mergeRecordSecrets(v, existing[k]);
    }
  }
  return out as T;
}

function recordMatchKeys(rec: Record<string, any>): string[] {
  const keys: string[] = [];
  if (rec.id !== undefined && rec.id !== null && rec.id !== '') keys.push(`id:${rec.id}`);
  const uname = String(rec.username || '').trim().toLowerCase();
  if (uname) keys.push(`username:${uname}`);
  const adm = String(rec.admissionNo || '').trim().toLowerCase();
  if (adm) keys.push(`admission:${adm}`);
  return keys;
}

/**
 * Merge an incoming record table (cloud pull / backup restore)
 * over the local table, preserving per-record secrets. Records
 * match by id, falling back to username / admission number so a
 * re-seeded cloud copy with drifted ids still keeps its local
 * credential hash.
 */
export function mergeTableRecordSecrets(incoming: any, current: any): any {
  if (!Array.isArray(incoming)) return incoming;
  if (!Array.isArray(current) || current.length === 0) return incoming;
  const byKey = new Map<string, Record<string, any>>();
  for (const rec of current) {
    if (!isPlainObject(rec)) continue;
    for (const k of recordMatchKeys(rec)) {
      if (!byKey.has(k)) byKey.set(k, rec);
    }
  }
  return incoming.map((rec) => {
    if (!isPlainObject(rec)) return rec;
    let existing: Record<string, any> | undefined;
    for (const k of recordMatchKeys(rec)) {
      existing = byKey.get(k);
      if (existing) break;
    }
    return existing ? mergeRecordSecrets(rec, existing) : rec;
  });
}

/**
 * Locate the stored credential record for the logged-in Admin.
 * Login verifies by exact username against the users table, so the
 * reset check must find that same record even when the session's
 * user id has drifted from the stored record (cloud re-seed,
 * restored backup). Falls back to the tenant's admin record —
 * the same record getAdminUser() returns — when the session is an
 * admin session. Returns null for non-admin sessions.
 */
export function findAdminCredentialRecord(
  users: Array<Record<string, any>> | null | undefined,
  current: { id?: number | null; username?: string | null; role?: string | null } | null | undefined
): Record<string, any> | null {
  if (!current || current.role !== 'admin' || !Array.isArray(users)) return null;
  const byId = users.find((u) => current.id != null && u.id === current.id && u.role === 'admin');
  if (byId) return byId;
  const uname = String(current.username || '').trim().toLowerCase();
  if (uname) {
    const byName = users.find((u) => String(u.username || '').trim().toLowerCase() === uname && u.role === 'admin');
    if (byName) return byName;
    const byNameAnyRole = users.find((u) => String(u.username || '').trim().toLowerCase() === uname);
    if (byNameAnyRole && byNameAnyRole.role === 'admin') return byNameAnyRole;
  }
  return users.find((u) => u.role === 'admin') || null;
}
