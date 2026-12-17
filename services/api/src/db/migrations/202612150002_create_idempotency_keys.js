export async function up(knex) {
  await knex.schema.createTable('idempotency_keys', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('owner_key', 160).notNullable();
    table.string('operation', 64).notNullable();
    table.uuid('idempotency_key').notNullable();
    table.string('request_hash', 64).notNullable();
    table.string('status', 20).notNullable().defaultTo('processing');
    table.uuid('lock_token').notNullable();
    table.timestamp('lock_expires_at', { useTz: true }).notNullable();
    table.integer('response_status').nullable();
    table.jsonb('response_body').nullable();
    table.jsonb('response_headers').nullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamps(true, true);

    table.unique(['owner_key', 'operation', 'idempotency_key'], {
      indexName: 'uq_idempotency_owner_op_key',
    });
    table.index(['expires_at'], 'idx_idempotency_keys_expires_at');
  });

  await knex.schema.raw(
    "ALTER TABLE idempotency_keys ADD CONSTRAINT chk_idempotency_status CHECK (status IN ('processing', 'completed'))",
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('idempotency_keys');
}
