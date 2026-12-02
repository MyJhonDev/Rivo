'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { calculateHouseTax, HOUSE_TAX_PERCENT } = require('../economy/house-tax');
const number = (value) => new Intl.NumberFormat('pt-BR').format(value);
const COIN = '🪙';
const CHECK = '✅';
const SHINE = '✨';

function activeBetPayload(bet, botId) {
  const grossPrize = bet.stake * 2;
  const tax = calculateHouseTax(grossPrize);
  const netPrize = grossPrize - tax;
  const accepted = bet.accepted || [];
  const botAccepted = botId && accepted.includes(botId);
  const confirmationLine = botAccepted
    ? `<@${botId}> já aceitou automaticamente. Agora você precisa confirmar clicando em ${CHECK}.`
    : accepted.length
      ? `Já confirmou: ${accepted.map((id) => `<@${id}>`).join(', ')}. Falta a outra confirmação; clique em ${CHECK}.`
      : `Para confirmar a aposta, os dois devem clicar em ${CHECK}.`;
  const button = new ButtonBuilder()
    .setCustomId(`bet:accept:${bet.id}`)
    .setLabel(`Aceitar (${accepted.length}/2)`)
    .setEmoji(CHECK)
    .setStyle(ButtonStyle.Primary);
  return {
    content: [
      `💰 <@${bet.creatorId}> quer fazer uma aposta com você, <@${bet.opponentId}>, valendo ${COIN} **${number(grossPrize)} RCoins!**`,
      confirmationLine,
      `Se cair ${COIN} **Cara**, <@${bet.creatorId}> ganha **${number(netPrize)} RCoins**.`,
      `Se cair ${COIN} **Coroa**, <@${bet.opponentId}> ganha **${number(netPrize)} RCoins**.`,
      `-# ${SHINE} A taxa é de **${HOUSE_TAX_PERCENT}%** sobre o prêmio bruto: ${number(tax)} RCoins. O vencedor recebe o valor líquido; a taxa vai para a tesouraria do Rivo.`,
      `A aposta expira <t:${Math.floor(bet.endsAt / 1000)}:R>. Se não houver duas confirmações, os RCoins são devolvidos.`,
    ].join('\n'),
    components: [new ActionRowBuilder().addComponents(button)],
    allowedMentions: { parse: [], users: [bet.creatorId, bet.opponentId] },
  };
}

function finishedBetPayload(result) {
  const wonCara = result.winner === result.bet.creatorId;
  const side = wonCara ? 'Cara' : 'Coroa';
  const sponsor = wonCara ? result.bet.opponentId : result.bet.creatorId;
  return {
    content: [
      `${COIN} **| ${side}!**`,
      `🎉 **|** Parabéns <@${result.winner}>, você ganhou **${number(result.prize)} RCoins!** Financiado por <@${sponsor}>.`,
      `-# ${SHINE} Taxa da casa (${HOUSE_TAX_PERCENT}%): ${number(result.tax)} RCoins.`,
    ].join('\n'),
    allowedMentions: { parse: [], users: [result.winner, sponsor] },
  };
}

function cancelledBetPayload(bet) {
  return {
    content: `❌ A aposta entre <@${bet.creatorId}> e <@${bet.opponentId}> foi cancelada por falta de confirmação. Os RCoins foram devolvidos.`,
    components: [],
    allowedMentions: { parse: [] },
  };
}

module.exports = { activeBetPayload, cancelledBetPayload, finishedBetPayload };
