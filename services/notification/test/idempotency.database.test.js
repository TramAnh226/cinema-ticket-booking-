import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmailLogModel } from '../src/models/emailLog.model.js';
import { createNotificationService } from '../src/services/notification.service.js';
import { up, down } from '../src/db/migrations/202612240001_add_delivery_lease.js';

const connection = process.env.NOTIFICATION_TEST_DATABASE_URL;
describe.skipIf(!connection)('notification crash recovery in PostgreSQL', () => {
  let admin, db, model, service, mailer;
  const schema = 'notification_recovery_' + randomUUID().replaceAll('-', '');
  const input = { template: 'verify-email', to: 'guest@example.com', data: { verifyUrl: 'https://example.com/verify' } };
  const payloadHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  beforeAll(async () => {
    if (!new URL(connection).pathname.endsWith('_test')) throw new Error('Use a dedicated _test database');
    admin = knex({ client: 'pg', connection });
    await admin.raw('CREATE SCHEMA ??', [schema]);
    db = knex({ client: 'pg', connection, searchPath: [schema, 'public'], migrations: {
      directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)), schemaName: schema,
    } });
    await db.migrate.latest();
    model = createEmailLogModel(db);
  });
  beforeEach(async () => {
    await db('email_logs').del();
    mailer = { sendMail: vi.fn().mockResolvedValue({ messageId: 'accepted' }) };
    service = createNotificationService({ emailLogModel: model, mailer });
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin) {
      try { await admin.raw('DROP SCHEMA ?? CASCADE', [schema]); } finally { await admin.destroy(); }
    }
  });
  const reserve = key => model.createLog({ recipient: input.to, templateType: input.template,
    idempotencyKey: key, payloadHash });
  const expire = id => db('email_logs').where({ id }).update({
    lock_expires_at: db.raw("CURRENT_TIMESTAMP - INTERVAL '1 minute'"),
  });

  it('recovers a reservation abandoned before SMTP and replays without sending twice', async () => {
    const key = randomUUID(), row = await reserve(key);
    await expire(row.id);
    await db('email_logs').where({ id: row.id }).update({ idempotency_expires_at: new Date(0) });
    const result = await service.sendEmail(input, { idempotencyKey: key });
    expect(result.emailLogId).toBe(row.id);
    expect(await service.sendEmail(input, { idempotencyKey: key })).toEqual(result);
    expect(mailer.sendMail).toHaveBeenCalledTimes(1);
    expect(mailer.sendMail.mock.calls[0][0].messageId).toBe(`<cinema-${row.id}@notifications.local>`);
  });
  it('only one takeover wins and fences the old owner before SMTP and finalization', async () => {
    const row = await reserve(randomUUID());
    await expire(row.id);
    const claims = await Promise.all([model.claimRetryableLog(row.id, payloadHash), model.claimRetryableLog(row.id, payloadHash)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await model.beginDelivery(row.id, row.lock_token)).toBeNull();
    const winner = claims.find(Boolean);
    expect(await model.beginDelivery(row.id, winner.lock_token)).not.toBeNull();
    expect(await model.updateLog(row.id, { status: 'sent' }, row.lock_token)).toBeNull();
    expect(await model.updateLog(row.id, { status: 'sent' }, winner.lock_token)).toMatchObject({ status: 'sent' });
  });
  it('rejects an active reservation and a different payload without sending', async () => {
    const key = randomUUID();
    await reserve(key);
    await expect(service.sendEmail(input, { idempotencyKey: key })).rejects.toMatchObject({ code: 'REQUEST_IN_PROGRESS' });
    await expect(service.sendEmail({ ...input, to: 'other@example.com' }, { idempotencyKey: key }))
      .rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(mailer.sendMail).not.toHaveBeenCalled();
  });
  it('does not resend an abandoned SMTP delivery even after the replay TTL', async () => {
    const key = randomUUID(), row = await reserve(key);
    await model.beginDelivery(row.id, row.lock_token);
    await expire(row.id);
    await db('email_logs').where({ id: row.id }).update({ idempotency_expires_at: new Date(0) });
    await expect(service.sendEmail(input, { idempotencyKey: key })).rejects.toMatchObject({ code: 'EMAIL_DELIVERY_UNCERTAIN' });
    expect(await model.findByIdempotencyKey(key)).toMatchObject({ id: row.id, status: 'uncertain' });
    expect(mailer.sendMail).not.toHaveBeenCalled();
  });
  it('retries a definite SMTP rejection', async () => {
    const key = randomUUID();
    mailer.sendMail.mockRejectedValueOnce(Object.assign(new Error('rejected'), { responseCode: 550 }));
    await expect(service.sendEmail(input, { idempotencyKey: key })).rejects.toMatchObject({ code: 'EMAIL_SEND_FAILED' });
    expect(await service.sendEmail(input, { idempotencyKey: key })).toMatchObject({ accepted: true });
    expect(mailer.sendMail).toHaveBeenCalledTimes(2);
    expect(await db('email_logs')).toHaveLength(1);
  });
  it('blocks blind retries after an ambiguous SMTP timeout', async () => {
    const key = randomUUID();
    mailer.sendMail.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
    await expect(service.sendEmail(input, { idempotencyKey: key })).rejects.toMatchObject({ code: 'EMAIL_DELIVERY_UNCERTAIN' });
    await expect(service.sendEmail(input, { idempotencyKey: key })).rejects.toMatchObject({ code: 'EMAIL_DELIVERY_UNCERTAIN' });
    expect(mailer.sendMail).toHaveBeenCalledTimes(1);
  });
  it('never marks an accepted email failed when saving its receipt fails', async () => {
    const key = randomUUID();
    const broken = createNotificationService({ mailer, emailLogModel: {
      ...model, updateLog: async () => { throw new Error('database unavailable'); },
    } });
    await expect(broken.sendEmail(input, { idempotencyKey: key })).rejects.toMatchObject({ code: 'EMAIL_DELIVERY_UNCERTAIN' });
    const row = await model.findByIdempotencyKey(key);
    expect(row.status).toBe('sending');
    await expire(row.id);
    await expect(service.sendEmail(input, { idempotencyKey: key })).rejects.toMatchObject({ code: 'EMAIL_DELIVERY_UNCERTAIN' });
    expect(mailer.sendMail).toHaveBeenCalledTimes(1);
  });
  it('expires only terminal keys', async () => {
    const key = randomUUID(), row = await reserve(key);
    await db('email_logs').where({ id: row.id }).update({ idempotency_expires_at: new Date(0) });
    expect(await model.findByIdempotencyKey(key)).toMatchObject({ id: row.id });
    await db('email_logs').where({ id: row.id }).update({ status: 'sent' });
    expect(await model.findByIdempotencyKey(key)).toBeUndefined();
  });
  it('quarantines legacy pending/failed rows and prevents unsafe migration rollback', async () => {
    await down(db);
    await db('email_logs').insert(['pending', 'failed'].map(status => ({
      recipient: input.to, template_type: input.template, status, idempotency_key: randomUUID(),
    })));
    await up(db);
    expect((await db('email_logs')).map(row => row.status)).toEqual(['uncertain', 'uncertain']);
    await expect(down(db)).rejects.toThrow('Reconcile unresolved');
    await db('email_logs').update({ status: 'sent' });
    await down(db);
    await up(db);
  });
});
