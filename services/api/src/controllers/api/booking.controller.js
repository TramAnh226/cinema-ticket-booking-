import { ROLES } from '@cinema/shared';
import { AppError } from '../../middlewares/errorHandler.js';

function resolveRequestActor(req) {
  if (req.actor) return req.actor;
  if (req.owner?.type === 'customer') {
    return {
      type: 'customer',
      userId: req.owner.userId,
      role: ROLES.CUSTOMER,
      ownerKey: `customer:${req.owner.userId}`,
    };
  }
  if (req.owner?.type === 'guest') {
    return {
      type: 'guest',
      guestTokenHash: req.owner.tokenHash,
      role: ROLES.GUEST,
      ownerKey: `guest:${req.owner.tokenHash}`,
    };
  }
  return { type: 'guest', role: ROLES.GUEST };
}

export function createBookingController({ bookingModel, paymentClient, notificationClient }) {
  return {
    async createBooking(req, res) {
      const data = await bookingModel.createBookingFromHold({
        actor: resolveRequestActor(req),
        input: req.validatedBody,
        idempotency: req.idempotency,
        paymentClient,
        requestId: req.id,
      });

      res.set('Cache-Control', 'no-store');
      res.location(`/api/v1/bookings/${data.bookingId}`).status(201).json({ data });
    },

    async createPaymentSession(req, res) {
      const result = await bookingModel.createOrReusePaymentSession({
        bookingId: req.validatedParams.id,
        actor: resolveRequestActor(req),
        contact: req.validatedBody?.contact,
        paymentClient,
        requestId: req.id,
      });

      res.set('Cache-Control', 'no-store');
      res.status(result.created ? 201 : 200).json({ data: result.data });
    },

    async lookupBooking(req, res) {
      const data = await bookingModel.lookupBooking({
        actor: resolveRequestActor(req),
        bookingCode: req.validatedBody.bookingCode,
        contact: req.validatedBody.contact,
      });

      res.set('Cache-Control', 'no-store');
      res.json({ data });
    },

    async cancelBooking(req, res) {
      const data = await bookingModel.cancelBooking({
        bookingId: req.validatedParams.id,
        actor: resolveRequestActor(req),
        contact: req.validatedBody?.contact,
        notificationClient,
        requestId: req.id,
      });

      res.set('Cache-Control', 'no-store');
      res.json({ data });
    },

    async listMyBookings(req, res) {
      const result = await bookingModel.listCustomerBookings({
        userId: req.user.id,
        ...req.validatedQuery,
      });

      res.set('Cache-Control', 'no-store');
      res.json(result);
    },

    async getMyBooking(req, res) {
      const data = await bookingModel.getCustomerBookingById({
        bookingId: req.validatedParams.id,
        userId: req.user.id,
      });

      res.set('Cache-Control', 'no-store');
      res.json({ data });
    },

    async checkInBooking(req, res) {
      const booking = req.staffBooking;
      if (booking.status !== 'confirmed') {
        throw new AppError(409, 'BOOKING_NOT_CHECKIN_ELIGIBLE', 'Chỉ đơn đã xác nhận mới được soát vé');
      }
      const data = await bookingModel.checkInBooking({
        bookingId: booking.bookingId,
        actor: 'staff',
      });
      if (!data) {
        throw new AppError(409, 'BOOKING_NOT_CHECKIN_ELIGIBLE', 'Đơn đã được xử lý hoặc không còn hợp lệ');
      }
      res.set('Cache-Control', 'no-store').json({ data });
    },

    async listShowtimeAudience(req, res) {
      const result = await bookingModel.listShowtimeAudienceForStaff(
        req.validatedParams.showtimeId,
      );
      if (!result) throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Không tìm thấy suất chiếu');
      res.set('Cache-Control', 'no-store').json({ data: result });
    },

    async listStaffShowtimes(req, res) {
      const data = await bookingModel.listUpcomingShowtimesForStaff(req.user.cinemaIds, {
        includeAll: req.user.role === 'admin',
      });
      res.set('Cache-Control', 'no-store').json({ data });
    },

    async listAdminBookings(req, res) {
      const isAdmin = req.user.role === ROLES.ADMIN;
      const result = await bookingModel.listAdminBookings({
        ...req.validatedQuery,
        scopeCinemaIds: isAdmin ? null : req.user.cinemaIds ?? [],
      });
      res.set('Cache-Control', 'no-store').json(result);
    },

    async getAdminBooking(req, res) {
      const data = await bookingModel.getAdminBookingById({
        bookingId: req.validatedParams.id,
      });
      res.set('Cache-Control', 'no-store').json({ data });
    },

    async adminCancelBooking(req, res) {
      const data = await bookingModel.adminCancelBooking({
        bookingId: req.validatedParams.id,
        adminUserId: req.user.id,
        reason: req.validatedBody.reason,
        notificationClient,
        requestId: req.id,
      });
      res.set('Cache-Control', 'no-store').json({ data });
    },
  };
}
