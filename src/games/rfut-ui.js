'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} = require('discord.js');

const ASSET_DIR = path.resolve(__dirname, '../../assets/rfut');
const SIDES = Object.freeze(['ESQUERDA', 'MEIO', 'DIREITA']);
const RESULT_IMAGES = Object.freeze({
  goal: ['goal-left.png', 'goal-center.png', 'goal-right.png'],
  saved: ['save-left.png', 'save-center.png', 'save-right.png'],
});
const number = (value) => new Intl.NumberFormat('pt-BR').format(value);

async function rfutPayload(game) {
  const kickoffImage = await fs.readFile(path.join(ASSET_DIR, 'kickoff.png'));
  const buttons = new ActionRowBuilder().addComponents(
    SIDES.map((side, index) => new ButtonBuilder()
      .setCustomId(`rfut:${index}:${game.id}:${game.userId}`)
      .setLabel(side)
      .setStyle(index === 1 ? ButtonStyle.Secondary : ButtonStyle.Primary)),
  );
  const embed = new EmbedBuilder()
    .setColor(0x168ad0)
    .setTitle('⚽ Cobrança de pênalti')
    .setDescription(`Aposta: **${number(game.stake)} RCoins**\nEscolha onde chutar. O goleiro vai pular aleatoriamente para um dos três lados. Se ele escolher outro lado, é **gol** e você recebe **1,5x** a aposta (incluindo a entrada).`)
    .setImage('attachment://rfut-inicio.png');
  return {
    content: `<@${game.userId}>`,
    embeds: [embed],
    files: [new AttachmentBuilder(kickoffImage, { name: 'rfut-inicio.png' })],
    attachments: [],
    components: [buttons],
    allowedMentions: { users: [game.userId] },
  };
}

async function rfutResultPayload(result) {
  const filename = RESULT_IMAGES[result.outcome]?.[result.shotSide];
  if (!filename) throw new Error('Resultado visual inválido para a cobrança de pênalti.');
  const image = await fs.readFile(path.join(ASSET_DIR, filename));
  const sideNames = ['esquerda', 'meio', 'direita'];
  const summary = result.outcome === 'goal'
    ? `**GOOOL!** Você chutou para a **${sideNames[result.shotSide]}**, o goleiro pulou para a **${sideNames[result.goalkeeperSide]}** e você ganhou **${number(result.payout)} RCoins**. Lucro: **${number(result.profit)} RCoins**.`
    : `**DEFENDEU!** Você chutou para a **${sideNames[result.shotSide]}** e o goleiro também foi para a **${sideNames[result.goalkeeperSide]}**. Você perdeu **${number(result.stake)} RCoins**.`;
  const embed = new EmbedBuilder()
    .setColor(result.outcome === 'goal' ? 0x219653 : 0x991b25)
    .setDescription(`${summary}${result.taskReward ? `\n\n🎉 Tarefas diárias completas! Você recebeu **${number(result.taskReward)} RCoins**.` : ''}`)
    .setImage(`attachment://${filename}`)
    .setFooter({ text: `Saldo: ${number(result.balance)} RCoins` });
  return {
    content: `<@${result.userId}>`,
    embeds: [embed],
    files: [new AttachmentBuilder(image, { name: filename })],
    attachments: [],
    components: [],
    allowedMentions: { users: [result.userId] },
  };
}

module.exports = { rfutPayload, rfutResultPayload };
