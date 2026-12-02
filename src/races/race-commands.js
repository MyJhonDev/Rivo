'use strict';

const { cancelRace, setRaceMessage, startRace } = require('../database/accounts');
const { parseAmount } = require('../utils/parse-amount');
const { activeRacePayload } = require('./race-ui');
const { scheduleRace } = require('./race-manager');

async function createRaceCommand(context) {
  const entryFee = parseAmount(context.amount);
  if (!entryFee) {
    await context.reply('Informe um valor válido, por exemplo `/race valor:1.2k limite:2` ou `Rrace 1.2k 2`.');
    return;
  }

  const limit = Number(context.limit);
  if (!Number.isSafeInteger(limit) || (limit !== 0 && (limit < 2 || limit > 20))) {
    await context.reply('O limite deve ser **0** (padrão 2) ou entre **2 e 20** participantes.');
    return;
  }

  const result = await startRace(context.user.id, entryFee, limit);
  if (result.status === 'insufficient-funds') {
    await context.reply(`${context.user}, você não tem saldo suficiente para entrar na corrida. Seu saldo: **${new Intl.NumberFormat('pt-BR').format(result.balance)} RCoins**.`);
    return;
  }

  try {
    const message = await context.reply(activeRacePayload(result.race, result.taskReward));
    if (message?.id && message?.channelId) {
      await setRaceMessage(result.race.id, message.channelId, message.id);
      scheduleRace({ ...result.race, channelId: message.channelId, messageId: message.id }, context.client, context.logger);
    } else {
      scheduleRace(result.race, context.client, context.logger);
    }
  } catch (error) {
    await cancelRace(result.race.id).catch(() => {});
    throw error;
  }
}

module.exports = { createRaceCommand };
