export function createShowtimeController(model) {
  return {
    async listShowtimes(req, res) {
      const showtimes = await model.listShowtimes(req.validatedQuery);

      res.json({
        data: showtimes,
      });
    },
  };
}
