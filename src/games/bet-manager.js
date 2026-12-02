'use strict';

const { cancelBet, getActiveBets } = require('../database/accounts');
const { activeBetPayload, cancelledBetPayload } = require('./bet-ui');

const timers = new Map();

function clearBetTimer(betId) {
  const timer = timers.get(betId);
  if (timer) clearTimeout(timer);
  timers.delete(betId);
}

async function updateBetMessage(client, bet, payload, logger) {
  if (!bet.channelId || !bet.messageId) return;
  try {
    const channel = await client.channels.fetch(bet.channelId);
    const message = await channel.messages.fetch(bet.messageId);
    await message.edit(payload);
  } catch (error) {
    logger.error(`Não foi possível atualizar a mensagem da aposta ${bet.id}.`, error);
  }
}

function scheduleBet(bet, client, logger) {
  clearBetTimer(bet.id);
  const timer = setTimeout(async () => {
    timers.delete(bet.id);
    try {
      const result = await cancelBet(bet.id);
      if (result.status !== 'cancelled') return;
      await updateBetMessage(client, result.bet, cancelledBetPayload(result.bet), logger);
      if (result.bet.channelId && result.bet.messageId) {
        const channel = await client.channels.fetch(result.bet.channelId);
        const original = await channel.messages.fetch(result.bet.messageId);
        await original.reply({
          content: !result.bet.accepted.includes(result.bet.opponentId)
            ? `⏰ A aposta foi cancelada porque <@${result.bet.opponentId}> não aceitou em 60 segundos. Os RCoins apostados foram devolvidos a <@${result.bet.creatorId}>.`
            : `⏰ A aposta foi cancelada porque <@${result.bet.creatorId}> não confirmou em 60 segundos. Os RCoins apostados foram devolvidos aos dois participantes.`,
          allowedMentions: { users: [result.bet.creatorId, result.bet.opponentId] },
        }).catch((error) => logger.error(`Não foi possível avisar sobre o cancelamento da aposta ${result.bet.id}.`, error));
      }
    } catch (error) {
      logger.error(`Falha ao cancelar automaticamente a aposta ${bet.id}.`, error);
    }
  }, Math.max(0, bet.endsAt - Date.now()));
  timer.unref?.();
  timers.set(bet.id, timer);
}

async function resumeBetTimers(client, logger) {
  const bets = await getActiveBets();
  for (const bet of bets) scheduleBet(bet, client, logger);
  logger.info(`${bets.length} aposta(s) ativa(s) restaurada(s).`);
}

module.exports = { clearBetTimer, resumeBetTimers, scheduleBet, updateBetMessage };
