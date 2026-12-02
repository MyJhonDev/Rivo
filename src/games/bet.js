'use strict';

const { acceptBet, cancelBet, startBet, setBetMessage } = require('../database/accounts');
const { parseAmount } = require('../utils/parse-amount');
const { activeBetPayload } = require('./bet-ui');
const { scheduleBet } = require('./bet-manager');

async function createBetCommand(context) {
  const stake = parseAmount(context.amount);
  if (!stake || !context.opponent) {
    await context.reply('Use `/bet jogador:@usuário aposta:1k` ou `Rbet @usuário 1k`.');
    return;
  }
  const botId = context.client?.user?.id;
  if (context.opponent.bot && context.opponent.id !== botId) {
    await context.reply('Você só pode desafiar outra pessoa ou o Rivo.');
    return;
  }
  const againstBot = context.opponent.id === botId;
  const result = await startBet(context.user.id, context.opponent.id, stake);
  if (result.status === 'insufficient-funds') {
    await context.reply(`${context.user}, saldo insuficiente. Você tem **${new Intl.NumberFormat('pt-BR').format(result.balance)} RCoins**.`);
    return;
  }

  let bet = result.bet;
  if (againstBot) {
    let accepted;
    try {
      accepted = await acceptBet(botId, result.bet.id, botId);
    } catch (error) {
      await cancelBet(result.bet.id).catch(() => {});
      throw error;
    }
    if (accepted.status === 'insufficient-funds') {
      await cancelBet(result.bet.id);
      await context.reply('A tesouraria do Rivo não tem saldo suficiente para cobrir essa aposta.');
      return;
    }
    if (accepted.status !== 'accepted') {
      await cancelBet(result.bet.id).catch(() => {});
      throw new Error(`A aceitação automática da aposta contra o Rivo falhou (${accepted.status}).`);
    }
    bet = accepted.bet;
  }

  try {
    const message = await context.reply(activeBetPayload(bet, botId));
    if (message?.id && message?.channelId) {
      await setBetMessage(bet.id, message.channelId, message.id);
      scheduleBet({ ...bet, channelId: message.channelId, messageId: message.id }, context.client, context.logger);
    } else {
      scheduleBet(bet, context.client, context.logger);
    }
  } catch (error) {
    await cancelBet(result.bet.id).catch(() => {});
    throw error;
  }
}

module.exports = { createBetCommand };
