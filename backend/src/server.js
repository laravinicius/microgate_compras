import { setTimeout as delay } from 'node:timers/promises';

import { app } from './app.js';
import { env } from './config/env.js';
import { ensureOrderItemsFreteColumn } from './config/db.js';

const transientDatabaseErrors = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ETIMEDOUT',
  '57P03' // PostgreSQL ainda está inicializando.
]);

while (true) {
  try {
    await ensureOrderItemsFreteColumn();
    break;
  } catch (error) {
    if (!transientDatabaseErrors.has(error.code)) {
      console.error('Falha ao garantir a coluna frete em order_items:', error);
      process.exit(1);
    }

    console.warn(`PostgreSQL indisponível (${error.code}). Tentando novamente em 5 segundos.`);
    await delay(5000);
  }
}

app.listen(env.port, env.host, () => {
  console.log(`Backend rodando em http://${env.host}:${env.port}`);
});
