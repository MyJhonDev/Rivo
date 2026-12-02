'use strict';

const { Events } = require('discord.js');
const { createLeaderboardPayload, executeCommand } = require('../commands/command-registry');
const {
  acceptBet,
  acceptPayment,
  cashoutMinesGame,
  getActiveMinesGameByMessage,
  joinRace,
  resolveRace,
  selectMinesCell,
} = require('../database/accounts');
const { activeMinesPayload, finishedMinesPayload } = require('../games/mines-ui');
const { createHelpPayload } = require('../commands/help-menu');
const { activeRacePayload, finishedRacePayload } = require('../races/race-ui');
const { clearRaceTimer, finishRaceNow } = require('../races/race-manager');
const { activeBetPayload, finishedBetPayload } = require('../games/bet-ui');
const { clearBetTimer } = require('../games/bet-manager');
const { clearPaymentTimer } = require('../games/pay-manager');
const { completedPaymentPayload, expiredPaymentPayload, pendingPaymentPayload, settledPaymentPayload } = require('../games/pay-ui');
const { playBlackjack } = require('../games/blackjack');
const { blackjackHelpPayload } = require('../games/blackjack-ui');
const { takePenaltyShot } = require('../games/rfut');
const { parseAmount } = require('../utils/parse-amount');

const MINES_CASHOUT_EMOJI = '✅';

function resolveCachedUser(client, userId) {
  return client.users.cache.get(userId) || client.users.fetch(userId);
}

async function editMinesMessage(client, game, payload) {
  if (!game.channelId || !game.messageId) return;
  const channel = await client.channels.fetch(game.channelId);
  const message = await channel.messages.fetch(game.messageId);
  await message.edit(payload);
}

function registerCommandHandlers(client, logger, config) {
  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isButton() || interaction.isStringSelectMenu()) {
      const rankMatch = interaction.isButton() && /^rank:(prev|next):(\d+):(\d{17,20})$/.exec(interaction.customId);
      const minesMatch = interaction.isButton() && /^mines:pick:([\da-f-]{36}):(\d{17,20}):(\d{1,2})$/.exec(interaction.customId);
      const legacyMinesMatch = interaction.isStringSelectMenu() && /^mines:cell:([\da-f-]{36}):(\d{17,20})$/.exec(interaction.customId);
      const helpMatch = interaction.isStringSelectMenu() && /^help:(\d{17,20})$/.exec(interaction.customId);
      const raceJoinMatch = interaction.isButton() && /^race:join:([\da-f-]{36})$/.exec(interaction.customId);
      const betMatch = interaction.isButton() && /^bet:accept:([\da-f-]{36})$/.exec(interaction.customId);
      const paymentMatch = interaction.isButton() && /^pay:accept:([\da-f-]{36})$/.exec(interaction.customId);
      const blackjackMatch = interaction.isButton() && /^bj:(hit|double|stand|help):([\da-f-]{36}):(\d{17,20})$/i.exec(interaction.customId);
      const rfutMatch = interaction.isButton() && /^rfut:([0-2]):([\da-f-]{36}):(\d{17,20})$/i.exec(interaction.customId);
      const raceFinishMatch = interaction.isButton() && /^race:finish:([\da-f-]{36}):(\d{17,20})$/.exec(interaction.customId);
      if (!rankMatch && !minesMatch && !legacyMinesMatch && !helpMatch && !raceJoinMatch && !betMatch && !paymentMatch && !blackjackMatch && !rfutMatch && !raceFinishMatch) return;

      const ownerId = rankMatch ? rankMatch[3]
        : minesMatch ? minesMatch[2]
          : legacyMinesMatch ? legacyMinesMatch[2]
            : helpMatch ? helpMatch[1]
              : blackjackMatch ? blackjackMatch[3]
                : rfutMatch ? rfutMatch[3]
                  : raceFinishMatch ? raceFinishMatch[2]
                : null;
      if (ownerId && interaction.user.id !== ownerId) {
        await interaction.reply({ content: 'Esse painel interativo pertence a outra pessoa.', ephemeral: true });
        return;
      }

      try {
        if (helpMatch) {
          await interaction.deferUpdate();
          await interaction.editReply(createHelpPayload(interaction.values[0], ownerId));
          return;
        }

        if (rankMatch) {
          await interaction.deferUpdate();
          const [, direction, currentPage] = rankMatch;
          const payload = await createLeaderboardPayload({
            userId: ownerId,
            page: Number(currentPage) + (direction === 'next' ? 1 : -1),
            resolveUser: (id) => resolveCachedUser(client, id),
          });
          await interaction.editReply(payload);
          return;
        }

        if (minesMatch || legacyMinesMatch) {
          const gameId = minesMatch ? minesMatch[1] : legacyMinesMatch[1];
          const cell = minesMatch ? Number(minesMatch[3]) : Number(interaction.values[0]);
          const playerId = minesMatch ? minesMatch[2] : legacyMinesMatch[2];
          const result = await selectMinesCell(playerId, gameId, cell);
          if (result.status === 'safe') {
            await interaction.update(activeMinesPayload(result.game, result.potentialPayout, result.multiplier));
            await interaction.message.react(MINES_CASHOUT_EMOJI).catch((error) => logger.warn('Não foi possível adicionar a reação de retirada do Mines.', error));
          } else if (result.status === 'hit') {
            await interaction.update(finishedMinesPayload(result.game, { status: 'hit', cell: result.game.selectedCell, payout: 0, profit: -result.game.stake }));
          } else {
            await interaction.reply({ content: result.status === 'already-selected' ? 'Você já escolheu essa casa.' : 'Essa partida não está mais ativa.', ephemeral: true });
          }
          return;
        }

        if (betMatch) {
          const result = await acceptBet(interaction.user.id, betMatch[1], client.user.id);
          if (result.status === 'accepted') {
            await interaction.update(activeBetPayload(result.bet, client.user.id));
          } else if (result.status === 'finished') {
            clearBetTimer(betMatch[1]);
            await interaction.reply(finishedBetPayload(result));
          } else {
            const messages = {
              'not-authorized': 'Esta aposta foi enviada para outras pessoas.',
              'already-accepted': 'Você já confirmou esta aposta.',
              'insufficient-funds': `Saldo insuficiente. Você tem ${new Intl.NumberFormat('pt-BR').format(result.balance)} RCoins.`,
              expired: 'O prazo desta aposta acabou; ela será cancelada e os valores devolvidos.',
            };
            await interaction.reply({ content: messages[result.status] || 'Esta aposta não está mais ativa.', ephemeral: true });
          }
          return;
        }

        if (paymentMatch) {
          const paymentId = paymentMatch[1];
          const result = await acceptPayment(interaction.user.id, paymentId);
          if (result.status === 'accepted') {
            clearPaymentTimer(paymentId);
            await interaction.update(settledPaymentPayload(result.payment));
            await interaction.followUp(completedPaymentPayload(result.payment));
          } else if (result.status === 'pending') {
            await interaction.update(pendingPaymentPayload(result.payment));
          } else if (result.status === 'expired') {
            clearPaymentTimer(paymentId);
            await interaction.update(expiredPaymentPayload(result.payment));
          } else {
            const messages = {
              'not-authorized': 'Somente o remetente ou destinatário deste pagamento pode confirmá-lo.',
              'already-accepted': 'Você já confirmou este pagamento; falta a confirmação da outra pessoa.',
              'balance-limit': 'O saldo do destinatário atingiria o limite seguro de RCoins. O pagamento continua pendente até ser confirmado ou expirar.',
              'not-found': 'Este pagamento já foi confirmado, devolvido ou expirou.',
            };
            await interaction.reply({ content: messages[result.status] || 'Não foi possível aceitar este pagamento.', ephemeral: true });
          }
          return;
        }

        if (blackjackMatch) {
          const [, action, gameId] = blackjackMatch;
          if (action === 'help') {
            await interaction.reply({ ...blackjackHelpPayload(), ephemeral: true });
          } else {
            await interaction.deferUpdate();
            await playBlackjack({
              user: interaction.user,
              update: (payload) => interaction.editReply(payload),
              followUp: (payload) => interaction.followUp(payload),
            }, gameId, action);
          }
          return;
        }

        if (rfutMatch) {
          const [, side, gameId] = rfutMatch;
          await interaction.deferUpdate();
          await takePenaltyShot({
            user: interaction.user,
            update: (payload) => interaction.editReply(payload),
            followUp: (payload) => interaction.followUp(payload),
          }, gameId, Number(side));
          return;
        }

        if (raceJoinMatch) {
          const raceId = raceJoinMatch[1];
          const result = await joinRace(interaction.user.id, raceId);
          if (result.status === 'insufficient-funds') {
            await interaction.reply({ content: `Saldo insuficiente. Você tem ${new Intl.NumberFormat('pt-BR').format(result.balance)} RCoins.`, ephemeral: true });
          } else if (result.status === 'already-joined') {
            await interaction.reply({ content: 'Você já está participando desta corrida.', ephemeral: true });
          } else if (result.status === 'joined') {
            await interaction.update(activeRacePayload(result.race, result.taskReward, interaction.user.id));
          } else if (result.status === 'limit-reached') {
            const ended = await resolveRace(raceId, { treasuryId: client.user.id });
            clearRaceTimer(raceId);
            if (ended.status === 'finished') {
              await interaction.update(finishedRacePayload(ended));
              if (result.taskReward) await interaction.followUp({ content: `🎉 Você completou as tarefas diárias e ganhou **${new Intl.NumberFormat('pt-BR').format(result.taskReward)} RCoins**!`, ephemeral: true });
            } else await interaction.reply({ content: 'Esta corrida já foi encerrada.', ephemeral: true });
          } else {
            await interaction.reply({ content: 'Esta corrida não está mais aberta.', ephemeral: true });
          }
          return;
        }

        if (raceFinishMatch) {
          const raceId = raceFinishMatch[1];
          const ended = await finishRaceNow(raceId, interaction.user.id, client.user.id);
          if (ended.status === 'not-enough-participants') {
            await interaction.reply({ content: 'A corrida precisa de pelo menos 2 participantes para sortear.', ephemeral: true });
          } else if (ended.status === 'finished') {
            await interaction.update(finishedRacePayload(ended));
          } else {
            await interaction.reply({ content: 'Esta corrida não está mais aberta.', ephemeral: true });
          }
        }
      } catch (error) {
        logger.error('Falha ao processar uma interação.', error);
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({ content: 'Não consegui processar essa ação agora. Tente novamente.', ephemeral: true }).catch(() => {});
        }
      }
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    try {
      if (interaction.commandName === 'rank' || interaction.commandName === 'bj' || interaction.commandName === 'fut') await interaction.deferReply();
      const handled = await executeCommand(interaction.commandName, {
        user: interaction.user,
        member: interaction.member,
        page: interaction.options.getInteger('pagina') || 1,
        stake: interaction.options.getString('aposta'),
        amount: interaction.options.getString('aposta') || interaction.options.getString('valor'),
        opponent: interaction.options.getUser('jogador'),
        recipient: interaction.options.getUser('usuario'),
        target: interaction.options.getUser('usuario'),
        bombCount: interaction.options.getInteger('bombas'),
        limit: interaction.options.getInteger('limite'),
        resolveUser: (id) => resolveCachedUser(client, id),
        client,
        logger,
        config,
        editMinesMessage: (game, payload) => editMinesMessage(client, game, payload),
        reply: async (content) => {
          const responsePayload = typeof content === 'string' ? { content } : content;
          const payload = {
            ...responsePayload,
            allowedMentions: {
              parse: [],
              users: [...new Set([interaction.user.id, ...(responsePayload.allowedMentions?.users || [])])],
            },
          };
          if (interaction.deferred) return interaction.editReply(payload);
          await interaction.reply(payload);
          return interaction.fetchReply();
        },
      });
      if (!handled) await interaction.reply({ content: 'Esse comando ainda não está disponível.', ephemeral: true });
    } catch (error) {
      logger.error(`Falha ao executar /${interaction.commandName}.`, error);
      const response = { content: 'Não consegui concluir esse comando agora. Tente novamente em instantes.', ephemeral: true };
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(response).catch((replyError) => logger.error('Falha ao enviar resposta de erro.', replyError));
      } else {
        await interaction.reply(response).catch((replyError) => logger.error('Falha ao enviar resposta de erro.', replyError));
      }
    }
  });

  client.on(Events.MessageReactionAdd, async (rawReaction, user) => {
    if (user.bot) return;
    try {
      const reaction = rawReaction.partial ? await rawReaction.fetch() : rawReaction;
      if (reaction.emoji.name !== MINES_CASHOUT_EMOJI) return;
      const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
      if (message.author.id !== client.user.id) return;

      const game = await getActiveMinesGameByMessage(message.id);
      if (!game || game.userId !== user.id) return;
      const result = await cashoutMinesGame(user.id, game.id);
      if (result.status === 'cashed-out') await message.edit(finishedMinesPayload(result.game, result));
    } catch (error) {
      logger.error('Falha ao processar a reação de retirada do Mines.', error);
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot || !message.inGuild()) return;
    const content = message.content.trim();
    const reply = (payload) => {
      const responsePayload = typeof payload === 'string' ? { content: payload } : payload;
      return message.reply({
        ...responsePayload,
        allowedMentions: {
          parse: [],
          users: [...new Set([message.author.id, ...(responsePayload.allowedMentions?.users || [])])],
        },
      });
    };
    const baseContext = {
      user: message.author,
      resolveUser: (id) => resolveCachedUser(client, id),
      client,
      logger,
      config,
      editMinesMessage: (game, payload) => editMinesMessage(client, game, payload),
      reply,
    };

    const minesMatch = /^rmines(?:\s+(.*))?$/i.exec(content);
    if (minesMatch) {
      const args = (minesMatch[1] || '').trim();
      const [stake, bombCount, ...extra] = args.split(/\s+/);
      if (!stake || !bombCount || extra.length) {
        await reply('Use `Rmines <aposta> <bombas>` (exemplo: `Rmines 1k 3`).');
        return;
      }
      await executeCommand('mines', { ...baseContext, stake, bombCount: Number(bombCount) }).catch((error) => logger.error('Falha ao iniciar Mines por mensagem.', error));
      return;
    }

    const blackjackMatch = /^rbj(?:\s+(.*))?$/i.exec(content);
    if (blackjackMatch) {
      const amount = (blackjackMatch[1] || '').trim();
      if (!amount) {
        await reply('Use `Rbj <valor>` (exemplo: `Rbj 1k`).');
        return;
      }
      await executeCommand('bj', { ...baseContext, amount }).catch((error) => logger.error('Falha ao iniciar Blackjack por mensagem.', error));
      return;
    }

    const rfutMatch = /^rfut(?:\s+(.*))?$/i.exec(content);
    if (rfutMatch) {
      const amount = (rfutMatch[1] || '').trim();
      if (!amount) {
        await reply('Use `Rfut <valor>` (exemplo: `Rfut 1k`).');
        return;
      }
      await executeCommand('fut', { ...baseContext, amount }).catch((error) => logger.error('Falha ao iniciar pênalti por mensagem.', error));
      return;
    }

    if (/^rtarefas$/i.test(content)) {
      await executeCommand('tarefas', baseContext).catch((error) => logger.error('Falha ao consultar tarefas diárias.', error));
      return;
    }

    const payMatch = /^rpay(?:\s+(.*))?$/i.exec(content);
    if (payMatch) {
      const args = (payMatch[1] || '').trim();
      const recipient = message.mentions.users.first();
      const amount = args.replace(/<@!?\d{17,20}>/g, '').trim();
      if (message.mentions.users.size !== 1 || !recipient || !amount || /\s/.test(amount)) {
        await reply('Use `Rpay @usuário <valor>` (exemplo: `Rpay @amigo 1k`).');
        return;
      }
      await executeCommand('rpay', { ...baseContext, recipient, amount }).catch((error) => logger.error('Falha ao criar pagamento por mensagem.', error));
      return;
    }

    const betMatch = /^rbet(?:\s+(.*))?$/i.exec(content);
    if (betMatch) {
      const args = (betMatch[1] || '').trim();
      const opponent = message.mentions.users.first();
      const amount = args.replace(/<@!?\d{17,20}>/g, '').trim();
      if (!opponent || !amount || /\s/.test(amount)) {
        await reply('Use `Rbet @usuário <aposta>` (exemplo: `Rbet @amigo 1k`).');
        return;
      }
      await executeCommand('bet', { ...baseContext, amount, opponent }).catch((error) => logger.error('Falha ao criar aposta por mensagem.', error));
      return;
    }

    const raceMatch = /^rrace(?:\s+(\S+)\s+(\d+))?$/i.exec(content);
    if (raceMatch) {
      if (!raceMatch[1] || !raceMatch[2]) {
        await reply('Use `Rrace <valor> <limite>` (exemplo: `Rrace 1k 2`).');
        return;
      }
      await executeCommand('race', { ...baseContext, amount: raceMatch[1], limit: Number(raceMatch[2]) }).catch((error) => logger.error('Falha ao criar corrida.', error));
      return;
    }

    const atmMatch = /^ratm(?:\s+(.*))?$/i.exec(content);
    if (atmMatch) {
      const args = (atmMatch[1] || '').trim();
      const target = message.mentions.users.first() || null;
      const remainder = args.replace(/<@!?\d{17,20}>/g, '').trim();
      if (remainder || (args && !target)) {
        await reply('Use `Ratm` para seu saldo ou `Ratm @usuário` para consultar outra pessoa.');
        return;
      }
      try {
        await executeCommand('atm', { ...baseContext, target });
      } catch (error) {
        logger.error(`Falha ao executar comando de mensagem ${content}.`, error);
        await reply('Não consegui concluir esse comando agora. Tente novamente em instantes.').catch(() => {});
      }
      return;
    }

    const match = /^r(bal|daily|rank|help)(?:\s+(\d+))?$/i.exec(content);
    if (!match) return;

    try {
      await executeCommand(match[1].toLowerCase(), {
        ...baseContext,
        page: match[2] ? Number(match[2]) : 1,
      });
    } catch (error) {
      logger.error(`Falha ao executar comando de mensagem ${content}.`, error);
      await reply('Não consegui concluir esse comando agora. Tente novamente em instantes.').catch(() => {});
    }
  });
}

module.exports = { registerCommandHandlers };
