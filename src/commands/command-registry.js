'use strict';

const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder,
} = require('discord.js');
const { claimDaily, getLeaderboard, markDailyTask } = require('../database/accounts');
const { renderLeaderboard } = require('../rankings/render-leaderboard');
const { startMines } = require('../games/mines');
const { startBlackjack } = require('../games/blackjack');
const { startRFootball } = require('../games/rfut');
const { createPaymentCommand } = require('../games/pay');
const { showDailyTasks } = require('./tasks');
const { createBetCommand } = require('../games/bet');
const { createRaceCommand } = require('../races/race-commands');
const { createHelpPayload } = require('./help-menu');
const { addRcoins, removeRcoins } = require('./rcoin-admin');

const commands = new Map();

function formatAmount(amount) {
  return new Intl.NumberFormat('pt-BR').format(amount);
}

function formatCompact(amount) {
  if (amount < 1_000) return String(amount);
  const units = [[1_000_000_000, 'B'], [1_000_000, 'M'], [1_000, 'K']];
  for (const [divisor, suffix] of units) {
    if (amount >= divisor) return `${(Math.floor(amount / (divisor / 10)) / 10).toFixed(1)}${suffix}`;
  }
  return String(amount);
}

async function showBalance(context) {
  const target = context.target || context.user;
  const taskProgress = target.id === context.user.id ? await markDailyTask(context.user.id, 'atm') : null;
  const leaderboard = await getLeaderboard(target.id);
  const account = leaderboard.entries.find((entry) => entry.id === target.id);
  const rewardMessage = taskProgress?.reward
    ? `\n\n🎉 Você completou todas as tarefas diárias e ganhou **${formatAmount(taskProgress.reward)} RCoins**!`
    : '';
  const message = `O saldo de ${target} é **${formatAmount(account.rcoins)} RCoins (${formatCompact(account.rcoins)})**.\n\nEstá em **#${formatAmount(leaderboard.userPosition)} lugar** no ranking! Veja outros ostentadores em \`Rrank\`.\n\n-# 👑 Ranking do Top 1: \`Rrank\`${rewardMessage}`;
  await context.reply(message);
}

async function showHelp(context) {
  await context.reply(createHelpPayload('home', context.user.id));
}

async function showDaily(context) {
  const result = await claimDaily(context.user.id);
  if (!result.claimed) {
    const nextClaimUnix = Math.floor(result.nextClaimAt / 1000);
    await context.reply(`${context.user}, você já resgatou seu daily. Tente novamente <t:${nextClaimUnix}:R>.`);
    return;
  }

  const tasks = await markDailyTask(context.user.id, 'daily');
  const nextClaimUnix = Math.floor(result.nextClaimAt / 1000);
  const taskReward = tasks.reward
    ? `\n\n🎉 Você completou todas as tarefas diárias e ganhou **${formatAmount(tasks.reward)} RCoins**!`
    : '';
  await context.reply(`${context.user}, você resgatou seu daily e ganhou **${formatAmount(result.reward)} RCoins**! Seu saldo agora é **${formatAmount(tasks.balance)} RCoins**.\n\n-# Seu próximo resgate estará disponível <t:${nextClaimUnix}:R>.${taskReward}`);
}

function pageButtons(page, totalPages, ownerId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`rank:prev:${page}:${ownerId}`)
      .setLabel('Voltar')
      .setEmoji({ name: '◀️' })
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page <= 1),
    new ButtonBuilder()
      .setCustomId(`rank:next:${page}:${ownerId}`)
      .setLabel('Próximo')
      .setEmoji({ name: '▶️' })
      .setStyle(ButtonStyle.Primary)
      .setDisabled(page >= totalPages),
  );
}

async function createLeaderboardPayload({ userId, page = 1, resolveUser }) {
  const leaderboard = await getLeaderboard(userId);
  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(leaderboard.total / pageSize));
  const currentPage = Math.max(1, Math.min(totalPages, Number.isSafeInteger(page) ? page : 1));
  const entries = leaderboard.entries.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const image = await renderLeaderboard(entries, currentPage, totalPages, resolveUser);
  return {
    content: `🏆 **Placar de RCoins** · Página **${currentPage}/${totalPages}**`,
    files: [new AttachmentBuilder(image, { name: 'ranking-rcoins.png' })],
    attachments: [],
    components: [pageButtons(currentPage, totalPages, userId)],
    allowedMentions: { parse: [] },
  };
}

async function showRank(context) {
  const payload = await createLeaderboardPayload({
    userId: context.user.id,
    page: context.page || 1,
    resolveUser: context.resolveUser,
  });
  await context.reply(payload);
}

for (const name of ['atm', 'bal']) {
  const description = name === 'atm' ? 'Veja seu saldo ou o de outra pessoa e sua posição.' : 'Consulte seu saldo de RCoins.';
  const slash = new SlashCommandBuilder().setName(name).setDescription(description);
  if (name === 'atm') {
    slash.addUserOption((option) => option.setName('usuario').setDescription('Pessoa cujo saldo deseja consultar.'));
  }
  commands.set(name, { slash, execute: showBalance });
}

commands.set('radd', {
  slash: new SlashCommandBuilder()
    .setName('radd')
    .setDescription('Adicione RCoins ao saldo de um usuário.')
    .addUserOption((option) => option.setName('usuario').setDescription('Usuário que receberá RCoins.').setRequired(true))
    .addStringOption((option) => option.setName('valor').setDescription('Quantidade de RCoins a adicionar.').setMinLength(1).setMaxLength(32).setRequired(true)),
  execute: addRcoins,
});

commands.set('rremove', {
  slash: new SlashCommandBuilder()
    .setName('rremove')
    .setDescription('Remova RCoins do saldo de um usuário.')
    .addUserOption((option) => option.setName('usuario').setDescription('Usuário de quem remover RCoins.').setRequired(true))
    .addStringOption((option) => option.setName('valor').setDescription('Quantidade de RCoins a remover.').setMinLength(1).setMaxLength(32).setRequired(true)),
  execute: removeRcoins,
});

commands.set('help', {
  slash: new SlashCommandBuilder().setName('help').setDescription('Veja os comandos do Rivo organizados por categoria.'),
  execute: showHelp,
});

commands.set('daily', {
  slash: new SlashCommandBuilder().setName('daily').setDescription('Resgate seu prêmio diário de RCoins.'),
  execute: showDaily,
});

commands.set('rank', {
  slash: new SlashCommandBuilder()
    .setName('rank')
    .setDescription('Veja o ranking global de RCoins.')
    .addIntegerOption((option) => option.setName('pagina').setDescription('Página do ranking.').setMinValue(1)),
  execute: showRank,
});

commands.set('mines', {
  slash: new SlashCommandBuilder()
    .setName('mines')
    .setDescription('Jogue Mines com RCoins em um tabuleiro 5x5.')
    .addStringOption((option) => option.setName('aposta').setDescription('Valor: 1k, 1.2m, 1b, 1t ou inteiro.').setMinLength(1).setMaxLength(32).setRequired(true))
    .addIntegerOption((option) => option.setName('bombas').setDescription('Quantidade de bombas no tabuleiro.').setMinValue(2).setMaxValue(6).setRequired(true)),
  execute: startMines,
});

commands.set('bj', {
  slash: new SlashCommandBuilder()
    .setName('bj')
    .setDescription('Jogue Blackjack apostando RCoins.')
    .addStringOption((option) => option.setName('valor').setDescription('Aposta: 1k, 1.2m, 1b ou inteiro.').setMinLength(1).setMaxLength(32).setRequired(true)),
  execute: startBlackjack,
});

commands.set('fut', {
  slash: new SlashCommandBuilder()
    .setName('fut')
    .setDescription('Chute um pênalti para tentar ganhar RCoins.')
    .addStringOption((option) => option.setName('valor').setDescription('Aposta: 1k, 1.2m, 1b ou inteiro.').setMinLength(1).setMaxLength(32).setRequired(true)),
  execute: startRFootball,
});

commands.set('tarefas', {
  slash: new SlashCommandBuilder().setName('tarefas').setDescription('Veja suas tarefas diárias e a recompensa de 15.000 RCoins.'),
  execute: showDailyTasks,
});

commands.set('rpay', {
  slash: new SlashCommandBuilder()
    .setName('rpay')
    .setDescription('Envie RCoins para outra pessoa com confirmação do destinatário.')
    .addUserOption((option) => option.setName('usuario').setDescription('Quem receberá o pagamento.').setRequired(true))
    .addStringOption((option) => option.setName('valor').setDescription('Quantidade: 1k, 1.2m, 1b ou inteiro.').setMinLength(1).setMaxLength(32).setRequired(true)),
  execute: createPaymentCommand,
});

commands.set('bet', {
  slash: new SlashCommandBuilder()
    .setName('bet')
    .setDescription('Desafie alguém para uma aposta de cara ou coroa em RCoins.')
    .addUserOption((option) => option.setName('jogador').setDescription('Pessoa que você quer desafiar.').setRequired(true))
    .addStringOption((option) => option.setName('aposta').setDescription('Valor: 1k, 1.2m, 1b, 1t ou inteiro.').setMinLength(1).setMaxLength(32).setRequired(true)),
  execute: createBetCommand,
});

commands.set('race', {
  slash: new SlashCommandBuilder()
    .setName('race')
    .setDescription('Crie uma corrida de RCoins com participantes e sorteio.')
    .addStringOption((option) => option.setName('valor').setDescription('Entrada: 1k, 1.2m, 1b, 1t ou inteiro.').setMinLength(1).setMaxLength(32).setRequired(true))
    .addIntegerOption((option) => option.setName('limite').setDescription('0 usa o limite padrão de 2; máximo 20.').setMinValue(0).setMaxValue(20).setRequired(true)),
  execute: createRaceCommand,
});

function getSlashCommandData() {
  return [...commands.values()].map(({ slash }) => slash.toJSON());
}

async function executeCommand(name, context) {
  const command = commands.get(name);
  if (!command) return false;
  await command.execute(context);
  return true;
}

module.exports = { createLeaderboardPayload, executeCommand, getSlashCommandData };
