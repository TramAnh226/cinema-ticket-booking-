import { expect, it } from 'vitest';
import { movieChanges, movieDefaults, movieFormSchema, movieSlug } from '../lib/movieForm';

const a = '00000000-0000-4000-8000-000000000001';
const b = '00000000-0000-4000-8000-000000000002';
const initial = movieDefaults({
  title: 'Đảo',
  slug: 'dao',
  durationMinutes: 95,
  status: 'coming_soon',
  genres: [{ id: a }, { id: b }],
  language: 'vi',
});
const parse = (patch) => movieFormSchema.parse({ ...initial, ...patch });

it.each([
  ['  Đảo — mùa 2! ', 'dao-mua-2'],
  ['Dune: Part II / 2026', 'dune-part-ii-2026'],
  ['🎬 ...', ''],
])('chuẩn hóa slug của %s', (title, expected) => {
  expect(movieSlug(title)).toBe(expected);
});

it('không gửi lại thể loại khi chỉ thay đổi thứ tự', () => {
  expect(movieChanges(initial, parse({ genreIds: [b, a] }))).toBeNull();
});

it('gửi toàn bộ lựa chọn còn lại khi bỏ một thể loại', () => {
  expect(movieChanges(initial, parse({ genreIds: [b] }))).toEqual({ genreIds: [b] });
});

it('bỏ qua thay đổi chỉ gồm khoảng trắng và định dạng số', () => {
  expect(movieChanges(initial, parse({ language: ' vi ', durationMinutes: '095' }))).toBeNull();
});

it('chuyển khoảng trắng thành null khi xóa ngôn ngữ', () => {
  expect(movieChanges(initial, parse({ language: '  ' }))).toEqual({ language: null });
});

it('từ chối thời lượng lẻ', () => {
  expect(movieFormSchema.safeParse({ ...initial, durationMinutes: '90.5' }).success).toBe(false);
});
