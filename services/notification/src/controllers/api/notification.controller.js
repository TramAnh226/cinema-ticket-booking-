export function createNotificationApiController(notificationService) {
  return {
    async sendNotification(req, res, next) {
      try {
        const requestId =
          typeof req.id === 'string' ? req.id : req.headers['x-request-id'] || undefined;

        const result = await notificationService.sendEmail(req.body ?? {}, { requestId });
        res.status(202).json({
          accepted: result.accepted,
          emailLogId: result.emailLogId,
          caller: req.serviceCaller,
          to: result.to,
          template: result.template,
        });
      } catch (err) {
        next(err);
      }
    },
  };
}
