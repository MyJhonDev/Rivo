'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { calculateHouseTax, HOUSE_TAX_PERCENT } = require('../economy/house-tax');
const COIN = '🪙';
const SHINE = '✨';

const number = (value) => new Intl.NumberFormat('pt-BR').format(value);
const RACE_COLOR = 0xf5d942;

function raceParticipants(race) {
  return race.participants.map((participant) => `🚕 │ <@${participant.userId}>`).join('\n');
}

function activeRacePayload(race, taskReward = 0, taskUserId = race.creatorId) {
  const pool = race.entryFee * race.participants.length;
  const tax = calculateHouseTax(pool);
  const netPrize = pool - tax;
  const join = new ButtonBuilder()
    .setCustomId(`race:join:${race.id}`)
    .setLabel('Entrar')
    .setEmoji('🏁')
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(race.participants.length >= race.limit);
  const finish = new ButtonBuilder()
    .setCustomId(`race:finish:${race.id}:${race.creatorId}`)
    .setLabel('Largar')
    .setEmoji('✅')
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(race.participants.length < 2);
  const description = [
    `**Preço para participar:** ${COIN} ${number(race.entryFee)} RCoins`,
    `**Prêmio bruto:** ${COIN} ${number(pool)} RCoins`,
    `**Prêmio após taxa de ${HOUSE_TAX_PERCENT}%:** ${COIN} ${number(netPrize)} RCoins`,
    `-# ${SHINE} A taxa de ${HOUSE_TAX_PERCENT}% (${number(tax)} RCoins) vai para a tesouraria do Rivo.`,
    `**Para participar:** Clique em "🏁", esta corrida terá apenas um ganhador e ele será revelado quando <@${race.creatorId}> clicar em "✅", após 60 segundos ou quando tiver ${race.limit} participantes!`,
    '',
    `**Ganhador:** Ninguém, ainda`,
    '',
    `**Participantes ${race.participants.length}/${race.limit}:**`,
    raceParticipants(race) || 'Ninguém ainda',
    '',
    `Largada em | <t:${Math.floor(race.endsAt / 1000)}:F>`,
    ...(taskReward ? [`\n🎉 <@${taskUserId}> completou as tarefas diárias e recebeu **${number(taskReward)} RCoins**.`] : []),
  ].join('\n');

  const embed = new EmbedBuilder()
    .setColor(RACE_COLOR)
    .setTitle('🚕 Corrida de Veículos')
    .setDescription(description);

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(join, finish)],
    allowedMentions: { parse: [], users: race.participants.map((participant) => participant.userId) },
  };
}

function finishedRacePayload(result) {
  const race = result.race;
  const participants = raceParticipants(race) || 'Ninguém';
  if (result.status === 'cancelled') {
    const embed = new EmbedBuilder()
      .setColor(RACE_COLOR)
      .setTitle('🚕 Corrida de Veículos · Cancelada')
      .setDescription([
        'A corrida terminou com menos de 2 participantes. As entradas foram devolvidas.',
        '',
        `**Participantes ${race.participants.length}/${race.limit}:**`,
        participants,
      ].join('\n'));
    return { embeds: [embed], components: [], allowedMentions: { parse: [] } };
  }

  const embed = new EmbedBuilder()
    .setColor(RACE_COLOR)
    .setTitle('🚕 Corrida de Veículos · Encerrada')
    .setDescription([
      `**Ganhador:** <@${result.winner}>`,
      `**Prêmio líquido:** ${COIN} ${number(result.prize)} RCoins`,
      `-# ${SHINE} Taxa da casa (${HOUSE_TAX_PERCENT}%): ${number(result.tax)} RCoins.`,
      '',
      `**Participantes ${race.participants.length}/${race.limit}:**`,
      participants,
    ].join('\n'));
  return { embeds: [embed], components: [], allowedMentions: { parse: [], users: race.participants.map((participant) => participant.userId) } };
}

module.exports = { activeRacePayload, finishedRacePayload };
