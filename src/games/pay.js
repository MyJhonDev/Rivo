'use strict';

const {
  cancelPayment,
  setPaymentMessage,
  startPayment,
} = require('../database/accounts');
const { parseAmount } = require('../utils/parse-amount');
const { pendingPaymentPayload } = require('./pay-ui');
const { schedulePayment } = require('./pay-manager');

const number = (amount) => new Intl.NumberFormat('pt-BR').format(amount);

async function createPaymentCommand(context) {
  const amount = parseAmount(context.amount);
  const recipient = context.recipient;
  if (!amount || !recipient) {
    await context.reply('Use `/rpay usuario:@pessoa valor:1k` ou `Rpay @pessoa 1k`.');
    return;
  }
  const botId = context.client?.user?.id;
  if (recipient.bot && recipient.id !== botId) {
    await context.reply('Você só pode enviar RCoins para pessoas ou para o Rivo.');
    return;
  }
  if (recipient.id === context.user.id) {
    await context.reply('Você não pode enviar RCoins para si mesmo.');
    return;
  }

  const result = await startPayment(context.user.id, recipient.id, amount, botId);
  if (result.status === 'insufficient-funds') {
    await context.reply(`${context.user}, você não tem RCoins suficientes. Seu saldo é **${number(result.balance)} RCoins**.`);
    return;
  }
  if (result.status === 'recipient-balance-limit') {
    await context.reply('O pagamento ultrapassaria o limite seguro de RCoins do destinatário.');
    return;
  }
  if (result.status === 'cannot-pay-self') {
    await context.reply('Você não pode enviar RCoins para si mesmo.');
    return;
  }

  try {
    const message = await context.reply(pendingPaymentPayload(result.payment));
    const payment = { ...result.payment, channelId: message?.channelId || null, messageId: message?.id || null };
    if (payment.channelId && payment.messageId) await setPaymentMessage(payment.id, payment.channelId, payment.messageId);
    schedulePayment(payment, context.client, context.logger);
  } catch (error) {
    await cancelPayment(result.payment.id).catch(() => {});
    throw error;
  }
}

module.exports = { createPaymentCommand };
