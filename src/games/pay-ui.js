'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const number = (amount) => new Intl.NumberFormat('pt-BR').format(amount);
const COIN = '🪙';
const CHECK = '✅';

function pendingPaymentPayload(payment) {
  const acceptedCount = payment.accepted?.length || 0;
  const accept = new ButtonBuilder()
    .setCustomId(`pay:accept:${payment.id}`)
    .setLabel(`Confirmar pagamento (${acceptedCount}/2)`)
    .setEmoji(CHECK)
    .setStyle(ButtonStyle.Success);
  const confirmationLine = `Confirme a transação clicando em ${CHECK}.`;
  return {
    content: [
      `💰 <@${payment.recipientId}>, <@${payment.senderId}> deseja lhe enviar ${COIN} **${number(payment.amount)} RCoins**!`,
      confirmationLine,
      '',
      '🚷 **Atenção**: é **estritamente proibido** trocar RCoins por **dinheiro real (Pix ou qualquer pagamento), gift cards ou conteúdo ilegal/NSFW**. RCoins não têm valor monetário: só valem por itens e vantagens **virtuais, dentro do Discord**. Quem infringir será **banido permanentemente dos serviços do Rivo**.',
      '',
      '**AVISO**: golpes e fraudes envolvendo pagamentos são investigados e **punidos com ban permanente** dos serviços do Rivo.',
      '',
      `⏰ **|** Esse pagamento expira: <t:${Math.floor(payment.endsAt / 1000)}:R>`,
    ].join('\n'),
    components: [new ActionRowBuilder().addComponents(accept)],
    allowedMentions: { parse: [], users: [payment.senderId, payment.recipientId] },
  };
}

function settledPaymentPayload(payment) {
  const settled = new ButtonBuilder()
    .setCustomId(`pay:accept:${payment.id}`)
    .setLabel('Pagamento efetuado')
    .setEmoji('✅')
    .setStyle(ButtonStyle.Success)
    .setDisabled(true);
  return { components: [new ActionRowBuilder().addComponents(settled)] };
}

function completedPaymentPayload(payment) {
  return {
    content: [
      `💸 <@${payment.recipientId}> Pagamento efetuado com sucesso!`,
      `<@${payment.recipientId}> recebeu ${COIN} **${number(payment.amount)} RCoins** de <@${payment.senderId}>.`,
    ].join('\n'),
    allowedMentions: { parse: [], users: [payment.senderId, payment.recipientId] },
  };
}

function expiredPaymentPayload(payment) {
  return {
    content: `⏰ O pagamento de **${number(payment.amount)} RCoins** de <@${payment.senderId}> para <@${payment.recipientId}> expirou e foi devolvido a <@${payment.senderId}>.`,
    components: [],
    allowedMentions: { parse: [], users: [payment.senderId, payment.recipientId] },
  };
}

module.exports = { completedPaymentPayload, expiredPaymentPayload, pendingPaymentPayload, settledPaymentPayload };
