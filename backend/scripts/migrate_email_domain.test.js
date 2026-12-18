import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { planMigration, planRollback, projectEmail, runMigration } from './migrate_email_domain.js';

const users = [
  { id: 1, email: 'Comprador@microgateinformatica.com.br' },
  { id: 2, email: 'admin@example.com' },
  { id: 3, email: null }
];
const backup = {
  version: 1, sourceDomain: 'microgateinformatica.com.br', targetDomain: 'microgateit.com.br',
  changes: [{ id: 1, from: users[0].email, to: 'Comprador@microgateit.com.br' }]
};

test('migra somente o dominio exato e preserva nome, externos e nulos', () => {
  assert.deepEqual(planMigration(users), backup.changes);
  for (const email of ['a@sub.microgateinformatica.com.br', 'a@microgateinformatica.com.br.evil', null, 'a@microgateit.com.br']) {
    assert.equal(projectEmail(email), email);
  }
  assert.equal(projectEmail(' a@MICROGATEINFORMATICA.COM.BR '), 'a@microgateit.com.br');
});

test('rejeita conflito com caixa nova existente e variacao de maiusculas', () => {
  assert.throws(() => planMigration([...users, { id: 4, email: 'comprador@microgateit.com.br' }]), /duplicados/);
});

test('reversao e idempotente e protege cadastros alterados depois da migracao', () => {
  const migrated = users.map((user) => ({ ...user, email: projectEmail(user.email) }));
  assert.equal(planMigration(migrated).length, 0);
  assert.deepEqual(planRollback(migrated, backup), [{ id: 1, from: backup.changes[0].to, to: backup.changes[0].from }]);
  assert.deepEqual(planRollback(users, backup), []);
  assert.throws(() => planRollback([{ id: 1, email: 'outro@example.com' }], backup), /mudou/);
  assert.throws(() => planRollback([], backup), /nao existe/);
  assert.throws(() => planRollback(users, { ...backup, changes: [...backup.changes, ...backup.changes] }), /invalido/);
});

function fakeClient({ failUpdate = false } = {}) {
  const queries = [];
  return { queries, async query(sql) {
    queries.push(sql);
    if (sql.startsWith('SELECT')) return { rows: users };
    if (sql.startsWith('UPDATE')) return { rowCount: failUpdate ? 0 : 1 };
    return {};
  } };
}

test('simulacao usa transacao somente leitura e nunca atualiza cadastros', async () => {
  const client = fakeClient();
  assert.deepEqual(await runMigration(client), { operation: 'migration', applied: false, count: 1 });
  assert.equal(client.queries[0], 'BEGIN READ ONLY');
  assert.equal(client.queries.at(-1), 'ROLLBACK');
  assert.ok(!client.queries.some((sql) => sql.startsWith('UPDATE')));
});

test('aplicacao grava backup privado antes de atualizar e reverte falha', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'compras-domain-test-'));
  try {
    const backupPath = path.join(dir, 'emails.json');
    const client = fakeClient({ failUpdate: true });
    await assert.rejects(runMigration(client, { apply: true, backupPath }), /divergente/);
    assert.equal(client.queries.at(-1), 'ROLLBACK');
    assert.ok(!client.queries.includes('COMMIT'));
    assert.deepEqual(JSON.parse(await readFile(backupPath, 'utf8')).changes, backup.changes);
    assert.equal((await stat(backupPath)).mode & 0o777, 0o600);
    const second = fakeClient();
    await assert.rejects(runMigration(second, { apply: true, backupPath }), { code: 'EEXIST' });
    assert.ok(!second.queries.some((sql) => sql.startsWith('UPDATE')));
    const success = fakeClient();
    await runMigration(success, { apply: true, backupPath: path.join(dir, 'success.json') });
    assert.equal(success.queries.at(-1), 'COMMIT');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
