import { describe, expect, it } from 'vitest';
import { guestCheckoutInfoSchema } from '../src/index.js';

const guest = { fullName: 'Nguyễn An', email: 'an@example.com', phone: '0901234567' };

describe('guestCheckoutInfoSchema', () => {
  it('trims all contact fields and lowercases the ticket email', () => {
    const contact = guestCheckoutInfoSchema.parse({
      fullName: '  Nguyễn An ',
      email: ' AN@Example.COM ',
      phone: ' 0901234567 ',
    });
    expect(contact).toEqual(guest);
  });

  it('preserves the +84 prefix on a valid phone number', () => {
    const contact = { ...guest, phone: '+84901234567' };
    expect(guestCheckoutInfoSchema.parse(contact)).toEqual(contact);
  });

  it('reports all three required fields when the guest submits a blank form', () => {
    const result = guestCheckoutInfoSchema.safeParse({ fullName: '', email: '', phone: '' });
    expect(result.success).toBe(false);
    const fields = new Set(result.error.issues.map((issue) => issue.path[0]));
    expect(fields).toEqual(new Set(['fullName', 'email', 'phone']));
  });

  it.each([
    ['a name shorter than two characters after trimming', 'fullName', ' A '],
    ['a name longer than 100 characters', 'fullName', 'A'.repeat(101)],
    ['an email without a domain', 'email', 'an@'],
    ['a phone number without a 0 or +84 prefix', 'phone', '9012345678'],
    ['a phone number with too few digits', 'phone', '090123456'],
    ['a phone number with too many digits', 'phone', '090123456789'],
    ['a phone number containing the letter O instead of zero', 'phone', '09012345O7'],
  ])('rejects %s', (_, field, value) => {
    const result = guestCheckoutInfoSchema.safeParse({ ...guest, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});
