'use strict';

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');

function formatCoins(amount) {
  return new Intl.NumberFormat('pt-BR').format(amount);
}

function formatMultiplier(multiplier) {
  return multiplier === 1 ? '1x' : `${multiplier.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}x`;
}

function cellButton(game, cell, { reveal = false, triggeredCell = -1 } = {}) {
  const isBomb = game.bombCells.includes(cell);
  const selected = game.selectedCells.includes(cell);
  const button = new ButtonBuilder()
    .setCustomId(`mines:pick:${game.id}:${game.userId}:${cell}`)
    .setEmoji({ name: reveal ? (isBomb ? '🚫' : '💎') : selected ? '💎' : '🪙' })
    .setStyle(reveal ? (isBomb ? ButtonStyle.Danger : ButtonStyle.Success) : selected ? ButtonStyle.Success : ButtonStyle.Secondary)
    .setDisabled(reveal || selected);

  if (triggeredCell === cell) button.setEmoji({ name: '💥' });
  return button;
}

function boardRows(game, options = {}) {
  return Array.from({ length: 5 }, (_, row) => new ActionRowBuilder().addComponents(
    Array.from({ length: 5 }, (_, col) => cellButton(game, row * 5 + col, options)),
  ));
}

function activeMinesPayload(game, potentialPayout, multiplier) {
  const safeCellsRemaining = 25 - game.bombCount - game.selectedCells.length;
  const hasPicked = game.selectedCells.length > 0;
  const embed = new EmbedBuilder()
    .setColor(0xf1c40f)
    .setTitle('Mines Rivo')
    .setDescription([
      `💰 Aposta: **${formatCoins(game.stake)} RCoins**`,
      `💣 Bombas: **${game.bombCount}** · Casas seguras restantes: **${safeCellsRemaining}**`,
      '',
      `📈 Multiplicador atual: **${formatMultiplier(multiplier)}**`,
      `💎 Prêmio se retirar agora: **${formatCoins(potentialPayout)} RCoins**`,
      '',
      hasPicked ? 'Reaja com ✅ para retirar o prêmio acumulado.' : 'Reaja com ✅ para encerrar e receber a aposta de volta.',
    ].join('\n'));

  return {
    embeds: [embed],
    components: boardRows(game),
    allowedMentions: { parse: [] },
  };
}

function finishedMinesPayload(game, result) {
  const embed = new EmbedBuilder();
  if (result.status === 'hit') {
    embed
      .setColor(0xed4245)
      .setTitle('Mines Rivo')
      .setDescription(`**Você perdeu!**\n\nNão foi dessa vez... Você clicou em uma bomba e perdeu **${formatCoins(game.stake)} RCoins**.\n\nPara abrir um novo Mines basta usar o comando novamente!`);
  } else {
    const message = result.profit > 0
      ? `**Você retirou ${formatCoins(result.payout)} RCoins!**\n\nSeu lucro foi de **${formatCoins(result.profit)} RCoins**.`
      : result.profit < 0
        ? `**Você retirou ${formatCoins(result.payout)} RCoins.**\n\nO retorno ficou **${formatCoins(Math.abs(result.profit))} RCoins** abaixo da aposta.`
        : `**Você retirou ${formatCoins(result.payout)} RCoins!**`;
    embed
      .setColor(0x57f287)
      .setTitle('Mines Rivo')
      .setDescription(`${message}\n\nPara abrir um novo Mines basta usar o comando novamente!`);
  }

  return {
    embeds: [embed],
    components: boardRows(game, { reveal: true, triggeredCell: result.cell ?? -1 }),
    allowedMentions: { parse: [] },
  };
}

module.exports = { activeMinesPayload, finishedMinesPayload };
