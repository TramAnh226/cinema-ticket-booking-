import { db } from '../db/knex.js';

const CINEMA_COLUMNS = {
  name: 'name',
  slug: 'slug',
  address: 'address',
  city: 'city',
  phone: 'phone',
  isActive: 'is_active',
};

const SCREEN_COLUMNS = {
  cinemaId: 'cinema_id',
  name: 'name',
  isActive: 'is_active',
};

const SEAT_COLUMNS = {
  seatType: 'seat_type',
  isActive: 'is_active',
};

const PRICING_RULE_COLUMNS = {
  format: 'format',
  dayType: 'day_type',
  basePrice: 'base_price',
  formatSurcharge: 'format_surcharge',
  vipMultiplier: 'vip_multiplier',
  coupleMultiplier: 'couple_multiplier',
};

const COMBO_COLUMNS = {
  name: 'name',
  slug: 'slug',
  description: 'description',
  price: 'price',
  imageUrl: 'image_url',
  isActive: 'is_active',
};

function mapWriteColumns(input, columnMap) {
  return Object.fromEntries(
    Object.entries(columnMap)
      .filter(([field]) => Object.hasOwn(input, field))
      .map(([field, column]) => [column, input[field]]),
  );
}

function toCinemaDto(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    address: row.address,
    city: row.city,
    phone: row.phone ?? null,
    isActive: Boolean(row.is_active),
  };
}

function toScreenDto(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    cinemaId: row.cinema_id,
    name: row.name,
    isActive: Boolean(row.is_active),
  };
}

function toSeatDto(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    screenId: row.screen_id,
    rowLabel: row.row_label,
    colNumber: row.col_number,
    seatType: row.seat_type,
    isActive: Boolean(row.is_active),
  };
}

function toPricingRuleDto(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    format: row.format,
    dayType: row.day_type,
    basePrice: Number(row.base_price),
    formatSurcharge: Number(row.format_surcharge),
    vipMultiplier: Number(row.vip_multiplier),
    coupleMultiplier: Number(row.couple_multiplier),
  };
}

function toComboDto(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? null,
    price: Number(row.price),
    imageUrl: row.image_url ?? null,
    isActive: Boolean(row.is_active),
  };
}

export function createMasterDataModel(connection = db) {
  const cinemaFields = ['id', 'name', 'slug', 'address', 'city', 'phone', 'is_active'];
  const screenFields = ['id', 'cinema_id', 'name', 'is_active'];
  const seatFields = ['id', 'screen_id', 'row_label', 'col_number', 'seat_type', 'is_active'];
  const pricingRuleFields = [
    'id',
    'format',
    'day_type',
    'base_price',
    'format_surcharge',
    'vip_multiplier',
    'couple_multiplier',
  ];
  const comboFields = ['id', 'name', 'slug', 'description', 'price', 'image_url', 'is_active'];

  return {
    async listCinemas({ page, pageSize, city, isActive }) {
      const filter = (query) => {
        query.where('is_active', isActive);
        if (city) query.where('city', city);
      };

      const [rows, totalRow] = await Promise.all([
        connection('cinemas')
          .select(cinemaFields)
          .modify(filter)
          .orderBy('name')
          .orderBy('id')
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        connection('cinemas').modify(filter).count('* as total').first(),
      ]);

      return { data: rows.map(toCinemaDto), total: Number(totalRow.total) };
    },

    async findCinemaById(id) {
      const row = await connection('cinemas').select(cinemaFields).where({ id }).first();
      return toCinemaDto(row);
    },

    async createCinema(input) {
      const [row] = await connection('cinemas')
        .insert(mapWriteColumns(input, CINEMA_COLUMNS))
        .returning(cinemaFields);
      return toCinemaDto(row);
    },

    async updateCinema(id, input) {
      const [row] = await connection('cinemas')
        .where({ id })
        .update({
          ...mapWriteColumns(input, CINEMA_COLUMNS),
          updated_at: connection.fn.now(),
        })
        .returning(cinemaFields);
      return toCinemaDto(row);
    },

    deleteCinema(id) {
      return connection('cinemas').where({ id }).delete();
    },

    async listScreens({ page, pageSize, cinemaId, isActive }) {
      const filter = (query) => {
        query.where('is_active', isActive);
        if (cinemaId) query.where('cinema_id', cinemaId);
      };

      const [rows, totalRow] = await Promise.all([
        connection('screens')
          .select(screenFields)
          .modify(filter)
          .orderBy('name')
          .orderBy('id')
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        connection('screens').modify(filter).count('* as total').first(),
      ]);

      return { data: rows.map(toScreenDto), total: Number(totalRow.total) };
    },

    async findScreenById(id) {
      const row = await connection('screens').select(screenFields).where({ id }).first();
      return toScreenDto(row);
    },

    async createScreen(input) {
      const [row] = await connection('screens')
        .insert(mapWriteColumns(input, SCREEN_COLUMNS))
        .returning(screenFields);
      return toScreenDto(row);
    },

    async updateScreen(id, input) {
      const [row] = await connection('screens')
        .where({ id })
        .update({
          ...mapWriteColumns(input, SCREEN_COLUMNS),
          updated_at: connection.fn.now(),
        })
        .returning(screenFields);
      return toScreenDto(row);
    },

    deleteScreen(id) {
      return connection('screens').where({ id }).delete();
    },

    async listSeatsByScreen(screenId) {
      const rows = await connection('seats')
        .select(seatFields)
        .where({ screen_id: screenId })
        .orderBy('row_label')
        .orderBy('col_number');
      return rows.map(toSeatDto);
    },

    async findSeatById(id) {
      const row = await connection('seats').select(seatFields).where({ id }).first();
      return toSeatDto(row);
    },

    async createSeats(screenId, rows) {
      const records = [];
      for (const { rowLabel, seatCount, seatType } of rows) {
        for (let colNumber = 1; colNumber <= seatCount; colNumber += 1) {
          records.push({
            screen_id: screenId,
            row_label: rowLabel,
            col_number: colNumber,
            seat_type: seatType,
            is_active: true,
          });
        }
      }

      const inserted = await connection('seats').insert(records).returning(seatFields);
      inserted.sort((a, b) => a.row_label.localeCompare(b.row_label) || a.col_number - b.col_number);
      return inserted.map(toSeatDto);
    },

    async updateSeat(id, input) {
      const [row] = await connection('seats')
        .where({ id })
        .update({
          ...mapWriteColumns(input, SEAT_COLUMNS),
          updated_at: connection.fn.now(),
        })
        .returning(seatFields);
      return toSeatDto(row);
    },

    deleteSeat(id) {
      return connection('seats').where({ id }).delete();
    },

    async listPricingRules() {
      const rows = await connection('pricing_rules')
        .select(pricingRuleFields)
        .orderBy('format')
        .orderBy('day_type');
      return rows.map(toPricingRuleDto);
    },

    async findPricingRuleById(id) {
      const row = await connection('pricing_rules').select(pricingRuleFields).where({ id }).first();
      return toPricingRuleDto(row);
    },

    async createPricingRule(input) {
      const [row] = await connection('pricing_rules')
        .insert(mapWriteColumns(input, PRICING_RULE_COLUMNS))
        .returning(pricingRuleFields);
      return toPricingRuleDto(row);
    },

    async updatePricingRule(id, input) {
      const [row] = await connection('pricing_rules')
        .where({ id })
        .update({
          ...mapWriteColumns(input, PRICING_RULE_COLUMNS),
          updated_at: connection.fn.now(),
        })
        .returning(pricingRuleFields);
      return toPricingRuleDto(row);
    },

    deletePricingRule(id) {
      return connection('pricing_rules').where({ id }).delete();
    },

    async listCombos({ page, pageSize, isActive }) {
      const filter = (query) => {
        query.where('is_active', isActive);
      };

      const [rows, totalRow] = await Promise.all([
        connection('combos')
          .select(comboFields)
          .modify(filter)
          .orderBy('name')
          .orderBy('id')
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        connection('combos').modify(filter).count('* as total').first(),
      ]);

      return { data: rows.map(toComboDto), total: Number(totalRow.total) };
    },

    async findComboById(id) {
      const row = await connection('combos').select(comboFields).where({ id }).first();
      return toComboDto(row);
    },

    async createCombo(input) {
      const [row] = await connection('combos')
        .insert(mapWriteColumns(input, COMBO_COLUMNS))
        .returning(comboFields);
      return toComboDto(row);
    },

    async updateCombo(id, input) {
      const [row] = await connection('combos')
        .where({ id })
        .update({
          ...mapWriteColumns(input, COMBO_COLUMNS),
          updated_at: connection.fn.now(),
        })
        .returning(comboFields);
      return toComboDto(row);
    },

    deleteCombo(id) {
      return connection('combos').where({ id }).delete();
    },
  };
}
