import { CURRENCY, TIMEZONE } from './constants.js';

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: CURRENCY,
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatVND(amount) {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return vndFormatter.format(0);
  }
  return vndFormatter.format(Math.round(numeric));
}

export function formatDateVN(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return dateFormatter.format(date);
}

export function formatTimeVN(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return timeFormatter.format(date);
}

export function formatDateTimeVN(dateInput) {
  return `${formatDateVN(dateInput)} ${formatTimeVN(dateInput)}`;
}

export function maskEmail(email) {
  const value = String(email ?? '').trim();
  const atIdx = value.indexOf('@');
  if (atIdx <= 0) return '';
  const local = value.slice(0, atIdx);
  const domain = value.slice(atIdx);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***${domain}`;
}

export function maskPhone(phone) {
  const value = String(phone ?? '').trim();
  if (!value) return '';
  if (value.length <= 4) return '*'.repeat(value.length);
  if (value.length <= 7) {
    return `${value.slice(0, 2)}***${value.slice(-2)}`;
  }
  return `${value.slice(0, 3)}***${value.slice(-4)}`;
}

export function maskFullName(fullName) {
  const value = String(fullName ?? '').trim();
  if (!value) return '';
  const parts = value.split(/\s+/);
  return parts
    .map((part, idx) => {
      if (part.length <= 1) return '*';
      if (idx === parts.length - 1 && parts.length > 1) {
        return `${part[0]}${'*'.repeat(Math.max(1, part.length - 1))}`;
      }
      return `${part.slice(0, Math.min(2, part.length))}***`;
    })
    .join(' ');
}
