'use strict';

const { getActiveRaces, resolveRace } = require('../database/accounts');
const { finishedRacePayload } = require('./race-ui');

const timers = new Map();

function clearRaceTimer(raceId) {
  const timer = timers.get(raceId);
  if (timer) clearTimeout(timer);
  timers.delete(raceId);
}

async function editRaceMessage(client, race, payload, logger) {
  if (!race.channelId || !race.messageId) return;
  try {
    const channel = await client.channels.fetch(race.channelId);
    const message = await channel.messages.fetch(race.messageId);
    await message.edit(payload);
  } catch (error) {
    logger.error(`Não foi possível atualizar a mensagem da corrida ${race.id}.`, error);
  }
}

function scheduleRace(race, client, logger) {
  clearRaceTimer(race.id);
  const delay = Math.max(0, race.endsAt - Date.now());
  const timer = setTimeout(async () => {
    timers.delete(race.id);
    try {
      const result = await resolveRace(race.id, { treasuryId: client.user.id });
      if (result.status === 'finished' || result.status === 'cancelled') {
        await editRaceMessage(client, result.race, finishedRacePayload(result), logger);
        if (result.status === 'cancelled' && result.race.channelId && result.race.messageId) {
          const channel = await client.channels.fetch(result.race.channelId);
          const original = await channel.messages.fetch(result.race.messageId);
          await original.reply({
            content: `⏰ <@${result.race.creatorId}>, sua Rrace foi cancelada por falta de participantes. A entrada foi devolvida em RCoins.`,
            allowedMentions: { users: [result.race.creatorId] },
          }).catch((error) => logger.error(`Não foi possível avisar sobre o cancelamento da corrida ${race.id}.`, error));
        }
      }
    } catch (error) {
      logger.error(`Falha ao encerrar automaticamente a corrida ${race.id}.`, error);
    }
  }, delay);
  timer.unref?.();
  timers.set(race.id, timer);
}

async function finishRaceNow(raceId, requesterId, treasuryId) {
  const result = await resolveRace(raceId, { forced: true, requesterId, treasuryId });
  if (result.status === 'finished' || result.status === 'cancelled') clearRaceTimer(raceId);
  return result;
}

async function resumeRaceTimers(client, logger) {
  const races = await getActiveRaces();
  for (const race of races) scheduleRace(race, client, logger);
  logger.info(`${races.length} corrida(s) ativa(s) restaurada(s).`);
}

module.exports = { clearRaceTimer, editRaceMessage, finishRaceNow, resumeRaceTimers, scheduleRace };
