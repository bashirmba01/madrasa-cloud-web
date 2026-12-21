/**
 * WhatsApp Cloud API provider (Meta, graph.facebook.com v21.0).
 *
 * Mirrors the proven Shopigo pattern: template messages deliver
 * outside the 24h customer-service window, free-form text only
 * inside it. `hello_world` (Meta's sample template) takes no body
 * parameters. Per-event templates (fee_reminder, fee_received,
 * student_absent) receive an ordered parameter array matching the
 * approved template's {{1}}..{{n}} variables; when no parameters
 * are supplied a custom template keeps the legacy behavior of
 * receiving the message body as its single {{1}} parameter. With
 * no template configured the provider falls back to a text message.
 *
 * `fetchImpl` is injectable so unit tests mock the network without
 * real credentials. Token values are never logged or returned.
 */

export interface WhatsAppConfig {
  phoneNumberId?: string;
  accessToken?: string;
  templateName?: string;
  templateLang?: string;
  /** Ordered template body parameters ({{1}}, {{2}}, ...). */
  params?: readonly (string | number)[];
  fetchImpl?: typeof fetch;
}

/** School events with their own approved WhatsApp template. */
export type WhatsAppEventKind = 'fee_reminder' | 'fee_received' | 'student_absent';

/** Pack default template names (templates pack, 2026-12-20). */
export const WA_TEMPLATE_DEFAULTS: Record<WhatsAppEventKind, string> = {
  fee_reminder: 'fee_reminder',
  fee_received: 'fee_received',
  student_absent: 'student_absent',
};

const WA_EVENT_SETTING_KEYS: Record<WhatsAppEventKind, keyof WhatsAppSettingsLike> = {
  fee_reminder: 'waTemplateFeeReminder',
  fee_received: 'waTemplateFeeReceived',
  student_absent: 'waTemplateStudentAbsent',
};

export function isWhatsAppEventKind(kind: string | undefined | null): kind is WhatsAppEventKind {
  return kind === 'fee_reminder' || kind === 'fee_received' || kind === 'student_absent';
}

/**
 * Sanitize one template parameter for Meta: trim, collapse all
 * whitespace/newlines to single spaces, cap at 1024 chars, and
 * substitute '-' for an empty value (Meta rejects empty params).
 */
export function sanitizeTemplateParam(value: string | number | null | undefined): string {
  const collapsed = String(value ?? '').replace(/\s+/g, ' ').trim();
  const capped = collapsed.slice(0, 1024).trimEnd();
  return capped || '-';
}

/** Comma-formatted amount without 'Rs' (the template body carries it). */
export function formatWaAmount(amount: number | string | null | undefined): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '-';
  return new Intl.NumberFormat('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n);
}

const WA_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** 'December 2026' for a 1-12 month + year; '-' when invalid. */
export function formatWaMonth(month: number, year: number): string {
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(y) || y <= 0) return '-';
  return `${WA_MONTH_NAMES[m - 1]} ${y}`;
}

/** Parse a 'YYYY-MM' period key; null when malformed. */
export function parseWaPeriod(forPeriod: string | null | undefined): { month: number; year: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(String(forPeriod || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { month, year };
}

/** '10 December 2026' from an ISO 'YYYY-MM-DD' date; '-' when invalid. */
export function formatWaDate(isoDate: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || '').trim());
  if (!match) return '-';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '-';
  return `${day} ${WA_MONTH_NAMES[month - 1]} ${year}`;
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
  cfg: { templateName?: string; templateLang?: string; params?: readonly (string | number)[] } = {}
): Record<string, any> {
  const templateName = String(cfg.templateName || '').trim();
  if (templateName) {
    const template: Record<string, any> = {
      name: templateName,
      language: { code: String(cfg.templateLang || 'en_US').trim() || 'en_US' },
    };
    // Meta's hello_world sample template has no variables — it never
    // receives parameters, even when the caller supplies them.
    if (templateName !== 'hello_world') {
      if (cfg.params !== undefined) {
        // Per-event templates: ordered {{1}}..{{n}} parameters, each
        // sanitized. An explicitly empty array omits components.
        const parameters = cfg.params.map((p) => ({ type: 'text', text: sanitizeTemplateParam(p) }));
        if (parameters.length > 0) {
          template.components = [{ type: 'body', parameters }];
        }
      } else {
        // Legacy behavior: a custom approved template takes the
        // message as its single {{1}} parameter.
        template.components = [
          { type: 'body', parameters: [{ type: 'text', text: String(body || '') }] },
        ];
      }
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
  /** Per-event template names; blank falls back to waTemplateName. */
  waTemplateFeeReminder?: string;
  waTemplateFeeReceived?: string;
  waTemplateStudentAbsent?: string;
  /** Auto-send fee_received on fee collect save (default OFF). */
  waAutoFeeReceived?: boolean;
}

/** WhatsApp sending is live only when enabled AND fully configured. */
export function isWhatsAppEnabled(settings: WhatsAppSettingsLike | null | undefined): boolean {
  if (!settings || !settings.waEnabled) return false;
  return !!String(settings.waPhoneNumberId || '').trim() && !!String(settings.waAccessToken || '').trim();
}

/**
 * Resolve the template for one send: the per-event name when set,
 * otherwise the single fallback/test template name. Test sends and
 * unknown kinds always use the single template name.
 */
export function resolveWhatsAppTemplate(
  settings: WhatsAppSettingsLike | null | undefined,
  event?: WhatsAppEventKind | string | null
): string {
  if (!settings) return '';
  if (isWhatsAppEventKind(event)) {
    const perEvent = String(settings[WA_EVENT_SETTING_KEYS[event]] || '').trim();
    if (perEvent) return perEvent;
  }
  return String(settings.waTemplateName || '').trim();
}

/** fee_received auto-send fires only when WhatsApp is live AND its toggle is ON. */
export function shouldAutoSendFeeReceived(settings: WhatsAppSettingsLike | null | undefined): boolean {
  return isWhatsAppEnabled(settings) && settings?.waAutoFeeReceived === true;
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
 * dataService so this is directly unit-testable. The template is
 * resolved per event (input.event, or input.kind when it names an
 * event) so the log records the actual template used per send.
 */
export async function dispatchWhatsAppAlert(input: {
  settings: WhatsAppSettingsLike;
  recipient: string;
  body: string;
  kind: string;
  event?: WhatsAppEventKind;
  params?: readonly (string | number)[];
  fetchImpl?: typeof fetch;
  nowIso?: string;
}): Promise<{ result: WhatsAppSendResult; logEntry: WhatsAppLogEntry }> {
  const event = input.event ?? (isWhatsAppEventKind(input.kind) ? input.kind : undefined);
  const result = await sendWhatsApp(input.recipient, input.body, {
    phoneNumberId: input.settings.waPhoneNumberId,
    accessToken: input.settings.waAccessToken,
    templateName: resolveWhatsAppTemplate(input.settings, event),
    templateLang: input.settings.waTemplateLang,
    params: input.params,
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

// ---------------------------------------------------------------------------
// Per-event template parameters (templates pack order, 2026-12-20).
// Amounts are comma-formatted without 'Rs'; months read
// 'December 2026'; dates read '10 December 2026'. Every value is
// sanitized so a blank name becomes '-' instead of a Meta reject.
// ---------------------------------------------------------------------------

/**
 * fee_reminder {{1}} parent/guardian, {{2}} school, {{3}} student,
 * {{4}} month, {{5}} fee amount, {{6}} due date.
 */
export function buildFeeReminderParams(input: {
  parentName?: string | null;
  schoolName?: string | null;
  studentName?: string | null;
  month: number;
  year: number;
  amountDue: number;
  dueDateIso: string;
}): string[] {
  return [
    sanitizeTemplateParam(input.parentName),
    sanitizeTemplateParam(input.schoolName),
    sanitizeTemplateParam(input.studentName),
    formatWaMonth(input.month, input.year),
    formatWaAmount(input.amountDue),
    formatWaDate(input.dueDateIso),
  ];
}

/**
 * fee_received {{1}} parent, {{2}} student, {{3}} month,
 * {{4}} amount, {{5}} school, {{6}} receipt number.
 */
export function buildFeeReceivedParams(input: {
  parentName?: string | null;
  studentName?: string | null;
  month: number;
  year: number;
  amount: number;
  schoolName?: string | null;
  receiptNo?: string | null;
}): string[] {
  return [
    sanitizeTemplateParam(input.parentName),
    sanitizeTemplateParam(input.studentName),
    formatWaMonth(input.month, input.year),
    formatWaAmount(input.amount),
    sanitizeTemplateParam(input.schoolName),
    sanitizeTemplateParam(input.receiptNo),
  ];
}

/**
 * student_absent {{1}} parent, {{2}} school, {{3}} student,
 * {{4}} date.
 */
export function buildStudentAbsentParams(input: {
  parentName?: string | null;
  schoolName?: string | null;
  studentName?: string | null;
  dateIso: string;
}): string[] {
  return [
    sanitizeTemplateParam(input.parentName),
    sanitizeTemplateParam(input.schoolName),
    sanitizeTemplateParam(input.studentName),
    formatWaDate(input.dateIso),
  ];
}

/**
 * Plain-text renderings of the pack template bodies. Used as the
 * message body for the log preview and the free-form text fallback
 * (24h window) so both channels say the same thing.
 */
export function feeReminderBodyText(params: readonly string[]): string {
  const [parent, school, student, month, amount, dueDate] = params;
  return `Assalam-o-Alaikum ${parent}, ye ${school} ki taraf se fee reminder hai. ${student} ki ${month} ki fee Rs ${amount} hai, jis ki akhri tareekh ${dueDate} hai. Barah-e-karam waqt par adaigi kar dein. Shukriya.`;
}

export function feeReceivedBodyText(params: readonly string[]): string {
  const [parent, student, month, amount, school, receiptNo] = params;
  return `Assalam-o-Alaikum ${parent}, ${student} ki ${month} ki fee Rs ${amount} ${school} ko mil gayi hai. Receipt number ${receiptNo} hai. Shukriya.`;
}

export function studentAbsentBodyText(params: readonly string[]): string {
  const [parent, school, student, date] = params;
  return `Assalam-o-Alaikum ${parent}, ye ${school} ki taraf se ittila hai ke ${student} aaj ${date} ko school me ghair hazir hai. Agar koi wajah hai to school office ko bata dein. Shukriya.`;
}
