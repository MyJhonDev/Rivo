'use strict';

const { ActionRowBuilder, EmbedBuilder, StringSelectMenuBuilder } = require('discord.js');

const CATEGORIES = Object.freeze({
  home: {
    title: '📚 Central de ajuda do Rivo',
    description: 'Escolha uma categoria no menu.',
  },
  economy: {
    title: '💰 Economia',
    description: [
      '**/atm [usuario]** · **Ratm [@usuário]** — consulte seu saldo ou o de outra pessoa e sua posição.',
      '**/bal** · **Rbal** — saldo.',
      '**/rpay usuario valor** · **Rpay @usuário valor** — enviar RCoins com confirmação do destinatário.',
      '**/daily** · **Rdaily** — recompensa diária.',
      '**/tarefas** · **Rtarefas** — complete tarefas diárias e ganhe 15.000 RCoins.'
    ].join('\n'),
  },
  games: {
    title: '🎮 Jogos',
    description: [
      '**/mines** · **Rmines** — jogar Mines.',
      '**/bj** · **Rbj** — jogar Blackjack.',
      '**/fut** · **Rfut** — bater um pênalti por RCoins.',
      '**/race** · **Rrace** — criar uma corrida.',
      '**/bet** · **Rbet** — desafiar alguém para uma aposta.',
    ].join('\n'),
  },
  rankings: {
    title: '🏆 Rankings',
    description: [
      '**/rank** · **Rrank** — ranking de RCoins.',
    ].join('\n'),
  },
});

function createHelpPayload(category = 'home', ownerId) {
  const selected = CATEGORIES[category] ? category : 'home';
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`help:${ownerId}`)
    .setPlaceholder('Escolha uma categoria')
    .addOptions([
      { label: 'Início', value: 'home', description: 'Voltar ao início', emoji: { name: '📚' }, default: selected === 'home' },
      { label: 'Economia', value: 'economy', description: 'Comandos de economia', emoji: { name: '💰' }, default: selected === 'economy' },
      { label: 'Jogos', value: 'games', description: 'Comandos de jogos', emoji: { name: '🎮' }, default: selected === 'games' },
      { label: 'Rankings', value: 'rankings', description: 'Comandos de ranking', emoji: { name: '🏆' }, default: selected === 'rankings' },
    ]);

  const embed = new EmbedBuilder()
    .setColor(0xf4cf45)
    .setTitle(CATEGORIES[selected].title)
    .setDescription(CATEGORIES[selected].description);

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)],
    allowedMentions: { parse: [] },
  };
}

module.exports = { createHelpPayload };
