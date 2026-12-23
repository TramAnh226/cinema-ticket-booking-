export function createSeatHoldController(service) {
  function sendHold(res, { status, headers, body }) {
    return res.status(status).set(headers).json(body);
  }

  return {
    async create(req, res) {
      const result = await service.createHold(req.owner, req.validatedBody, req.idempotency);
      return sendHold(res, result);
    },

    async release(req, res) {
      await service.releaseHold(req.owner, req.validatedParams.id);
      return res.status(204).end();
    },

    async getActive(req, res) {
      return sendHold(res, await service.getActiveHold(req.owner));
    },

    async transferOwner(req, res) {
      const result = await service.transferHold(req.owner, req.guest, req.validatedParams.id);
      return sendHold(res, result);
    },
  };
}
