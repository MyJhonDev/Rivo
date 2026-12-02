'use strict';

const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} = require('discord.js');
const { renderBlackjack } = require('./blackjack-renderer');

const number = (value) => new Intl.NumberFormat('pt-BR').format(value);

function gameButtons(game) {
  const id = game.id;
  const owner = game.userId;
  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`bj:hit:${id}:${owner}`).setLabel('Pedir').setEmoji('🃏').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`bj:double:${id}:${owner}`).setLabel('Dobrar aposta').setEmoji('💰').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`bj:stand:${id}:${owner}`).setLabel('Parar').setEmoji('✋').setStyle(ButtonStyle.Success),
  );
  const help = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`bj:help:${id}:${owner}`).setLabel('Como jogar?').setStyle(ButtonStyle.Secondary),
  );
  return [actions, help];
}

async function blackjackPayload(game, user, result = null) {
  const image = await renderBlackjack(game, user, result);
  const embed = new EmbedBuilder()
    .setColor(result?.outcome === 'win' ? 0x219653 : result ? 0x991b25 : 0x121316)
    .setImage('attachment://blackjack.png')
    .setFooter({ text: result ? `Aposta: ${number(game.stake)} RCoins` : `Vitória paga 2x (lucro líquido de 1x a aposta) · Aposta: ${number(game.stake)} RCoins` });

  if (result) {
    const summary = result.outcome === 'win'
      ? `Vitória! Você recebeu **${number(result.payout)} RCoins**. Lucro: **${number(result.profit)} RCoins**.`
      : result.outcome === 'push'
        ? `Empate! Sua aposta de **${number(game.stake)} RCoins** foi devolvida.`
        : result.outcome === 'bust'
          ? `Você passou de 21 e perdeu **${number(game.stake)} RCoins**.`
          : `O dealer venceu. Você perdeu **${number(game.stake)} RCoins**.`;
    embed.setDescription(summary);
  } else {
    embed.setDescription('Comecei bonzinho. Não se acostuma.');
  }

  return {
    content: `<@${game.userId}> · 💰 **${number(game.stake)} RCoins**`,
    embeds: [embed],
    files: [new AttachmentBuilder(image, { name: 'blackjack.png' })],
    attachments: [],
    components: result ? [] : gameButtons(game),
    allowedMentions: { users: [game.userId] },
  };
}

function blackjackHelpPayload() {
  return {
    content: [
      '**Como jogar Blackjack**',
      '• **Pedir:** compra uma carta.',
      '• **Dobrar aposta:** dobra a entrada, compra uma carta e encerra sua vez (precisa ter saldo).',
      '• **Parar:** encerra sua vez; o dealer compra até chegar a 17.',
      '• Passar de 21 perde a aposta; empate devolve a entrada; vitória paga **2x** (incluindo a aposta).',
    ].join('\n'),
    allowedMentions: { parse: [] },
  };
}

module.exports = { blackjackHelpPayload, blackjackPayload };
