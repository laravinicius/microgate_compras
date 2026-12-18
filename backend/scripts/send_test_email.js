import dotenv from 'dotenv';
dotenv.config();

import { sendBuyerNotification, sendBudgetApprovalNotification } from '../src/utils/email.js';

const [recipient, kind = 'created', orderId = 'TEST-0001'] = process.argv.slice(2);

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient ?? '') || !['created', 'approved'].includes(kind)) {
  console.error('Uso: node scripts/send_test_email.js destinatario [created|approved] [id-do-teste]');
  process.exit(1);
}

(async () => {
  try {
    const notify = kind === 'approved' ? sendBudgetApprovalNotification : sendBuyerNotification;
    const sent = await notify({
      buyerEmail: recipient,
      buyerName: 'Teste de notificacoes',
      orderId,
      orderData: {
        items: [
          { productName: 'Produto Teste', quantity: 1, productValue: 10, passedValue: 10 }
        ],
        total: 10,
        urgency: 'normal',
        requesterName: 'Sistema',
        createdAt: new Date().toISOString()
      }
    });

    console.log('Email enviado com sucesso:', sent);
    process.exit(sent ? 0 : 1);
  } catch (err) {
    console.error('Falha ao enviar email de teste:', err);
    process.exit(2);
  }
})();
