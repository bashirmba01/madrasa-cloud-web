import { describe, it, expect } from 'vitest';
import {
  normalizePhone,
  buildWhatsAppPayload,
  sendWhatsApp,
  dispatchWhatsAppAlert,
  buildWhatsAppLogEntry,
  isWhatsAppEnabled,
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
