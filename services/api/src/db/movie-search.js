// PostgreSQL and JavaScript use the same Vietnamese accent folding for search.
const accented = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';
const plain = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';

export function normalizeMovieSearch(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

export function escapeMovieSearch(value) {
  return normalizeMovieSearch(value).replace(/[!%_]/g, '!$&');
}

// Only these two internal column identifiers are allowed in the indexed expression.
export function movieSearchExpression(column) {
  if (!['title', 'original_title'].includes(column)) throw new Error('Invalid search column');
  return `translate(lower(normalize(${column}, NFC)), '${accented}', '${plain}')`;
}
