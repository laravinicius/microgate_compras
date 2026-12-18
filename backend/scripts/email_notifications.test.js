import assert from 'node:assert/strict';
import test from 'node:test';
import nodemailer from 'nodemailer';

process.env.FRONTEND_URLS = 'https://compras.microgateit.com.br,https://compras.microgateinformatica.com.br';
process.env.SMTP_FROM = 'service@microgateit.com.br';
process.env.ENABLE_EMAIL = 'true';
const messages = [];
nodemailer.createTransport = () => ({ async sendMail(message) {
  messages.push(message);
  return { messageId: 'local-test' };
} });
const { sendBuyerNotification, sendBudgetApprovalNotification } = await import('../src/utils/email.js');

test('ambas as notificacoes usam remetente e link novos e escapam dados do pedido', async () => {
  const payload = {
    buyerEmail: 'comprador@microgateit.com.br', buyerName: '<Comprador>', orderId: 123,
    orderData: { items: [{ productName: '<Produto>', quantity: 1, productValue: 10, passedValue: 10 }], total: 10 }
  };
  assert.equal(await sendBuyerNotification(payload), true);
  assert.equal(await sendBudgetApprovalNotification(payload), true);
  assert.equal(messages.length, 2);
  for (const message of messages) {
    assert.equal(message.from, 'service@microgateit.com.br');
    assert.equal(message.to, payload.buyerEmail);
    assert.ok(message.html.includes('href="https://compras.microgateit.com.br/#orderId=123"'));
    assert.ok(!message.html.includes('microgateinformatica.com.br'));
    assert.ok(message.html.includes('&lt;Produto&gt;'));
    assert.ok(message.html.includes('&lt;Comprador&gt;'));
  }
  assert.match(messages[0].subject, /Solicitação de Compra Recebida/);
  assert.match(messages[1].subject, /Orçamento Aprovado/);
});
