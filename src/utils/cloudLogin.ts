/**
 * Cloud tenant-login verification outcomes.
 *
 * The login screen verifies admin credentials against the backend
 * when the local users table has no usable password hash (fresh
 * browser / fresh tenant). A backend hiccup (network failure, 5xx,
 * or the login rate limit) must never be reported to the user as
 * "invalid password": the password may be correct and the check
 * simply never ran. These helpers classify the verify response so
 * the UI can show an honest message and retry transient failures.
 */

export type VerifyOutcome = 'authenticated' | 'rejected' | 'rate_limited' | 'unreachable' | 'needs_domain';

export interface VerifyResult {
  outcome: VerifyOutcome;
  data: any | null;
  status: number | null;
}

export function classifyVerifyOutcome(status: number | null, body: any): VerifyOutcome {
  if (status === null) return 'unreachable';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'unreachable';
  if (status >= 200 && status < 300 && body?.authenticated) return 'authenticated';
  // Domain ke baghair username+password ek se zyada shop se match kare
  // to server needsDomain bhejta hai — password ghalat nahi hai, sirf
  // shop ka domain mangna hai.
  if (body?.needsDomain === true) return 'needs_domain';
  if (status >= 200 && status < 300) return 'rejected';
  // 4xx (other than 429) from the verify endpoint means the backend
  // evaluated the credentials/request and refused them.
  return 'rejected';
}

type FetchLike = (url: string, init: any) => Promise<{ status: number; ok: boolean; json: () => Promise<any> }>;

/**
 * POST the tenant-login verification, retrying once on transient
 * outcomes (network failure / 5xx / 429) after a short pause.
 * A definitive rejection is never retried.
 */
export async function verifyTenantLoginWithRetry(
  fetchFn: FetchLike,
  url: string,
  payload: { domain?: string; username: string; password: string; productCode?: string },
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  retryDelayMs = 1500
): Promise<VerifyResult> {
  const attempt = async (): Promise<VerifyResult> => {
    try {
      const r = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await r.json().catch(() => null);
      return { outcome: classifyVerifyOutcome(r.status, data), data, status: r.status };
    } catch {
      return { outcome: 'unreachable', data: null, status: null };
    }
  };

  const first = await attempt();
  if (first.outcome === 'authenticated' || first.outcome === 'rejected' || first.outcome === 'needs_domain') return first;
  await sleep(retryDelayMs);
  return attempt();
}

export function verifyErrorMessage(outcome: VerifyOutcome, isEn: boolean): string {
  if (outcome === 'rate_limited') {
    return isEn
      ? 'Too many login checks from this connection right now. Your password was not checked — please wait a minute and try again.'
      : 'اس کنکشن سے لاگ ان چیک کی حد پوری ہو گئی ہے۔ آپ کا پاس ورڈ چیک نہیں ہوا — ایک منٹ بعد دوبارہ کوشش کریں۔';
  }
  if (outcome === 'unreachable') {
    return isEn
      ? 'Could not reach the login server, so your password was not checked. Check your internet connection and try again.'
      : 'لاگ ان سرور تک رسائی نہیں ہو سکی، اس لیے پاس ورڈ چیک نہیں ہوا۔ انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔';
  }
  if (outcome === 'needs_domain') {
    return 'Ye username ek se zyada shop par hai — apni shop ka domain likh kar dobara login karein.';
  }
  return isEn
    ? 'Invalid username, Roll No, or password! Please check credentials.'
    : 'غلط یوزر نیم، رول نمبر یا پاس ورڈ! براہ کرم دوبارہ چیک کریں۔';
}
