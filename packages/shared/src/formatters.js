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
