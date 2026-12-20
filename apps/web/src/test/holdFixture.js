export const showId = 'b1254d8e-4433-45f8-aaa8-d52a91ff1001';
export const holdId = '40d623da-a9bc-4780-ac52-292a1e76c003';
export const seatId = (index) => 'e085c962-424a-41a8-8ee8-3d984f17c10' + index;
export function holdAction(seats, overrides = {}) {
  return {
    type: 'SET_HOLD',
    payload: {
      holdId,
      showtimeId: showId,
      seatIds: seats.map((seat) => seat.id),
      expiresAt: new Date(Date.now() + 600000).toISOString(),
      ...overrides,
    },
  };
}
