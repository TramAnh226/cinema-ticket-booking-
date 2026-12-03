import QRCode from 'qrcode';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function generateQrDataUrl(text) {
  return QRCode.toDataURL(text, { width: 220, margin: 1 });
}
