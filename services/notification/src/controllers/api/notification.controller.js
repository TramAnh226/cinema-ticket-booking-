export function createNotificationApiController(notificationService) {
  return {
    async sendNotification(req, res, next) {
      try {
        const requestId =
          typeof req.id === 'string' ? req.id : req.headers['x-request-id'] || undefined;

        const idempotencyKey = req.headers['idempotency-key'];
        const result = await notificationService.sendEmail(req.body ?? {}, {
          requestId,
          idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey.trim() : undefined,
        });
        res.status(202).json({
          accepted: result.accepted,
          emailLogId: result.emailLogId,
        });
      } catch (err) {
        next(err);
      }
    },
  };
}
