export function createPaymentApiController(paymentService) {
  return {
    async createSession(req, res, next) {
      try {
        const headerIdempotencyKey =
          typeof req.headers['idempotency-key'] === 'string'
            ? req.headers['idempotency-key'].trim()
            : undefined;

        const { created, session } = await paymentService.createSession(req.body ?? {}, {
          headerIdempotencyKey,
        });

        if (created) res.location(session.paymentUrl);
        res.status(created ? 201 : 200).json(session);
      } catch (err) {
        next(err);
      }
    },
  };
}
