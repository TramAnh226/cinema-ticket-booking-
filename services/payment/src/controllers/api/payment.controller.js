export function createPaymentApiController(paymentService) {
  return {
    async createSession(req, res, next) {
      try {
        const headerIdempotencyKey =
          typeof req.headers['idempotency-key'] === 'string'
            ? req.headers['idempotency-key'].trim()
            : undefined;

        const { statusCode, session } = await paymentService.createSession(req.body ?? {}, {
          headerIdempotencyKey,
        });

        res.location(session.paymentUrl);
        res.status(statusCode).json(session);
      } catch (err) {
        next(err);
      }
    },
  };
}
