'use strict';

const { cancelMinesGame, setMinesMessage, startMinesGame } = require('../database/accounts');
const { parseAmount } = require('../utils/parse-amount');
const { activeMinesPayload } = require('./mines-ui');

const CASHOUT_EMOJI = '✅';

function potentialPayout(stake, bombCount, safeCount) {
  if (safeCount === 0) return stake;
  let probability = 1;
  for (let pick = 0; pick < safeCount; pick++) {
    probability *= (25 - bombCount - pick) / (25 - pick);
  }
  return Math.floor(stake * 0.9 / probability);
}

async function startMines(context) {
  const stake = parseAmount(context.stake);
  if (!stake) {
    await context.reply('Informe uma aposta válida: `/mines aposta:1.2k bombas:3` ou `Rmines 1.2k 3`.');
    return;
  }

  const result = await startMinesGame(context.user.id, stake, context.bombCount);
  if (result.status === 'insufficient-funds') {
    await context.reply(`${context.user}, você não tem RCoins suficientes. Seu saldo é **${new Intl.NumberFormat('pt-BR').format(result.balance)} RCoins**.`);
    return;
  }
  if (result.status === 'already-playing') {
    await context.reply(`${context.user}, você já tem uma partida de Mines em andamento. Termine-a antes de iniciar outra.`);
    return;
  }

  try {
    const gameMessage = await context.reply(activeMinesPayload(result.game, stake, 1));
    if (gameMessage?.id && gameMessage?.channelId) {
      await setMinesMessage(context.user.id, result.game.id, gameMessage.channelId, gameMessage.id);
      await gameMessage.react(CASHOUT_EMOJI).catch((error) => context.logger?.warn('Não foi possível adicionar a reação de saque do Mines.', error));
    }
  } catch (error) {
    await cancelMinesGame(context.user.id, result.game.id).catch(() => {});
    throw error;
  }
}

module.exports = { potentialPayout, startMines };
