'use strict';

const { cancelPenaltyGame, startPenaltyGame, resolvePenaltyGame } = require('../database/accounts');
const { parseAmount } = require('../utils/parse-amount');
const { rfutPayload, rfutResultPayload } = require('./rfut-ui');

async function startRFootball(context) {
  const stake = parseAmount(context.amount);
  if (!stake) {
    await context.reply('Informe uma aposta válida, por exemplo `/fut valor:1k` ou `Rfut 1k`.');
    return;
  }
  const result = await startPenaltyGame(context.user.id, stake);
  if (result.status === 'insufficient-funds') {
    await context.reply(`${context.user}, você não tem RCoins suficientes. Seu saldo é **${new Intl.NumberFormat('pt-BR').format(result.balance)} RCoins**.`);
    return;
  }
  if (result.status === 'already-playing') {
    await context.reply(`${context.user}, você já tem uma partida ativa. Termine-a antes de iniciar outra.`);
    return;
  }
  if (result.status === 'amount-too-large') {
    await context.reply('Essa aposta poderia ultrapassar o limite seguro de RCoins do seu saldo.');
    return;
  }

  try {
    await context.reply(await rfutPayload(result.game));
  } catch (error) {
    await cancelPenaltyGame(context.user.id, result.game.id).catch(() => {});
    throw error;
  }
}

async function takePenaltyShot(context, gameId, side) {
  const result = await resolvePenaltyGame(context.user.id, gameId, side);
  if (result.status === 'finished') {
    await context.update(await rfutResultPayload(result));
    return;
  }
  const message = result.status === 'not-found'
    ? 'Esta cobrança de pênalti já foi finalizada ou não existe mais.'
    : 'Não consegui concluir essa cobrança. Tente novamente.';
  await context.followUp({ content: message, ephemeral: true });
}

module.exports = { startRFootball, takePenaltyShot };
