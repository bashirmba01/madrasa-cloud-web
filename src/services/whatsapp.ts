/**
 * WhatsApp Cloud API provider (Meta, graph.facebook.com v21.0).
 *
 * Mirrors the proven Shopigo pattern: template messages deliver
 * outside the 24h customer-service window, free-form text only
 * inside it. `hello_world` (Meta's sample template) takes no body
 * parameters; a custom approved template receives the message body
 * as its single {{1}} parameter. With no template configured the
 * provider falls back to a text message.
 *
 * `fetchImpl` is injectable so unit tests mock the network without
 * real credentials. Token values are never logged or returned.
 */

export interface WhatsAppConfig {
  phoneNumberId?: string;
  accessToken?: string;
  templateName?: string;
  templateLang?: string;
  fetchImpl?: typeof fetch;
}

export interface WhatsAppSendResult {
  ok: boolean;
  provider: 'whatsapp-cloud';
  /** Normalized recipient (92XXXXXXXXXX) when the number was valid. */
  to?: string;
  messageId?: string | null;
  error?: string;
  /** Template actually used ('' for free-form text). */
  templateUsed: string;
}

export interface WhatsAppLogEntry {
  id: string;
  to: string;
  provider: 'whatsapp-cloud';
  template: string;
  status: 'sent' | 'failed';
  error?: string;
  messageId?: string | null;
  kind: string;
  bodyPreview: string;
  at: string;
}

/**
 * Normalize a Pakistani mobile number to international digits
 * (92XXXXXXXXXX). Accepts 03xx-xxxxxxx, 923xx..., +92 3xx..., with
 * spaces/dashes. Returns null when the number cannot be a valid
 * PK mobile.
 */
export function normalizePhone(raw: string | undefined | null): string | null {
  const s = String(raw || '').trim();
  if (!s || /[a-zA-Z]/.test(s)) return null;
  let digits = s.replace(/[^0-9]/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  if (!digits.startsWith('92')) return null;
  // PK mobile: 92 + 3XX + 7 digits = 12 digits total, mobile prefix 3.
  if (digits.length !== 12 || digits[2] !== '3') return null;
  return digits;
}

export function buildWhatsAppPayload(
  to: string,
  body: string,
  cfg: { templateName?: string; templateLang?: string } = {}
): Record<string, any> {
  const templateName = String(cfg.templateName || '').trim();
  if (templateName) {
    const template: Record<string, any> = {
      name: templateName,
      language: { code: String(cfg.templateLang || 'en_US').trim() || 'en_US' },
    };
    // Meta's hello_world sample template has no variables; custom
    // approved templates take the message as their {{1}} parameter.
    if (templateName !== 'hello_world') {
      template.components = [
        { type: 'body', parameters: [{ type: 'text', text: String(body || '') }] },
      ];
    }
    return { messaging_product: 'whatsapp', to, type: 'template', template };
  }
  return {
    messaging_product: 'whatsapp',
    to,
    type: 'text',
    text: { body: String(body || '') },
  };
}

export async function sendWhatsApp(
  to: string,
  body: string,
  cfg: WhatsAppConfig = {}
): Promise<WhatsAppSendResult> {
  const templateUsed = String(cfg.templateName || '').trim();
  const base = { provider: 'whatsapp-cloud' as const, templateUsed };
  const fetchFn = cfg.fetchImpl || (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchFn) return { ...base, ok: false, error: 'fetch is not available in this runtime' };
  if (!String(cfg.phoneNumberId || '').trim()) {
    return { ...base, ok: false, error: 'Missing WhatsApp Phone Number ID (Settings → WhatsApp Alerts)' };
  }
  if (!String(cfg.accessToken || '').trim()) {
    return { ...base, ok: false, error: 'Missing WhatsApp access token (Settings → WhatsApp Alerts)' };
  }
  const normalized = normalizePhone(to);
  if (!normalized) return { ...base, ok: false, error: `Invalid recipient phone: ${to || '(empty)'}` };

  const url = `https://graph.facebook.com/v21.0/${String(cfg.phoneNumberId).trim()}/messages`;
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${String(cfg.accessToken).trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildWhatsAppPayload(normalized, body, cfg)),
    });
  } catch (err: any) {
    return { ...base, ok: false, to: normalized, error: `network: ${err && err.message ? err.message : err}` };
  }

  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    const metaErr = payload && payload.error ? payload.error : null;
    const detail = metaErr
      ? `${metaErr.code ? `${metaErr.code} ` : ''}${metaErr.message || metaErr.error_data?.details || 'unknown error'}`
      : `HTTP ${res.status}`;
    return { ...base, ok: false, to: normalized, error: `WhatsApp API error: ${detail}` };
  }
  const messageId = payload && payload.messages && payload.messages[0] && payload.messages[0].id;
  return { ...base, ok: true, to: normalized, messageId: messageId || null };
}

export interface WhatsAppSettingsLike {
  waEnabled?: boolean;
  waPhoneNumberId?: string;
  waAccessToken?: string;
  waTemplateName?: string;
  waTemplateLang?: string;
}

/** WhatsApp sending is live only when enabled AND fully configured. */
export function isWhatsAppEnabled(settings: WhatsAppSettingsLike | null | undefined): boolean {
  if (!settings || !settings.waEnabled) return false;
  return !!String(settings.waPhoneNumberId || '').trim() && !!String(settings.waAccessToken || '').trim();
}

export function buildWhatsAppLogEntry(
  result: WhatsAppSendResult,
  meta: { kind: string; body: string; recipientRaw: string; nowIso?: string; id?: string }
): WhatsAppLogEntry {
  return {
    id: meta.id || `wa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    to: result.to || normalizePhone(meta.recipientRaw) || String(meta.recipientRaw || ''),
    provider: 'whatsapp-cloud',
    template: result.templateUsed || 'text',
    status: result.ok ? 'sent' : 'failed',
    error: result.ok ? undefined : result.error,
    messageId: result.messageId || null,
    kind: meta.kind,
    bodyPreview: String(meta.body || '').slice(0, 160),
    at: meta.nowIso || new Date().toISOString(),
  };
}

/**
 * Orchestrate one send: normalize + provider call + log entry.
 * Pure apart from the injected fetch; persistence stays in
 * dataService so this is directly unit-testable.
 */
export async function dispatchWhatsAppAlert(input: {
  settings: WhatsAppSettingsLike;
  recipient: string;
  body: string;
  kind: string;
  fetchImpl?: typeof fetch;
  nowIso?: string;
}): Promise<{ result: WhatsAppSendResult; logEntry: WhatsAppLogEntry }> {
  const result = await sendWhatsApp(input.recipient, input.body, {
    phoneNumberId: input.settings.waPhoneNumberId,
    accessToken: input.settings.waAccessToken,
    templateName: input.settings.waTemplateName,
    templateLang: input.settings.waTemplateLang,
    fetchImpl: input.fetchImpl,
  });
  const logEntry = buildWhatsAppLogEntry(result, {
    kind: input.kind,
    body: input.body,
    recipientRaw: input.recipient,
    nowIso: input.nowIso,
  });
  return { result, logEntry };
}
