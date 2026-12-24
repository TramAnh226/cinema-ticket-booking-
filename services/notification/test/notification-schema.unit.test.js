import { describe, expect, it } from 'vitest';
import { sendNotificationSchema } from '../src/services/notification.service.js';

describe('Notification envelope schema unit', () => {
  it('defaults template and data', () => expect(sendNotificationSchema.parse({ to: 'guest@example.com' })).toEqual({ to: 'guest@example.com', template: 'verify-email', data: {} }));
  it('trims recipient whitespace', () => expect(sendNotificationSchema.parse({ to: ' guest@example.com ' }).to).toBe('guest@example.com'));
  it.each(['verify-email', 'ticket-issued', 'booking-cancelled', 'reset-password'])('accepts supported template %s', (template) => {
    expect(sendNotificationSchema.parse({ to: 'guest@example.com', template, data: { fullName: 'Nguyên' } })).toMatchObject({ template, data: { fullName: 'Nguyên' } });
  });
  it.each([
    {}, { to: 'invalid' }, { to: '' }, { to: 123 },
    { to: 'guest@example.com', template: 'unsupported' },
    { to: 'guest@example.com', data: [] },
    { to: 'guest@example.com', data: null },
    { to: 'guest@example.com', extra: true },
  ])('rejects an invalid envelope %j', (input) => expect(sendNotificationSchema.safeParse(input).success).toBe(false));
});
