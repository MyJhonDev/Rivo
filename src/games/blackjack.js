'use strict';

const { blackjackAction, cancelBlackjackGame, startBlackjackGame } = require('../database/accounts');
const { parseAmount } = require('../utils/parse-amount');
const { blackjackPayload } = require('./blackjack-ui');

async function startBlackjack(context) {
  const stake = parseAmount(context.amount);
  if (!stake) {
    await context.reply('Informe uma aposta válida, por exemplo `/bj valor:1k` ou `Rbj 1k`.');
    return;
  }

  const result = await startBlackjackGame(context.user.id, stake);
  if (result.status === 'insufficient-funds') {
    await context.reply(`${context.user}, você não tem RCoins suficientes. Seu saldo é **${new Intl.NumberFormat('pt-BR').format(result.balance)} RCoins**.`);
    return;
  }
  if (result.status === 'already-playing') {
    await context.reply(`${context.user}, você já tem uma partida ativa de Mines ou Blackjack.`);
    return;
  }

  try {
    await context.reply(await blackjackPayload(result.game, context.user, result.status === 'finished' ? result : null));
  } catch (error) {
    if (result.status === 'started') await cancelBlackjackGame(context.user.id, result.game.id).catch(() => {});
    throw error;
  }
}

async function playBlackjack(context, gameId, action) {
  const result = await blackjackAction(context.user.id, gameId, action);
  if (result.status === 'active' || result.status === 'finished') {
    await context.update(await blackjackPayload(result.game, context.user, result.status === 'finished' ? result : null));
    return;
  }

  const messages = {
    'insufficient-funds': `Saldo insuficiente para dobrar. Você tem **${new Intl.NumberFormat('pt-BR').format(result.balance)} RCoins**.`,
    'amount-too-large': 'O valor dobrado excederia o limite seguro de RCoins.',
    'not-found': 'Esta partida de Blackjack não está mais ativa.',
  };
  await context.followUp({ content: messages[result.status] || 'Não consegui atualizar essa partida.', ephemeral: true });
}

module.exports = { playBlackjack, startBlackjack };
