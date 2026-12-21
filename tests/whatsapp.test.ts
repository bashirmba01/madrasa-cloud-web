import { describe, it, expect } from 'vitest';
import {
  normalizePhone,
  buildWhatsAppPayload,
  sendWhatsApp,
  dispatchWhatsAppAlert,
  buildWhatsAppLogEntry,
  isWhatsAppEnabled,
  sanitizeTemplateParam,
  formatWaAmount,
  formatWaMonth,
  formatWaDate,
  parseWaPeriod,
  resolveWhatsAppTemplate,
  shouldAutoSendFeeReceived,
  buildFeeReminderParams,
  buildFeeReceivedParams,
  buildStudentAbsentParams,
  feeReminderBodyText,
  feeReceivedBodyText,
  studentAbsentBodyText,
  WA_TEMPLATE_DEFAULTS,
} from '../src/services/whatsapp';
import { applyReminderSendResult, type FeeReminder } from '../src/services/advancedAnalytics';
import { mergeSettingsSecrets } from '../src/services/financeLock';

const cfg = { phoneNumberId: '1556184207572600', accessToken: 'test-token' };

function mockFetch(status: number, payload: any, capture?: { url?: string; init?: any }) {
  return async (url: any, init: any) => {
    if (capture) {
      capture.url = String(url);
      capture.init = init;
    }
    return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
  };
}

describe('whatsapp normalizePhone', () => {
  it('03xx -> 92xx, +92 and 0092 forms, spaces/dashes', () => {
    expect(normalizePhone('0300-1234567')).toBe('923001234567');
    expect(normalizePhone('03001234567')).toBe('923001234567');
    expect(normalizePhone('+92 300 1234567')).toBe('923001234567');
    expect(normalizePhone('00923001234567')).toBe('923001234567');
    expect(normalizePhone('923001234567')).toBe('923001234567');
  });
  it('rejects invalid numbers', () => {
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('04235781234')).toBeNull(); // landline prefix, not mobile
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });
});

describe('whatsapp payload shapes', () => {
  it('hello_world template has no body parameters', () => {
    const p = buildWhatsAppPayload('923001234567', 'ignored', { templateName: 'hello_world', templateLang: 'en_US' });
    expect(p).toEqual({
      messaging_product: 'whatsapp',
      to: '923001234567',
      type: 'template',
      template: { name: 'hello_world', language: { code: 'en_US' } },
    });
  });
  it('custom template carries the body as the {{1}} parameter', () => {
    const p = buildWhatsAppPayload('923001234567', 'Fee Rs 2,250 baqi hai', { templateName: 'fee_reminder', templateLang: 'ur' });
    expect(p.type).toBe('template');
    expect(p.template.name).toBe('fee_reminder');
    expect(p.template.language.code).toBe('ur');
    expect(p.template.components).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: 'Fee Rs 2,250 baqi hai' }] },
    ]);
  });
  it('no template -> free-form text payload', () => {
    const p = buildWhatsAppPayload('923001234567', 'Assalam o alaikum', {});
    expect(p).toEqual({
      messaging_product: 'whatsapp',
      to: '923001234567',
      type: 'text',
      text: { body: 'Assalam o alaikum' },
    });
  });
  it('template language defaults to en_US', () => {
    const p = buildWhatsAppPayload('923001234567', 'x', { templateName: 'hello_world' });
    expect(p.template.language.code).toBe('en_US');
  });
});

describe('whatsapp send', () => {
  it('posts to the Graph API with bearer token and returns messageId', async () => {
    const cap: { url?: string; init?: any } = {};
    const res = await sendWhatsApp('0300-1234567', 'hello', {
      ...cfg,
      templateName: 'hello_world',
      fetchImpl: mockFetch(200, { messages: [{ id: 'wamid.TEST123' }] }, cap) as any,
    });
    expect(res.ok).toBe(true);
    expect(res.provider).toBe('whatsapp-cloud');
    expect(res.to).toBe('923001234567');
    expect(res.messageId).toBe('wamid.TEST123');
    expect(cap.url).toBe('https://graph.facebook.com/v21.0/1556184207572600/messages');
    expect(cap.init.headers.Authorization).toBe('Bearer test-token');
    expect(JSON.parse(cap.init.body).type).toBe('template');
  });

  it('surfaces Meta error code + message (131047 re-engagement)', async () => {
    const res = await sendWhatsApp('03001234567', 'hi', {
      ...cfg,
      fetchImpl: mockFetch(400, {
        error: { code: 131047, message: 'Re-engagement message', error_data: { details: 'More than 24 hours have passed' } },
      }) as any,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('WhatsApp API error: 131047');
    expect(res.error).toContain('Re-engagement message');
    expect(res.to).toBe('923001234567');
  });

  it('missing config and invalid phone fail without a network call', async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      throw new Error('should not be called');
    }) as any;
    expect((await sendWhatsApp('03001234567', 'hi', { accessToken: 'x', fetchImpl })).ok).toBe(false);
    expect((await sendWhatsApp('03001234567', 'hi', { phoneNumberId: '1', fetchImpl })).ok).toBe(false);
    const bad = await sendWhatsApp('123', 'hi', { ...cfg, fetchImpl });
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain('Invalid recipient phone');
    expect(called).toBe(false);
  });

  it('network failure returns a network error', async () => {
    const res = await sendWhatsApp('03001234567', 'hi', {
      ...cfg,
      fetchImpl: (async () => {
        throw new Error('socket hang up');
      }) as any,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('network: socket hang up');
  });
});

describe('whatsapp dispatch + log', () => {
  it('builds a sent log row with to/provider/template/messageId', async () => {
    const { result, logEntry } = await dispatchWhatsAppAlert({
      settings: { waEnabled: true, waPhoneNumberId: cfg.phoneNumberId, waAccessToken: cfg.accessToken, waTemplateName: 'fee_reminder', waTemplateLang: 'ur' },
      recipient: '0300-1234567',
      body: 'Fee reminder body',
      kind: 'fee_reminder',
      fetchImpl: mockFetch(200, { messages: [{ id: 'wamid.ABC' }] }) as any,
      nowIso: '2026-12-20T08:00:00.000Z',
    });
    expect(result.ok).toBe(true);
    expect(logEntry).toMatchObject({
      to: '923001234567',
      provider: 'whatsapp-cloud',
      template: 'fee_reminder',
      status: 'sent',
      messageId: 'wamid.ABC',
      kind: 'fee_reminder',
      at: '2026-12-20T08:00:00.000Z',
    });
    expect(logEntry.error).toBeUndefined();
  });

  it('builds a failed log row carrying the Meta error', async () => {
    const { logEntry } = await dispatchWhatsAppAlert({
      settings: { waPhoneNumberId: cfg.phoneNumberId, waAccessToken: cfg.accessToken },
      recipient: '03001234567',
      body: 'hi',
      kind: 'test',
      fetchImpl: mockFetch(401, { error: { code: 190, message: 'Invalid OAuth access token' } }) as any,
    });
    expect(logEntry.status).toBe('failed');
    expect(logEntry.template).toBe('text');
    expect(logEntry.error).toContain('190');
    expect(logEntry.messageId).toBeNull();
  });

  it('log row for an invalid number keeps the raw recipient visible', () => {
    const entry = buildWhatsAppLogEntry(
      { ok: false, provider: 'whatsapp-cloud', templateUsed: '', error: 'Invalid recipient phone: 123' },
      { kind: 'test', body: 'x', recipientRaw: '123' }
    );
    expect(entry.to).toBe('123');
    expect(entry.status).toBe('failed');
  });

  it('isWhatsAppEnabled requires toggle + phone id + token', () => {
    expect(isWhatsAppEnabled(null)).toBe(false);
    expect(isWhatsAppEnabled({ waEnabled: false, waPhoneNumberId: '1', waAccessToken: 'x' })).toBe(false);
    expect(isWhatsAppEnabled({ waEnabled: true, waPhoneNumberId: '', waAccessToken: 'x' })).toBe(false);
    expect(isWhatsAppEnabled({ waEnabled: true, waPhoneNumberId: '1', waAccessToken: '' })).toBe(false);
    expect(isWhatsAppEnabled({ waEnabled: true, waPhoneNumberId: '1', waAccessToken: 'x' })).toBe(true);
  });

  it('settings secret merge preserves the WhatsApp token on blank/redacted pulls', () => {
    const merged = mergeSettingsSecrets({ waAccessToken: '***REDACTED***', waEnabled: true }, { waAccessToken: 'real-token' });
    expect(merged.waAccessToken).toBe('real-token');
    const merged2 = mergeSettingsSecrets({ waAccessToken: 'new-token' }, { waAccessToken: 'real-token' });
    expect(merged2.waAccessToken).toBe('new-token');
  });
});

describe('reminder queue send marking', () => {
  const queue: FeeReminder[] = [
    {
      id: 'r1', studentId: 1, studentName: 'Ahmed QA', admissionNo: 'STD-0001', className: 'Grade 4',
      guardianPhone: '03001234567', channel: 'WhatsApp', message: 'Fee baqi hai', amountDue: 2250,
      oldestPeriodLabel: 'Dec 2026', priority: 'High', status: 'pending',
      createdAt: '2026-12-20T00:00:00.000Z', forPeriod: '2026-12',
    },
  ];

  it('success marks Sent with message id and clears the error', () => {
    const next = applyReminderSendResult(queue, 'r1', { ok: true, messageId: 'wamid.X' }, '2026-12-20T09:00:00.000Z');
    expect(next[0].status).toBe('sent');
    expect(next[0].resolvedAt).toBe('2026-12-20T09:00:00.000Z');
    expect(next[0].waMessageId).toBe('wamid.X');
    expect(next[0].lastError).toBeUndefined();
  });

  it('failure keeps the reminder queued and records the error', () => {
    const next = applyReminderSendResult(queue, 'r1', { ok: false, error: 'WhatsApp API error: 131047 Re-engagement message' });
    expect(next[0].status).toBe('pending');
    expect(next[0].lastError).toContain('131047');
    expect(next[0].resolvedAt).toBeUndefined();
  });

  it('other rows are untouched', () => {
    const two = [...queue, { ...queue[0], id: 'r2' }];
    const next = applyReminderSendResult(two, 'r1', { ok: true, messageId: 'wamid.X' });
    expect(next[1].status).toBe('pending');
  });
});

describe('whatsapp template param sanitization', () => {
  it('trims and collapses whitespace/newlines/tabs', () => {
    expect(sanitizeTemplateParam('  Muhammad   Ahmed ')).toBe('Muhammad Ahmed');
    expect(sanitizeTemplateParam('line one\nline\ttwo\r\nthree')).toBe('line one line two three');
  });
  it('empty and nullish values become -', () => {
    expect(sanitizeTemplateParam('')).toBe('-');
    expect(sanitizeTemplateParam('   \n ')).toBe('-');
    expect(sanitizeTemplateParam(null)).toBe('-');
    expect(sanitizeTemplateParam(undefined)).toBe('-');
  });
  it('caps at 1024 chars and accepts numbers', () => {
    expect(sanitizeTemplateParam('a'.repeat(2000))).toHaveLength(1024);
    expect(sanitizeTemplateParam(2250)).toBe('2250');
    expect(sanitizeTemplateParam(0)).toBe('0');
  });
});

describe('whatsapp param formatting', () => {
  it('amounts are comma-formatted without Rs', () => {
    expect(formatWaAmount(2250)).toBe('2,250');
    expect(formatWaAmount(1750)).toBe('1,750');
    expect(formatWaAmount(0)).toBe('0');
    expect(formatWaAmount(100000)).toBe('100,000');
    expect(formatWaAmount('not-a-number')).toBe('-');
  });
  it('months read like December 2026', () => {
    expect(formatWaMonth(12, 2026)).toBe('December 2026');
    expect(formatWaMonth(1, 2027)).toBe('January 2027');
    expect(formatWaMonth(13, 2026)).toBe('-');
    expect(formatWaMonth(0, 2026)).toBe('-');
  });
  it('dates read like 10 December 2026', () => {
    expect(formatWaDate('2026-12-10')).toBe('10 December 2026');
    expect(formatWaDate('2026-12-20')).toBe('20 December 2026');
    expect(formatWaDate('2027-01-05')).toBe('5 January 2027');
    expect(formatWaDate('')).toBe('-');
    expect(formatWaDate('10/12/2026')).toBe('-');
    expect(formatWaDate('2026-13-40')).toBe('-');
  });
  it('period keys parse to month/year', () => {
    expect(parseWaPeriod('2026-12')).toEqual({ month: 12, year: 2026 });
    expect(parseWaPeriod('2026-13')).toBeNull();
    expect(parseWaPeriod('Dec 2026')).toBeNull();
    expect(parseWaPeriod('')).toBeNull();
  });
});

describe('whatsapp per-event param builders (pack order)', () => {
  it('fee_reminder: parent, school, student, month, amount, due date', () => {
    expect(
      buildFeeReminderParams({
        parentName: 'Muhammad Ahmed',
        schoolName: 'Jinn QA Test School',
        studentName: 'Bilal Ahmed',
        month: 12,
        year: 2026,
        amountDue: 2250,
        dueDateIso: '2026-12-10',
      })
    ).toEqual(['Muhammad Ahmed', 'Jinn QA Test School', 'Bilal Ahmed', 'December 2026', '2,250', '10 December 2026']);
  });
  it('fee_received: parent, student, month, amount, school, receipt', () => {
    expect(
      buildFeeReceivedParams({
        parentName: 'Muhammad Ahmed',
        studentName: 'Bilal Ahmed',
        month: 12,
        year: 2026,
        amount: 2250,
        schoolName: 'Jinn QA Test School',
        receiptNo: 'FEE-261220001',
      })
    ).toEqual(['Muhammad Ahmed', 'Bilal Ahmed', 'December 2026', '2,250', 'Jinn QA Test School', 'FEE-261220001']);
  });
  it('student_absent: parent, school, student, date', () => {
    expect(
      buildStudentAbsentParams({
        parentName: 'Muhammad Ahmed',
        schoolName: 'Jinn QA Test School',
        studentName: 'Bilal Ahmed',
        dateIso: '2026-12-20',
      })
    ).toEqual(['Muhammad Ahmed', 'Jinn QA Test School', 'Bilal Ahmed', '20 December 2026']);
  });
  it('blank names sanitize to - instead of breaking the send', () => {
    const params = buildFeeReceivedParams({
      parentName: '  ',
      studentName: 'Bilal\nAhmed',
      month: 12,
      year: 2026,
      amount: 1000,
      schoolName: undefined,
      receiptNo: '',
    });
    expect(params).toEqual(['-', 'Bilal Ahmed', 'December 2026', '1,000', '-', '-']);
  });
  it('body texts render the pack sentences', () => {
    expect(feeReminderBodyText(['Muhammad Ahmed', 'Jinn QA Test School', 'Bilal Ahmed', 'December 2026', '2,250', '10 December 2026'])).toBe(
      'Assalam-o-Alaikum Muhammad Ahmed, ye Jinn QA Test School ki taraf se fee reminder hai. Bilal Ahmed ki December 2026 ki fee Rs 2,250 hai, jis ki akhri tareekh 10 December 2026 hai. Barah-e-karam waqt par adaigi kar dein. Shukriya.'
    );
    expect(feeReceivedBodyText(['Muhammad Ahmed', 'Bilal Ahmed', 'December 2026', '2,250', 'Jinn QA Test School', 'FEE-261220001'])).toBe(
      'Assalam-o-Alaikum Muhammad Ahmed, Bilal Ahmed ki December 2026 ki fee Rs 2,250 Jinn QA Test School ko mil gayi hai. Receipt number FEE-261220001 hai. Shukriya.'
    );
    expect(studentAbsentBodyText(['Muhammad Ahmed', 'Jinn QA Test School', 'Bilal Ahmed', '20 December 2026'])).toBe(
      'Assalam-o-Alaikum Muhammad Ahmed, ye Jinn QA Test School ki taraf se ittila hai ke Bilal Ahmed aaj 20 December 2026 ko school me ghair hazir hai. Agar koi wajah hai to school office ko bata dein. Shukriya.'
    );
  });
});

describe('whatsapp multi-variable payloads', () => {
  it('ordered params map to {{1}}..{{n}} in order', () => {
    const p = buildWhatsAppPayload('923001234567', 'body ignored for params', {
      templateName: 'fee_reminder',
      templateLang: 'ur',
      params: ['Muhammad Ahmed', 'Jinn QA Test School', 'Bilal Ahmed', 'December 2026', '2,250', '10 December 2026'],
    });
    expect(p.template.components).toEqual([
      {
        type: 'body',
        parameters: [
          { type: 'text', text: 'Muhammad Ahmed' },
          { type: 'text', text: 'Jinn QA Test School' },
          { type: 'text', text: 'Bilal Ahmed' },
          { type: 'text', text: 'December 2026' },
          { type: 'text', text: '2,250' },
          { type: 'text', text: '10 December 2026' },
        ],
      },
    ]);
  });
  it('params are sanitized in the payload', () => {
    const p = buildWhatsAppPayload('923001234567', 'x', {
      templateName: 'student_absent',
      params: ['  A\n B ', '', 'Bilal', '20 December 2026'],
    });
    expect(p.template.components[0].parameters.map((x: any) => x.text)).toEqual(['A B', '-', 'Bilal', '20 December 2026']);
  });
  it('hello_world never receives parameters', () => {
    const p = buildWhatsAppPayload('923001234567', 'x', { templateName: 'hello_world', params: ['a', 'b'] });
    expect(p.template.components).toBeUndefined();
  });
  it('explicitly empty params omit components; absent params keep legacy {{1}}', () => {
    const empty = buildWhatsAppPayload('923001234567', 'body text', { templateName: 'fee_received', params: [] });
    expect(empty.template.components).toBeUndefined();
    const legacy = buildWhatsAppPayload('923001234567', 'body text', { templateName: 'fee_received' });
    expect(legacy.template.components).toEqual([{ type: 'body', parameters: [{ type: 'text', text: 'body text' }] }]);
  });
  it('sendWhatsApp forwards params to the Graph payload', async () => {
    const cap: { url?: string; init?: any } = {};
    const res = await sendWhatsApp('03001234567', 'preview', {
      ...cfg,
      templateName: 'fee_received',
      templateLang: 'ur',
      params: ['Muhammad Ahmed', 'Bilal Ahmed', 'December 2026', '2,250', 'Jinn QA Test School', 'FEE-1'],
      fetchImpl: mockFetch(200, { messages: [{ id: 'wamid.P' }] }, cap) as any,
    });
    expect(res.ok).toBe(true);
    expect(res.templateUsed).toBe('fee_received');
    const sent = JSON.parse(cap.init.body);
    expect(sent.template.name).toBe('fee_received');
    expect(sent.template.components[0].parameters).toHaveLength(6);
    expect(sent.template.components[0].parameters[5]).toEqual({ type: 'text', text: 'FEE-1' });
  });
});

describe('whatsapp per-event template resolution', () => {
  const base = { waTemplateName: 'hello_world', waTemplateFeeReminder: 'fee_reminder', waTemplateFeeReceived: 'fee_received', waTemplateStudentAbsent: 'student_absent' };
  it('pack defaults are the pack template names', () => {
    expect(WA_TEMPLATE_DEFAULTS).toEqual({ fee_reminder: 'fee_reminder', fee_received: 'fee_received', student_absent: 'student_absent' });
  });
  it('per-event name wins for its event', () => {
    expect(resolveWhatsAppTemplate(base, 'fee_reminder')).toBe('fee_reminder');
    expect(resolveWhatsAppTemplate(base, 'fee_received')).toBe('fee_received');
    expect(resolveWhatsAppTemplate(base, 'student_absent')).toBe('student_absent');
  });
  it('blank per-event field falls back to the single template field', () => {
    expect(resolveWhatsAppTemplate({ ...base, waTemplateFeeReminder: '' }, 'fee_reminder')).toBe('hello_world');
    expect(resolveWhatsAppTemplate({ ...base, waTemplateFeeReceived: '   ' }, 'fee_received')).toBe('hello_world');
    expect(resolveWhatsAppTemplate({ waTemplateName: 'custom_tpl' }, 'student_absent')).toBe('custom_tpl');
  });
  it('test and unknown kinds use the single template field', () => {
    expect(resolveWhatsAppTemplate(base, 'test')).toBe('hello_world');
    expect(resolveWhatsAppTemplate(base)).toBe('hello_world');
    expect(resolveWhatsAppTemplate(null, 'fee_reminder')).toBe('');
  });
  it('dispatch sends the per-event template and logs its actual name', async () => {
    const cap: { url?: string; init?: any } = {};
    const { result, logEntry } = await dispatchWhatsAppAlert({
      settings: { waEnabled: true, waPhoneNumberId: cfg.phoneNumberId, waAccessToken: cfg.accessToken, waTemplateName: 'hello_world', waTemplateLang: 'ur', waTemplateFeeReceived: 'fee_received' },
      recipient: '0300-1234567',
      body: 'preview body',
      kind: 'fee_received',
      params: ['Muhammad Ahmed', 'Bilal Ahmed', 'December 2026', '2,250', 'Jinn QA Test School', 'FEE-1'],
      fetchImpl: mockFetch(200, { messages: [{ id: 'wamid.FR' }] }, cap) as any,
    });
    expect(result.ok).toBe(true);
    expect(result.templateUsed).toBe('fee_received');
    expect(logEntry.template).toBe('fee_received');
    expect(logEntry.kind).toBe('fee_received');
    const sent = JSON.parse(cap.init.body);
    expect(sent.template.name).toBe('fee_received');
    expect(sent.template.components[0].parameters).toHaveLength(6);
  });
  it('dispatch with blank per-event field falls back and hello_world drops params', async () => {
    const cap: { url?: string; init?: any } = {};
    const { logEntry } = await dispatchWhatsAppAlert({
      settings: { waEnabled: true, waPhoneNumberId: cfg.phoneNumberId, waAccessToken: cfg.accessToken, waTemplateName: 'hello_world', waTemplateFeeReminder: '' },
      recipient: '03001234567',
      body: 'reminder body',
      kind: 'fee_reminder',
      params: ['a', 'b', 'c', 'd', 'e', 'f'],
      fetchImpl: mockFetch(200, { messages: [{ id: 'wamid.HW' }] }, cap) as any,
    });
    expect(logEntry.template).toBe('hello_world');
    expect(JSON.parse(cap.init.body).template.components).toBeUndefined();
  });
  it('test dispatch keeps the legacy single-template behavior', async () => {
    const cap: { url?: string; init?: any } = {};
    const { logEntry } = await dispatchWhatsAppAlert({
      settings: { waEnabled: true, waPhoneNumberId: cfg.phoneNumberId, waAccessToken: cfg.accessToken, waTemplateName: 'fee_reminder', waTemplateLang: 'ur' },
      recipient: '03001234567',
      body: 'Test message',
      kind: 'test',
      fetchImpl: mockFetch(200, { messages: [{ id: 'wamid.T' }] }, cap) as any,
    });
    expect(logEntry.template).toBe('fee_reminder');
    expect(JSON.parse(cap.init.body).template.components).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: 'Test message' }] },
    ]);
  });
});

describe('whatsapp fee_received auto-send gate', () => {
  const live = { waEnabled: true, waPhoneNumberId: '1', waAccessToken: 'x' };
  it('default OFF: no auto-send without the toggle', () => {
    expect(shouldAutoSendFeeReceived(live)).toBe(false);
    expect(shouldAutoSendFeeReceived({ ...live, waAutoFeeReceived: false })).toBe(false);
  });
  it('toggle ON + live WhatsApp allows auto-send', () => {
    expect(shouldAutoSendFeeReceived({ ...live, waAutoFeeReceived: true })).toBe(true);
  });
  it('toggle ON but WhatsApp not live still blocks auto-send', () => {
    expect(shouldAutoSendFeeReceived({ ...live, waEnabled: false, waAutoFeeReceived: true })).toBe(false);
    expect(shouldAutoSendFeeReceived({ ...live, waAccessToken: '', waAutoFeeReceived: true })).toBe(false);
    expect(shouldAutoSendFeeReceived(null)).toBe(false);
  });
});
