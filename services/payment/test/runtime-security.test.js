import { Writable } from 'node:stream';
import express from 'express';
import pinoHttp from 'pino-http';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createServiceLogger } from '../src/config/logger.js';
import config from '../src/db/knexfile.js';

it('removes credentials from the serialized HTTP request log', async () => {
  let output = '';
  const stream = new Writable({ write(chunk, _encoding, done) { output += chunk; done(); } });
  const app = express();
  app.use(pinoHttp({ logger: createServiceLogger(stream, 'info') }));
  app.get('/health', (_req, res) => res.json({ ok: true }));
  await request(app).get('/health')
    .set('Authorization', 'Bearer private-service-token')
    .set('X-Api-Key', 'private-api-key')
    .set('Cookie', 'session=private-cookie').expect(200);
  const record = JSON.parse(output.trim());
  expect(record.req.url).toBe('/health');
  expect(record.req.headers).not.toHaveProperty('authorization');
  expect(record.req.headers).not.toHaveProperty('x-api-key');
  expect(record.req.headers).not.toHaveProperty('cookie');
  expect(output).not.toMatch(/private-service-token|private-api-key|private-cookie/);
});

it.each([null, new Error('connection initialization failed')])('propagates the timeout setup result %s', (error) => {
  const conn = { query: vi.fn((_sql, callback) => callback(error)) };
  const done = vi.fn();
  config.pool.afterCreate(conn, done);
  expect(conn.query).toHaveBeenCalledWith('SET statement_timeout = 5000;', expect.any(Function));
  expect(done).toHaveBeenCalledWith(error, conn);
});
