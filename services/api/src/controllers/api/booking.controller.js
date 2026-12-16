import { AppError } from '../../middlewares/errorHandler.js';

export function createBookingController({ bookingModel, paymentClient }) {
  return {
    async createBooking(req, res) {
      try {
        const data = await bookingModel.createBookingFromHold({
          actor: req.actor,
          input: req.validatedBody,
          idempotency: req.idempotency,
          paymentClient,
          requestId: req.id,
        });

        if (req.idempotency && !req.idempotency.isRecorded()) {
          await req.idempotency.record(null, { status: 201, body: { data } });
        }

        res.set('Cache-Control', 'no-store');
        res.location(`/api/v1/bookings/${data.bookingId}`).status(201).json({ data });
      } catch (err) {
        if (err instanceof AppError && (err.statusCode === 409 || err.statusCode === 422)) {
          await req.idempotency?.recordBusinessError(err.statusCode, {
            error: {
              code: err.code,
              message: err.message,
              ...(err.details ? { details: err.details } : {}),
              requestId: req.id,
            },
          });
        }
        throw err;
      }
    },

    async createPaymentSession(req, res) {
      const result = await bookingModel.createOrReusePaymentSession({
        bookingId: req.validatedParams.id,
        actor: req.actor,
        contact: req.validatedBody?.contact,
        paymentClient,
        requestId: req.id,
      });

      res.set('Cache-Control', 'no-store');
      res.status(result.created ? 201 : 200).json({ data: result.data });
    },
  };
}
