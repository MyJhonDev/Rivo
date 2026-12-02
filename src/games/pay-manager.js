'use strict';

const { cancelPayment, getActivePayments } = require('../database/accounts');
const { expiredPaymentPayload } = require('./pay-ui');

const timers = new Map();

function clearPaymentTimer(paymentId) {
  const timer = timers.get(paymentId);
  if (timer) clearTimeout(timer);
  timers.delete(paymentId);
}

async function updatePaymentMessage(client, payment, payload, logger) {
  if (!payment.channelId || !payment.messageId) return;
  try {
    const channel = await client.channels.fetch(payment.channelId);
    const message = await channel.messages.fetch(payment.messageId);
    await message.edit(payload);
  } catch (error) {
    logger.error(`Não foi possível atualizar a mensagem do pagamento ${payment.id}.`, error);
  }
}

function schedulePayment(payment, client, logger) {
  clearPaymentTimer(payment.id);
  const timer = setTimeout(async () => {
    timers.delete(payment.id);
    try {
      const result = await cancelPayment(payment.id);
      if (result.status !== 'cancelled') return;
      await updatePaymentMessage(client, result.payment, expiredPaymentPayload(result.payment), logger);
    } catch (error) {
      logger.error(`Falha ao expirar automaticamente o pagamento ${payment.id}.`, error);
    }
  }, Math.max(0, payment.endsAt - Date.now()));
  timer.unref?.();
  timers.set(payment.id, timer);
}

async function resumePaymentTimers(client, logger) {
  const payments = await getActivePayments();
  for (const payment of payments) schedulePayment(payment, client, logger);
  logger.info(`${payments.length} pagamento(s) pendente(s) restaurado(s).`);
}

module.exports = { clearPaymentTimer, resumePaymentTimers, schedulePayment, updatePaymentMessage };
