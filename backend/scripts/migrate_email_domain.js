import { open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const sourceDomain = 'microgateinformatica.com.br';
const targetDomain = 'microgateit.com.br';

export function projectEmail(email) {
  if (typeof email !== 'string') return email;
  const parts = email.trim().split('@');
  return parts.length === 2 && parts[0] && parts[1].toLowerCase() === sourceDomain
    ? `${parts[0]}@${targetDomain}`
    : email;
}

function assertNoConflicts(users, changes) {
  const targets = new Map();
  const byId = new Map(changes.map((change) => [change.id, change.to]));
  for (const user of users) {
    const email = byId.get(user.id) ?? user.email;
    if (!email) continue;
    const normalized = email.trim().toLowerCase();
    if (targets.has(normalized)) throw new Error('Migracao cancelada: enderecos de destino duplicados.');
    targets.set(normalized, user.id);
  }
}

export function planMigration(users) {
  const changes = users.flatMap(({ id, email }) => {
    const to = projectEmail(email);
    return to !== email ? [{ id, from: email, to }] : [];
  });
  assertNoConflicts(users, changes);
  return changes;
}

export function planRollback(users, backup) {
  if (backup.version !== 1 || backup.sourceDomain !== sourceDomain ||
      backup.targetDomain !== targetDomain || !Array.isArray(backup.changes)) {
    throw new Error('Backup de migracao invalido.');
  }
  const ids = new Set();
  const byId = new Map(users.map((user) => [user.id, user]));
  const changes = [];
  for (const change of backup.changes) {
    if (!Number.isSafeInteger(change.id) || ids.has(change.id) ||
        typeof change.from !== 'string' || projectEmail(change.from) === change.from ||
        projectEmail(change.from) !== change.to) throw new Error('Mapeamento de backup invalido.');
    ids.add(change.id);
    const user = byId.get(change.id);
    if (!user) throw new Error(`Usuario ${change.id} nao existe mais; reversao cancelada.`);
    if (user.email === change.from) continue;
    if (user.email !== change.to) throw new Error(`Email do usuario ${change.id} mudou; reversao cancelada.`);
    changes.push({ id: change.id, from: change.to, to: change.from });
  }
  assertNoConflicts(users, changes);
  return changes;
}

export async function runMigration(client, { apply = false, backupPath, rollbackPath } = {}) {
  if (apply && !rollbackPath && (!backupPath || !path.isAbsolute(backupPath))) {
    throw new Error('--apply exige --backup com caminho absoluto fora do repositorio.');
  }
  const backup = rollbackPath ? JSON.parse(await readFile(rollbackPath, 'utf8')) : null;
  await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');
  try {
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query("SET LOCAL statement_timeout = '15s'");
    if (apply) await client.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
    const { rows } = await client.query('SELECT id, email FROM users ORDER BY id');
    const changes = backup ? planRollback(rows, backup) : planMigration(rows);
    if (apply && !backup) {
      const handle = await open(backupPath, 'wx', 0o600);
      try {
        await handle.writeFile(JSON.stringify({
          version: 1, sourceDomain, targetDomain, createdAt: new Date().toISOString(), changes
        }, null, 2) + '\n');
        await handle.sync();
      } finally {
        await handle.close();
      }
    }
    if (apply) {
      for (const change of changes) {
        const result = await client.query(
          'UPDATE users SET email = $1 WHERE id = $2 AND email = $3',
          [change.to, change.id, change.from]
        );
        if (result.rowCount !== 1) throw new Error(`Cadastro ${change.id} divergente; operacao cancelada.`);
      }
    }
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
    return { operation: backup ? 'rollback' : 'migration', applied: apply, count: changes.length };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const options = {};
  while (args.length) {
    const arg = args.shift();
    if (arg === '--apply') options.apply = true;
    else if (['--backup', '--rollback'].includes(arg) && args[0] && !args[0].startsWith('--')) {
      options[arg === '--backup' ? 'backupPath' : 'rollbackPath'] = args.shift();
    } else throw new Error('Uso: node scripts/migrate_email_domain.js [--apply --backup /caminho/seguro.json | --rollback /caminho/seguro.json [--apply]]');
  }
  if (options.backupPath && options.rollbackPath) throw new Error('Use --backup ou --rollback.');
  if (options.backupPath && !options.apply) throw new Error('--backup exige --apply.');
  dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL nao configurada.');
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 8000 });
  try {
    await client.connect();
    console.log(JSON.stringify(await runMigration(client, options)));
  } finally {
    await client.end();
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error('Migracao de emails falhou:', error.code ?? error.message);
    process.exitCode = 1;
  });
}
