// Dữ liệu demo giả lập cho môi trường phát triển (gồm phòng Screen 3 có lối đi và ghế tắt); chạy idempotent bằng onConflict().ignore(), không xóa dữ liệu sẵn có.

// Khớp CHECK chk_seats_seat_type; không import từ packages/shared để seed chạy độc lập với thư mục gốc repo.
const SEAT_TYPES = { NORMAL: 'normal', VIP: 'vip', COUPLE: 'couple' };

const DEMO_CINEMAS = [
  {
    name: 'Cinema Demo Quan 1',
    slug: 'cinema-demo-quan-1',
    address: '123 Le Loi, Ben Thanh, Quan 1',
    city: 'Ho Chi Minh City',
    phone: null,
    is_active: true,
  },
  {
    name: 'Cinema Demo Thu Duc',
    slug: 'cinema-demo-thu-duc',
    address: '240 Vo Van Ngan, Binh Tho, Thu Duc',
    city: 'Ho Chi Minh City',
    phone: null,
    is_active: true,
  },
];

const SCREEN_NAMES = ['Screen 1', 'Screen 2'];

const ROW_SEAT_TYPES = [
  { row: 'A', seatType: SEAT_TYPES.NORMAL },
  { row: 'B', seatType: SEAT_TYPES.NORMAL },
  { row: 'C', seatType: SEAT_TYPES.VIP },
  { row: 'D', seatType: SEAT_TYPES.VIP },
  { row: 'E', seatType: SEAT_TYPES.COUPLE },
];

const COLUMNS_PER_ROW = 11;

// Phòng mẫu cho test quy tắc ghế lẻ (E2): bỏ cột 6 làm lối đi và giữ nguyên col_number gốc cho ghế tắt.
const SAMPLE_SCREEN_NAME = 'Screen 3';
const SAMPLE_AISLE_COLUMNS = [6];
const SAMPLE_INACTIVE_SEATS = [
  { row: 'B', col: 3 },
  { row: 'D', col: 9 },
];

const FORMAT_SURCHARGES = [
  { format: '2D', format_surcharge: 0 },
  { format: '3D', format_surcharge: 20000 },
  { format: 'IMAX', format_surcharge: 40000 },
];

const DAY_BASE_PRICES = [
  { day_type: 'weekday', base_price: 75000 },
  { day_type: 'weekend', base_price: 90000 },
];

// Khớp DEFAULT_SEAT_MULTIPLIERS trong packages/shared/src/seat-rules.js
const VIP_MULTIPLIER = 1.25;
const COUPLE_MULTIPLIER = 2.1;

const DEMO_COMBOS = [
  {
    name: 'Combo Solo',
    slug: 'combo-solo',
    description: '1 bắp vừa và 1 nước ngọt vừa',
    price: 65000,
    image_url: null,
    is_active: true,
  },
  {
    name: 'Combo Couple',
    slug: 'combo-couple',
    description: '1 bắp lớn và 2 nước ngọt vừa',
    price: 109000,
    image_url: null,
    is_active: true,
  },
  {
    name: 'Combo Family',
    slug: 'combo-family',
    description: '2 bắp lớn và 4 nước ngọt vừa',
    price: 169000,
    image_url: null,
    is_active: true,
  },
  {
    name: 'Popcorn Large',
    slug: 'popcorn-large',
    description: '1 bắp rang bơ cỡ lớn',
    price: 55000,
    image_url: null,
    is_active: true,
  },
];

export async function seed(knex) {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error(
      'Refusing to run demo master data seed in production without ALLOW_DEMO_SEED=true',
    );
  }

  await knex('cinemas').insert(DEMO_CINEMAS).onConflict(['slug']).ignore();

  const cinemaRows = await knex('cinemas')
    .whereIn(
      'slug',
      DEMO_CINEMAS.map((c) => c.slug),
    )
    .select('id', 'slug');

  const screenRowsToInsert = [];
  for (const cinema of cinemaRows) {
    for (const screenName of SCREEN_NAMES) {
      screenRowsToInsert.push({
        cinema_id: cinema.id,
        name: screenName,
        is_active: true,
      });
    }
  }

  await knex('screens').insert(screenRowsToInsert).onConflict(['cinema_id', 'name']).ignore();

  const screenRows = await knex('screens')
    .whereIn(
      'cinema_id',
      cinemaRows.map((c) => c.id),
    )
    .whereIn('name', SCREEN_NAMES)
    .select('id', 'cinema_id', 'name');

  const seatRowsToInsert = [];
  for (const screen of screenRows) {
    for (const { row, seatType } of ROW_SEAT_TYPES) {
      for (let col = 1; col <= COLUMNS_PER_ROW; col += 1) {
        seatRowsToInsert.push({
          screen_id: screen.id,
          row_label: row,
          col_number: col,
          seat_type: seatType,
          is_active: true,
        });
      }
    }
  }

  await knex('seats')
    .insert(seatRowsToInsert)
    .onConflict(['screen_id', 'row_label', 'col_number'])
    .ignore();

  const sampleScreensToInsert = cinemaRows.map((cinema) => ({
    cinema_id: cinema.id,
    name: SAMPLE_SCREEN_NAME,
    is_active: true,
  }));

  await knex('screens')
    .insert(sampleScreensToInsert)
    .onConflict(['cinema_id', 'name'])
    .ignore();

  const sampleScreenRows = await knex('screens')
    .whereIn(
      'cinema_id',
      cinemaRows.map((c) => c.id),
    )
    .where('name', SAMPLE_SCREEN_NAME)
    .select('id', 'cinema_id', 'name');

  const aisleSet = new Set(SAMPLE_AISLE_COLUMNS);
  const inactiveSet = new Set(SAMPLE_INACTIVE_SEATS.map((s) => `${s.row}:${s.col}`));
  const sampleSeatRowsToInsert = [];

  for (const screen of sampleScreenRows) {
    for (const { row, seatType } of ROW_SEAT_TYPES) {
      for (let col = 1; col <= COLUMNS_PER_ROW; col += 1) {
        if (aisleSet.has(col)) continue;
        sampleSeatRowsToInsert.push({
          screen_id: screen.id,
          row_label: row,
          col_number: col,
          seat_type: seatType,
          is_active: !inactiveSet.has(`${row}:${col}`),
        });
      }
    }
  }

  await knex('seats')
    .insert(sampleSeatRowsToInsert)
    .onConflict(['screen_id', 'row_label', 'col_number'])
    .ignore();

  const pricingRulesToInsert = [];
  for (const { format, format_surcharge } of FORMAT_SURCHARGES) {
    for (const { day_type, base_price } of DAY_BASE_PRICES) {
      pricingRulesToInsert.push({
        format,
        day_type,
        base_price,
        format_surcharge,
        vip_multiplier: VIP_MULTIPLIER,
        couple_multiplier: COUPLE_MULTIPLIER,
      });
    }
  }

  await knex('pricing_rules')
    .insert(pricingRulesToInsert)
    .onConflict(['format', 'day_type'])
    .ignore();

  await knex('combos').insert(DEMO_COMBOS).onConflict(['slug']).ignore();
}
