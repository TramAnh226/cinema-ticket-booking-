// Use the service transaction for writes and locks. Conflict lookup runs after rollback.
export function createSeatHoldModel(trx) {
  const holds = () => trx('seat_holds');

  return {
    findActive(owner, lockedShowtimes) {
      const query = holds().where(owner).where({ status: 'active' });
      if (lockedShowtimes) query.whereIn('showtime_id', lockedShowtimes).forUpdate();
      return query.first('id', 'showtime_id', 'expires_at');
    },

    findShowtime(holdId, owner) {
      return holds()
        .where({ id: holdId, ...owner })
        .first('showtime_id');
    },

    async lockShowtimes(ids) {
      await trx('showtimes').select('id').whereIn('id', ids).orderBy('id').forUpdate();
    },

    getShowtime(id) {
      return trx('showtimes as st')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .where({ 'st.id': id, 'sc.is_active': true, 'c.is_active': true })
        .forShare('sc', 'c')
        .first(
          'st.screen_id',
          'st.status',
          trx.raw('st.starts_at > statement_timestamp() as upcoming'),
        );
    },

    lockHold(holdId, owner) {
      return holds()
        .where({ id: holdId, ...owner })
        .forUpdate()
        .first('id', 'status', trx.raw('expires_at <= statement_timestamp() as expired'));
    },

    async closeHolds(ids, status) {
      if (!ids.length) return;
      await holds().whereIn('id', ids).update({ status });
      await trx('seat_hold_items').whereIn('hold_id', ids).del();
    },

    // The caller has locked the target showtime and the owner's previous one.
    async expireHolds(showtimeId, previousId, owner) {
      const expired = await holds()
        .where({ status: 'active' })
        .whereRaw('expires_at <= statement_timestamp()')
        .where((query) => {
          query.where({ showtime_id: showtimeId });
          if (previousId) query.orWhere({ id: previousId, ...owner });
        })
        .orderBy('id')
        .forUpdate()
        .pluck('id');
      await this.closeHolds(expired, 'expired');
    },

    listSeats(showtimeId, screenId) {
      return trx('seats as s')
        .leftJoin('seat_hold_items as item', function () {
          this.on('item.seat_id', 's.id').andOnVal('item.showtime_id', showtimeId);
        })
        .leftJoin('booking_seats as bs', function () {
          this.on('bs.seat_id', 's.id')
            .andOnVal('bs.showtime_id', showtimeId)
            .andOnVal('bs.active', true);
        })
        .where({ 's.screen_id': screenId, 's.is_active': true })
        .select(
          's.id',
          's.row_label as row',
          's.col_number as col',
          trx.raw(`CASE WHEN bs.seat_id IS NOT NULL THEN 'booked'
                        WHEN item.hold_id IS NOT NULL THEN 'held'
                        ELSE 'available' END AS status`),
        )
        .orderBy(['s.row_label', 's.col_number'])
        .forShare('s');
    },

    async insertHold(owner, showtimeId, seatIds, ttlSeconds) {
      const [hold] = await holds()
        .insert({
          ...owner,
          showtime_id: showtimeId,
          created_at: trx.raw('statement_timestamp()'),
          expires_at: trx.raw("statement_timestamp() + ? * interval '1 second'", [ttlSeconds]),
        })
        .returning(['id', 'expires_at']);
      await trx('seat_hold_items').insert(
        seatIds.map((seatId) => ({
          hold_id: hold.id,
          showtime_id: showtimeId,
          seat_id: seatId,
        })),
      );
      return { holdId: hold.id, showtimeId, seatIds, expiresAt: hold.expires_at.toISOString() };
    },
  };
}
