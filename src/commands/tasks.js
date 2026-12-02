'use strict';

const { EmbedBuilder } = require('discord.js');
const { getDailyTaskProgress } = require('../database/accounts');

const TASKS = Object.freeze([
  ['daily', '🎁 Resgatar seu daily, Rdaily'],
  ['atm', '🔎 Ver seu saldo, Ratm'],
  ['fut', '⚽ Jogar fut, Rfut'],
  ['race', '🏁 Participar de uma corrida, Rrace'],
  ['pay', '💸 Enviar RCoins, Rpay'],
]);
const number = (value) => new Intl.NumberFormat('pt-BR').format(value);

async function showDailyTasks(context) {
  const progress = await getDailyTaskProgress(context.user.id);
  const lines = TASKS.map(([id, description]) => {
    const checked = progress.completed.includes(id);
    return `${checked ? '✅️' : '0/1'} ${description}`;
  });
  const rewardLine = progress.rewarded
    ? `✅ Você já recebeu suas **${number(15_000)} RCoins** pelas tarefas de hoje.`
    : progress.rewardPending
      ? '⏳ Tarefas completas! A recompensa será creditada assim que houver espaço seguro no seu saldo.'
      : `Complete todas para ganhar **${number(15_000)} RCoins**.`;
  if (progress.reward) lines.push(`🎉 Recompensa recebida agora: **${number(progress.reward)} RCoins**!`);

  const embed = new EmbedBuilder()
    .setColor(0xf4cf45)
    .setTitle(`🎯 Tarefas diárias · ${progress.completed.length}/${progress.total}`)
    .setDescription([
      ...lines,
      '',
      rewardLine,
      '',
      `🔄 Próxima lista <t:${Math.floor(progress.resetAt / 1000)}:R>.`,
    ].join('\n'));
  await context.reply({
    content: `<@${context.user.id}>`,
    embeds: [embed],
    allowedMentions: { users: [context.user.id] },
  });
}

module.exports = { showDailyTasks };
