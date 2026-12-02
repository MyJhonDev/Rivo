'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomInt, randomUUID } = require('node:crypto');
const { calculateHouseTax } = require('../economy/house-tax');

const DATA_FILE = path.resolve(__dirname, '../../data/accounts.json');
let pendingWrites = Promise.resolve();

async function readDatabase() {
  try {
    const content = await fs.readFile(DATA_FILE, 'utf8');
    const database = JSON.parse(content);
    if (!database || database.version !== 1 || !database.accounts || typeof database.accounts !== 'object' || Array.isArray(database.accounts)) {
      throw new Error('Formato inválido no arquivo de contas.');
    }

    let migrated = false;
    if (database.activeGames === undefined) {
      database.activeGames = {};
      migrated = true;
    } else if (!database.activeGames || typeof database.activeGames !== 'object' || Array.isArray(database.activeGames)) {
      throw new Error('Formato inválido para as partidas ativas.');
    }
    if (database.activeRaces === undefined) {
      database.activeRaces = {};
      migrated = true;
    } else if (!database.activeRaces || typeof database.activeRaces !== 'object' || Array.isArray(database.activeRaces)) {
      throw new Error('Formato inválido para as corridas ativas.');
    }
    if (database.activeBets === undefined) {
      database.activeBets = {};
      migrated = true;
    } else if (!database.activeBets || typeof database.activeBets !== 'object' || Array.isArray(database.activeBets)) {
      throw new Error('Formato inválido para as apostas ativas.');
    }
    if (database.activePayments === undefined) {
      database.activePayments = {};
      migrated = true;
    } else if (!database.activePayments || typeof database.activePayments !== 'object' || Array.isArray(database.activePayments)) {
      throw new Error('Formato inválido para os pagamentos pendentes.');
    }
    if (database.dailyTaskProgress === undefined) {
      database.dailyTaskProgress = {};
      migrated = true;
    } else if (!database.dailyTaskProgress || typeof database.dailyTaskProgress !== 'object' || Array.isArray(database.dailyTaskProgress)) {
      throw new Error('Formato inválido para o progresso das tarefas diárias.');
    }
    if (database.activeBlackjackGames === undefined) {
      database.activeBlackjackGames = {};
      migrated = true;
    } else if (!database.activeBlackjackGames || typeof database.activeBlackjackGames !== 'object' || Array.isArray(database.activeBlackjackGames)) {
      throw new Error('Formato inválido para as partidas de Blackjack.');
    }
    if (database.activePenaltyGames === undefined) {
      database.activePenaltyGames = {};
      migrated = true;
    } else if (!database.activePenaltyGames || typeof database.activePenaltyGames !== 'object' || Array.isArray(database.activePenaltyGames)) {
      throw new Error('Formato inválido para as cobranças de pênalti ativas.');
    }

    for (const account of Object.values(database.accounts)) {
      if (account && account.rcoins === undefined && Number.isSafeInteger(account.raios) && account.raios >= 0) {
        account.rcoins = account.raios;
        migrated = true;
      }
      if (account && ('raios' in account || 'diamantes' in account)) {
        delete account.raios;
        delete account.diamantes;
        migrated = true;
      }
    }
    return { database, migrated };
  } catch (error) {
    if (error.code === 'ENOENT') return { database: { version: 1, accounts: {}, activeGames: {}, activeRaces: {}, activeBets: {}, activePayments: {}, dailyTaskProgress: {}, activeBlackjackGames: {}, activePenaltyGames: {} }, migrated: false };
    throw error;
  }
}

async function writeDatabase(database) {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const temporaryFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temporaryFile, `${JSON.stringify(database, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    await fs.rename(temporaryFile, DATA_FILE);
  } catch (error) {
    await fs.rm(temporaryFile, { force: true }).catch(() => {});
    throw error;
  }
}

function validateUserId(userId) {
  if (typeof userId !== 'string' || !/^\d{17,20}$/.test(userId)) {
    throw new TypeError('ID de usuário Discord inválido.');
  }
}

function validateAccount(userId, account) {
  if (!Number.isSafeInteger(account.rcoins) || account.rcoins < 0) {
    throw new Error(`Saldo RCoins inválido para a conta ${userId}.`);
  }
}

async function withDatabase(task) {
  let result;
  const operation = pendingWrites.then(async () => {
    const state = await readDatabase();
    result = await task(state.database, state.migrated);
  });
  pendingWrites = operation.catch(() => {});
  await operation;
  return result;
}

const DAILY_TASK_IDS = Object.freeze(['daily', 'atm', 'fut', 'race', 'pay']);
const DAILY_TASK_REWARD = 15_000;

function currentTaskDay(now = Date.now()) {
  const date = new Date(now);
  return {
    day: date.toISOString().slice(0, 10),
    resetAt: Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1),
  };
}

function ensureDailyTaskState(database, userId, now = Date.now()) {
  const { day, resetAt } = currentTaskDay(now);
  let progress = database.dailyTaskProgress[userId];
  let reset = false;
  if (!progress || progress.day !== day) {
    progress = { day, completed: [], rewarded: false };
    database.dailyTaskProgress[userId] = progress;
    reset = true;
  }
  if (!Array.isArray(progress.completed)
    || progress.completed.some((taskId) => !DAILY_TASK_IDS.includes(taskId))
    || new Set(progress.completed).size !== progress.completed.length
    || typeof progress.rewarded !== 'boolean'
    || (progress.rewarded && progress.completed.length !== DAILY_TASK_IDS.length)) {
    throw new Error(`Progresso de tarefas diárias inválido para a conta ${userId}.`);
  }
  return { progress, reset, resetAt };
}

function grantDailyTaskReward(database, userId, progress) {
  if (progress.completed.length !== DAILY_TASK_IDS.length || progress.rewarded) return 0;
  const account = database.accounts[userId];
  validateAccount(userId, account);
  if (!Number.isSafeInteger(account.rcoins + DAILY_TASK_REWARD)) return 0;
  account.rcoins += DAILY_TASK_REWARD;
  progress.rewarded = true;
  return DAILY_TASK_REWARD;
}

function copyDailyTaskResult(progress, resetAt, reward, balance) {
  return Object.freeze({
    completed: Object.freeze([...progress.completed]),
    total: DAILY_TASK_IDS.length,
    reward,
    rewarded: progress.rewarded,
    rewardPending: progress.completed.length === DAILY_TASK_IDS.length && !progress.rewarded,
    balance,
    resetAt,
  });
}

function applyDailyTaskMark(database, userId, taskId, now = Date.now()) {
  const account = database.accounts[userId];
  validateAccount(userId, account);
  const state = ensureDailyTaskState(database, userId, now);
  let changed = state.reset;
  if (!state.progress.completed.includes(taskId)) {
    state.progress.completed.push(taskId);
    changed = true;
  }
  return {
    changed,
    result: copyDailyTaskResult(state.progress, state.resetAt, 0, account.rcoins),
  };
}

async function getDailyTaskProgress(userId) {
  validateUserId(userId);
  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const account = database.accounts[userId];
    validateAccount(userId, account);
    const state = ensureDailyTaskState(database, userId);
    changed ||= state.reset;
    let reward = 0;
    const lastDailyAt = account.lastDailyAt;
    if (Number.isSafeInteger(lastDailyAt)
      && lastDailyAt <= 8_640_000_000_000_000
      && new Date(lastDailyAt).toISOString().slice(0, 10) === state.progress.day) {
      const dailyTask = applyDailyTaskMark(database, userId, 'daily');
      changed ||= dailyTask.changed;
      reward = dailyTask.result.reward;
    }
    if (!reward) reward = grantDailyTaskReward(database, userId, state.progress);
    changed ||= reward > 0;
    if (changed) await writeDatabase(database);
    return copyDailyTaskResult(state.progress, state.resetAt, reward, account.rcoins);
  });
}

async function markDailyTask(userId, taskId) {
  validateUserId(userId);
  if (!DAILY_TASK_IDS.includes(taskId)) throw new TypeError('Tarefa diária inválida.');
  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const marked = applyDailyTaskMark(database, userId, taskId);
    changed ||= marked.changed;
    if (changed) await writeDatabase(database);
    return marked.result;
  });
}

async function adjustRcoins(userId, amount) {
  validateUserId(userId);
  if (!Number.isSafeInteger(amount) || amount === 0) throw new TypeError('A alteração de RCoins deve ser um inteiro não nulo.');
  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const account = database.accounts[userId];
    validateAccount(userId, account);
    if (amount < 0 && account.rcoins < Math.abs(amount)) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
    }
    const balance = account.rcoins + amount;
    if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('O saldo final excederia o limite seguro de RCoins.');
    account.rcoins = balance;
    await writeDatabase(database);
    return Object.freeze({ status: 'updated', balance });
  });
}

async function getOrCreateAccount(userId) {
  validateUserId(userId);
  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const account = database.accounts[userId];
    validateAccount(userId, account);
    if (changed) await writeDatabase(database);
    return Object.freeze({ rcoins: account.rcoins });
  });
}

async function getLeaderboard(userId) {
  validateUserId(userId);
  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }

    const accounts = Object.entries(database.accounts).map(([id, account]) => {
      validateAccount(id, account);
      return { id, rcoins: account.rcoins };
    });
    accounts.sort((a, b) => b.rcoins - a.rcoins || a.id.localeCompare(b.id));
    if (changed) await writeDatabase(database);

    const userPosition = accounts.findIndex((account) => account.id === userId) + 1;
    return Object.freeze({
      total: accounts.length,
      userPosition,
      entries: accounts.map((account, index) => Object.freeze({ ...account, position: index + 1 })),
    });
  });
}

async function claimDaily(userId) {
  validateUserId(userId);
  const cooldownMs = 24 * 60 * 60 * 1000;

  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }

    const account = database.accounts[userId];
    validateAccount(userId, account);
    const now = Date.now();
    if (account.lastDailyAt !== undefined && (!Number.isSafeInteger(account.lastDailyAt) || account.lastDailyAt < 0)) {
      throw new Error(`Data do daily inválida para a conta ${userId}.`);
    }

    if (account.lastDailyAt !== undefined && now - account.lastDailyAt < cooldownMs) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ claimed: false, nextClaimAt: account.lastDailyAt + cooldownMs });
    }

    const reward = randomInt(100, 1001);
    if (!Number.isSafeInteger(account.rcoins + reward)) {
      throw new Error(`Saldo RCoins excede o limite seguro para a conta ${userId}.`);
    }

    account.rcoins += reward;
    account.lastDailyAt = now;
    await writeDatabase(database);
    return Object.freeze({ claimed: true, reward, rcoins: account.rcoins, nextClaimAt: now + cooldownMs });
  });
}

function getMineMultiplier(bombCount, safeCount) {
  let probability = 1;
  for (let pick = 0; pick < safeCount; pick++) {
    probability *= (25 - bombCount - pick) / (25 - pick);
  }
  return 0.9 / probability;
}

function createBombLayout(bombCount) {
  const cells = Array.from({ length: 25 }, (_, index) => index);
  for (let index = cells.length - 1; index > 0; index--) {
    const swapIndex = randomInt(index + 1);
    [cells[index], cells[swapIndex]] = [cells[swapIndex], cells[index]];
  }
  return cells.slice(0, bombCount).sort((a, b) => a - b);
}

async function startMinesGame(userId, stake, bombCount) {
  validateUserId(userId);
  if (!Number.isSafeInteger(stake) || stake < 1) throw new TypeError('A aposta deve ser um número inteiro positivo.');
  if (!Number.isSafeInteger(bombCount) || bombCount < 2 || bombCount > 6) throw new TypeError('A quantidade de bombas deve ficar entre 2 e 6.');

  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }

    const account = database.accounts[userId];
    validateAccount(userId, account);
    if (Object.values(database.activeGames).some((game) => game.userId === userId)
      || Object.values(database.activeBlackjackGames).some((game) => game.userId === userId)
      || Object.values(database.activePenaltyGames).some((game) => game.userId === userId)) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'already-playing' });
    }
    if (account.rcoins < stake) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
    }

    const game = {
      id: randomUUID(),
      userId,
      stake,
      bombCount,
      bombCells: createBombLayout(bombCount),
      selectedCells: [],
      channelId: null,
      messageId: null,
      createdAt: Date.now(),
    };
    account.rcoins -= stake;
    database.activeGames[game.id] = game;
    await writeDatabase(database);
    return Object.freeze({ status: 'started', game: Object.freeze({ ...game }) });
  });
}

async function setMinesMessage(userId, gameId, channelId, messageId) {
  validateUserId(userId);
  return withDatabase(async (database) => {
    const game = database.activeGames[gameId];
    if (!game || game.userId !== userId) return false;
    game.channelId = channelId;
    game.messageId = messageId;
    await writeDatabase(database);
    return true;
  });
}

async function getActiveMinesGame(userId) {
  validateUserId(userId);
  return withDatabase(async (database) => {
    const game = Object.values(database.activeGames).find((entry) => entry.userId === userId);
    return game ? Object.freeze({ ...game, bombCells: [...game.bombCells], selectedCells: [...game.selectedCells] }) : null;
  });
}

async function getActiveMinesGameByMessage(messageId) {
  if (typeof messageId !== 'string' || !/^\d{17,20}$/.test(messageId)) return null;
  return withDatabase(async (database) => {
    const game = Object.values(database.activeGames).find((entry) => entry.messageId === messageId);
    return game ? Object.freeze({ ...game, bombCells: [...game.bombCells], selectedCells: [...game.selectedCells] }) : null;
  });
}

async function cancelMinesGame(userId, gameId) {
  validateUserId(userId);
  return withDatabase(async (database) => {
    const game = database.activeGames[gameId];
    if (!game || game.userId !== userId) return Object.freeze({ status: 'not-found' });
    const account = database.accounts[userId];
    validateAccount(userId, account);
    account.rcoins += game.stake;
    delete database.activeGames[gameId];
    await writeDatabase(database);
    return Object.freeze({ status: 'cancelled', game: Object.freeze({ ...game, bombCells: [...game.bombCells], selectedCells: [...game.selectedCells] }), rcoins: account.rcoins });
  });
}

async function selectMinesCell(userId, gameId, cell) {
  validateUserId(userId);
  if (!Number.isSafeInteger(cell) || cell < 0 || cell >= 25) return Object.freeze({ status: 'invalid-cell' });

  return withDatabase(async (database) => {
    const game = database.activeGames[gameId];
    if (!game || game.userId !== userId) return Object.freeze({ status: 'not-found' });
    if (game.selectedCells.includes(cell)) return Object.freeze({ status: 'already-selected' });

    if (game.bombCells.includes(cell)) {
      delete database.activeGames[gameId];
      await writeDatabase(database);
      return Object.freeze({ status: 'hit', game: Object.freeze({ ...game, selectedCell: cell }) });
    }

    game.selectedCells.push(cell);
    await writeDatabase(database);
    const multiplier = getMineMultiplier(game.bombCount, game.selectedCells.length);
    const potentialPayout = Math.floor(game.stake * multiplier);
    return Object.freeze({
      status: 'safe',
      game: Object.freeze({ ...game, bombCells: [...game.bombCells], selectedCells: [...game.selectedCells] }),
      potentialPayout,
      multiplier,
    });
  });
}

async function cashoutMinesGame(userId, gameId) {
  validateUserId(userId);
  return withDatabase(async (database) => {
    const game = database.activeGames[gameId];
    if (!game || game.userId !== userId) return Object.freeze({ status: 'not-found' });
    const account = database.accounts[userId];
    validateAccount(userId, account);

    const multiplier = game.selectedCells.length === 0 ? 1 : getMineMultiplier(game.bombCount, game.selectedCells.length);
    const payout = Math.floor(game.stake * multiplier);
    if (!Number.isSafeInteger(account.rcoins + payout)) throw new Error('O saldo final excederia o limite seguro.');

    account.rcoins += payout;
    delete database.activeGames[gameId];
    await writeDatabase(database);
    return Object.freeze({
      status: 'cashed-out',
      payout,
      profit: payout - game.stake,
      rcoins: account.rcoins,
      game: Object.freeze({ ...game, bombCells: [...game.bombCells], selectedCells: [...game.selectedCells] }),
    });
  });
}

function blackjackDeck() {
  const suits = ['♠', '♥', '♦', '♣'];
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const deck = suits.flatMap((suit) => ranks.map((rank) => ({ rank, suit })));
  for (let index = deck.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [deck[index], deck[other]] = [deck[other], deck[index]];
  }
  return deck;
}

function blackjackHandValue(hand) {
  let total = 0;
  let aces = 0;
  for (const card of hand) {
    if (card.rank === 'A') {
      total += 11;
      aces++;
    } else if (['J', 'Q', 'K'].includes(card.rank)) total += 10;
    else total += Number(card.rank);
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

function copyBlackjackGame(game) {
  return Object.freeze({
    ...game,
    deck: game.deck.map((card) => ({ ...card })),
    playerCards: game.playerCards.map((card) => ({ ...card })),
    dealerCards: game.dealerCards.map((card) => ({ ...card })),
  });
}

function drawBlackjackCard(game) {
  const card = game.deck.pop();
  if (!card) throw new Error('O baralho de Blackjack acabou.');
  return card;
}

function finishBlackjack(database, game, outcome) {
  const account = database.accounts[game.userId];
  validateAccount(game.userId, account);
  const payout = outcome === 'win' ? Math.floor(game.stake * 2) : outcome === 'push' ? game.stake : 0;
  if (!Number.isSafeInteger(account.rcoins + payout)) throw new Error('O prêmio excederia o limite seguro de RCoins.');
  account.rcoins += payout;
  delete database.activeBlackjackGames[game.id];
  const finishedGame = copyBlackjackGame({ ...game, finishedAt: Date.now(), outcome });
  return Object.freeze({
    status: 'finished', outcome, payout, profit: payout - game.stake,
    rcoins: account.rcoins, game: finishedGame,
    playerTotal: blackjackHandValue(game.playerCards),
    dealerTotal: blackjackHandValue(game.dealerCards),
  });
}

function playDealerHand(game) {
  while (blackjackHandValue(game.dealerCards) < 17) game.dealerCards.push(drawBlackjackCard(game));
}

function settleBlackjackHand(database, game) {
  playDealerHand(game);
  const playerTotal = blackjackHandValue(game.playerCards);
  const dealerTotal = blackjackHandValue(game.dealerCards);
  const outcome = dealerTotal > 21 || playerTotal > dealerTotal ? 'win'
    : playerTotal === dealerTotal ? 'push' : 'loss';
  return finishBlackjack(database, game, outcome);
}

async function startBlackjackGame(userId, stake) {
  validateUserId(userId);
  if (!Number.isSafeInteger(stake) || stake < 1 || !Number.isSafeInteger(stake * 2)) {
    throw new TypeError('A aposta de Blackjack deve ser um valor inteiro positivo e seguro.');
  }
  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const account = database.accounts[userId];
    validateAccount(userId, account);
    const alreadyPlaying = Object.values(database.activeGames).some((game) => game.userId === userId)
      || Object.values(database.activeBlackjackGames).some((game) => game.userId === userId)
      || Object.values(database.activePenaltyGames).some((game) => game.userId === userId);
    if (alreadyPlaying) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'already-playing' });
    }
    if (account.rcoins < stake) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
    }

    const game = {
      id: randomUUID(), userId, stake, deck: blackjackDeck(),
      playerCards: [], dealerCards: [], createdAt: Date.now(),
    };
    game.playerCards.push(drawBlackjackCard(game));
    game.dealerCards.push(drawBlackjackCard(game));
    game.playerCards.push(drawBlackjackCard(game));
    game.dealerCards.push(drawBlackjackCard(game));
    account.rcoins -= stake;
    database.activeBlackjackGames[game.id] = game;

    const playerNatural = game.playerCards.length === 2 && blackjackHandValue(game.playerCards) === 21;
    const dealerNatural = game.dealerCards.length === 2 && blackjackHandValue(game.dealerCards) === 21;
    if (playerNatural || dealerNatural) {
      const outcome = playerNatural && dealerNatural ? 'push' : playerNatural ? 'win' : 'loss';
      const result = finishBlackjack(database, game, outcome);
      await writeDatabase(database);
      return result;
    }

    await writeDatabase(database);
    return Object.freeze({ status: 'started', game: copyBlackjackGame(game) });
  });
}

async function cancelBlackjackGame(userId, gameId) {
  validateUserId(userId);
  return withDatabase(async (database) => {
    const game = database.activeBlackjackGames[gameId];
    if (!game || game.userId !== userId) return Object.freeze({ status: 'not-found' });
    const account = database.accounts[userId];
    validateAccount(userId, account);
    if (!Number.isSafeInteger(account.rcoins + game.stake)) throw new Error('O reembolso excederia o limite seguro de RCoins.');
    account.rcoins += game.stake;
    delete database.activeBlackjackGames[gameId];
    await writeDatabase(database);
    return Object.freeze({ status: 'cancelled', balance: account.rcoins });
  });
}

async function blackjackAction(userId, gameId, action) {
  validateUserId(userId);
  if (!['hit', 'double', 'stand'].includes(action)) return Object.freeze({ status: 'invalid-action' });
  return withDatabase(async (database) => {
    const game = database.activeBlackjackGames[gameId];
    if (!game || game.userId !== userId) return Object.freeze({ status: 'not-found' });
    const account = database.accounts[userId];
    validateAccount(userId, account);

    if (action === 'hit') {
      game.playerCards.push(drawBlackjackCard(game));
      const total = blackjackHandValue(game.playerCards);
      if (total > 21) {
        const result = finishBlackjack(database, game, 'bust');
        await writeDatabase(database);
        return Object.freeze({ ...result, outcome: 'bust' });
      }
      if (total === 21) {
        const result = settleBlackjackHand(database, game);
        await writeDatabase(database);
        return result;
      }
      await writeDatabase(database);
      return Object.freeze({ status: 'active', game: copyBlackjackGame(game) });
    }

    if (action === 'double') {
      if (account.rcoins < game.stake) return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
      if (!Number.isSafeInteger(game.stake * 2) || !Number.isSafeInteger(game.stake * 4)) {
        return Object.freeze({ status: 'amount-too-large' });
      }
      account.rcoins -= game.stake;
      game.stake *= 2;
      game.doubled = true;
      game.playerCards.push(drawBlackjackCard(game));
      if (blackjackHandValue(game.playerCards) > 21) {
        const result = finishBlackjack(database, game, 'bust');
        await writeDatabase(database);
        return Object.freeze({ ...result, outcome: 'bust' });
      }
      const result = settleBlackjackHand(database, game);
      await writeDatabase(database);
      return result;
    }

    const result = settleBlackjackHand(database, game);
    await writeDatabase(database);
    return result;
  });
}

const PENALTY_SIDE_COUNT = 3;
const PENALTY_WIN_MULTIPLIER = 1.5;

async function startPenaltyGame(userId, stake) {
  validateUserId(userId);
  if (!Number.isSafeInteger(stake) || stake < 1 || !Number.isSafeInteger(Math.floor(stake * PENALTY_WIN_MULTIPLIER))) {
    throw new TypeError('A aposta do pênalti deve ser um valor inteiro positivo e seguro.');
  }

  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const account = database.accounts[userId];
    validateAccount(userId, account);
    const alreadyPlaying = Object.values(database.activeGames).some((game) => game.userId === userId)
      || Object.values(database.activeBlackjackGames).some((game) => game.userId === userId)
      || Object.values(database.activePenaltyGames).some((game) => game.userId === userId);
    if (alreadyPlaying) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'already-playing' });
    }
    if (account.rcoins < stake) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
    }
    const maximumPayout = Math.floor(stake * PENALTY_WIN_MULTIPLIER);
    if (!Number.isSafeInteger(account.rcoins - stake + maximumPayout)) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'amount-too-large' });
    }

    const game = { id: randomUUID(), userId, stake, createdAt: Date.now() };
    account.rcoins -= stake;
    database.activePenaltyGames[game.id] = game;
    await writeDatabase(database);
    return Object.freeze({ status: 'started', game: Object.freeze({ ...game }) });
  });
}

async function cancelPenaltyGame(userId, gameId) {
  validateUserId(userId);
  return withDatabase(async (database) => {
    const game = database.activePenaltyGames[gameId];
    if (!game || game.userId !== userId) return Object.freeze({ status: 'not-found' });
    const account = database.accounts[userId];
    validateAccount(userId, account);
    if (!Number.isSafeInteger(account.rcoins + game.stake)) throw new Error('O reembolso excederia o limite seguro de RCoins.');
    account.rcoins += game.stake;
    delete database.activePenaltyGames[gameId];
    await writeDatabase(database);
    return Object.freeze({ status: 'cancelled', balance: account.rcoins });
  });
}

async function resolvePenaltyGame(userId, gameId, shotSide) {
  validateUserId(userId);
  if (!Number.isSafeInteger(shotSide) || shotSide < 0 || shotSide >= PENALTY_SIDE_COUNT) {
    return Object.freeze({ status: 'invalid-side' });
  }
  return withDatabase(async (database) => {
    const game = database.activePenaltyGames[gameId];
    if (!game || game.userId !== userId) return Object.freeze({ status: 'not-found' });
    const account = database.accounts[userId];
    validateAccount(userId, account);
    const goalkeeperSide = randomInt(PENALTY_SIDE_COUNT);
    const scored = goalkeeperSide !== shotSide;
    const payout = scored ? Math.floor(game.stake * PENALTY_WIN_MULTIPLIER) : 0;
    if (!Number.isSafeInteger(account.rcoins + payout)) throw new Error('O prêmio excederia o limite seguro de RCoins.');
    account.rcoins += payout;
    const dailyTask = applyDailyTaskMark(database, userId, 'fut');
    delete database.activePenaltyGames[gameId];
    await writeDatabase(database);
    return Object.freeze({
      status: 'finished', userId, outcome: scored ? 'goal' : 'saved',
      shotSide, goalkeeperSide, stake: game.stake, payout,
      profit: payout - game.stake, balance: account.rcoins,
      taskReward: dailyTask.result.reward,
    });
  });
}

async function startRace(userId, entryFee, requestedLimit) {
  validateUserId(userId);
  if (!Number.isSafeInteger(entryFee) || entryFee < 1) throw new TypeError('O preço de entrada deve ser um valor inteiro positivo.');
  if (!Number.isSafeInteger(requestedLimit) || (requestedLimit !== 0 && (requestedLimit < 2 || requestedLimit > 20))) {
    throw new TypeError('O limite deve ser 0 (padrão 2) ou de 2 a 20 participantes.');
  }
  const limit = requestedLimit === 0 ? 2 : requestedLimit;
  if (!Number.isSafeInteger(entryFee * limit)) throw new TypeError('O prêmio máximo excede o limite seguro de RCoins.');

  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const account = database.accounts[userId];
    validateAccount(userId, account);
    if (account.rcoins < entryFee) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
    }

    const now = Date.now();
    const race = {
      id: randomUUID(),
      creatorId: userId,
      entryFee,
      limit,
      participants: [{ userId, joinedAt: now }],
      createdAt: now,
      endsAt: now + 60_000,
      channelId: null,
      messageId: null,
    };
    account.rcoins -= entryFee;
    const dailyTask = applyDailyTaskMark(database, userId, 'race');
    database.activeRaces[race.id] = race;
    await writeDatabase(database);
    return Object.freeze({
      status: 'started', race: Object.freeze({ ...race, participants: [...race.participants] }),
      taskReward: dailyTask.result.reward,
    });
  });
}

async function setRaceMessage(raceId, channelId, messageId) {
  return withDatabase(async (database) => {
    const race = database.activeRaces[raceId];
    if (!race) return false;
    race.channelId = channelId;
    race.messageId = messageId;
    await writeDatabase(database);
    return true;
  });
}

async function getActiveRaces() {
  return withDatabase(async (database) => Object.values(database.activeRaces).map((race) => Object.freeze({
    ...race,
    participants: race.participants.map((participant) => ({ ...participant })),
  })));
}

async function joinRace(userId, raceId) {
  validateUserId(userId);
  return withDatabase(async (database, migrated) => {
    const race = database.activeRaces[raceId];
    if (!race) return Object.freeze({ status: 'not-found' });
    if (Date.now() >= race.endsAt) return Object.freeze({ status: 'expired' });
    if (race.participants.some((participant) => participant.userId === userId)) return Object.freeze({ status: 'already-joined' });
    if (race.participants.length >= race.limit) return Object.freeze({ status: 'full' });

    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const account = database.accounts[userId];
    validateAccount(userId, account);
    if (account.rcoins < race.entryFee) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
    }

    account.rcoins -= race.entryFee;
    race.participants.push({ userId, joinedAt: Date.now() });
    const dailyTask = applyDailyTaskMark(database, userId, 'race');
    await writeDatabase(database);
    return Object.freeze({
      status: race.participants.length >= race.limit ? 'limit-reached' : 'joined',
      race: Object.freeze({ ...race, participants: race.participants.map((participant) => ({ ...participant })) }),
      taskReward: dailyTask.result.reward,
    });
  });
}

async function resolveRace(raceId, { forced = false, requesterId, treasuryId } = {}) {
  if (treasuryId !== undefined) validateUserId(treasuryId);
  return withDatabase(async (database) => {
    const race = database.activeRaces[raceId];
    if (!race) return Object.freeze({ status: 'not-found' });
    if (forced && requesterId !== race.creatorId) return Object.freeze({ status: 'not-authorized' });
    if (forced && race.participants.length < 2) return Object.freeze({ status: 'not-enough-participants' });

    const copy = { ...race, participants: race.participants.map((participant) => ({ ...participant })) };
    delete database.activeRaces[raceId];

    if (race.participants.length < 2) {
      for (const participant of race.participants) {
        const account = database.accounts[participant.userId];
        validateAccount(participant.userId, account);
        account.rcoins += race.entryFee;
      }
      await writeDatabase(database);
      return Object.freeze({ status: 'cancelled', race: Object.freeze(copy) });
    }

    if (!treasuryId) throw new Error('ID da tesouraria não foi informado ao encerrar a corrida.');
    const winner = race.participants[randomInt(race.participants.length)].userId;
    const grossPrize = race.entryFee * race.participants.length;
    const tax = calculateHouseTax(grossPrize);
    const prize = grossPrize - tax;
    let treasury = database.accounts[treasuryId];
    if (!treasury) {
      treasury = { rcoins: 0, createdAt: new Date().toISOString() };
      database.accounts[treasuryId] = treasury;
    }
    const winnerAccount = database.accounts[winner];
    validateAccount(winner, winnerAccount);
    validateAccount(treasuryId, treasury);
    if (winner === treasuryId) {
      if (!Number.isSafeInteger(winnerAccount.rcoins + grossPrize)) throw new Error('O prêmio excederia o limite seguro de RCoins.');
      winnerAccount.rcoins += grossPrize;
    } else {
      if (!Number.isSafeInteger(winnerAccount.rcoins + prize) || !Number.isSafeInteger(treasury.rcoins + tax)) {
        throw new Error('O prêmio ou a taxa excederia o limite seguro de RCoins.');
      }
      winnerAccount.rcoins += prize;
      treasury.rcoins += tax;
    }
    await writeDatabase(database);
    return Object.freeze({ status: 'finished', race: Object.freeze(copy), winner, prize, grossPrize, tax });
  });
}

async function cancelRace(raceId) {
  return withDatabase(async (database) => {
    const race = database.activeRaces[raceId];
    if (!race) return Object.freeze({ status: 'not-found' });
    for (const participant of race.participants) {
      const account = database.accounts[participant.userId];
      validateAccount(participant.userId, account);
      account.rcoins += race.entryFee;
    }
    delete database.activeRaces[raceId];
    await writeDatabase(database);
    return Object.freeze({ status: 'cancelled', race: Object.freeze({ ...race, participants: [...race.participants] }) });
  });
}

const PAYMENT_TTL_MS = 10 * 60 * 1000;

async function startPayment(senderId, recipientId, amount, botUserId) {
  validateUserId(senderId);
  validateUserId(recipientId);
  if (botUserId !== undefined) validateUserId(botUserId);
  if (senderId === recipientId) return Object.freeze({ status: 'cannot-pay-self' });
  if (!Number.isSafeInteger(amount) || amount < 1) throw new TypeError('O pagamento deve ser um valor inteiro positivo de RCoins.');
  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    for (const userId of [senderId, recipientId]) {
      if (!database.accounts[userId]) {
        database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
        changed = true;
      }
    }
    const sender = database.accounts[senderId];
    const recipient = database.accounts[recipientId];
    validateAccount(senderId, sender);
    validateAccount(recipientId, recipient);
    if (sender.rcoins < amount) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: sender.rcoins });
    }
    if (!Number.isSafeInteger(recipient.rcoins + amount)) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'recipient-balance-limit' });
    }

    const now = Date.now();
    const payment = {
      id: randomUUID(), senderId, recipientId, amount,
      accepted: recipientId === botUserId ? [recipientId] : [],
      createdAt: now, endsAt: now + PAYMENT_TTL_MS,
      channelId: null, messageId: null,
    };
    sender.rcoins -= amount;
    database.activePayments[payment.id] = payment;
    await writeDatabase(database);
    return Object.freeze({ status: 'started', payment: Object.freeze({ ...payment }) });
  });
}

async function setPaymentMessage(paymentId, channelId, messageId) {
  return withDatabase(async (database) => {
    const payment = database.activePayments[paymentId];
    if (!payment) return false;
    payment.channelId = channelId;
    payment.messageId = messageId;
    await writeDatabase(database);
    return true;
  });
}

async function getActivePayments() {
  return withDatabase(async (database) => Object.values(database.activePayments).map((payment) => Object.freeze({
    ...payment, accepted: Array.isArray(payment.accepted) ? [...payment.accepted] : [],
  })));
}

async function cancelPayment(paymentId) {
  return withDatabase(async (database) => {
    const payment = database.activePayments[paymentId];
    if (!payment) return Object.freeze({ status: 'not-found' });
    const sender = database.accounts[payment.senderId];
    validateAccount(payment.senderId, sender);
    if (!Number.isSafeInteger(sender.rcoins + payment.amount)) throw new Error('O reembolso excederia o limite seguro de RCoins.');
    sender.rcoins += payment.amount;
    delete database.activePayments[paymentId];
    await writeDatabase(database);
    return Object.freeze({ status: 'cancelled', payment: Object.freeze({ ...payment }), balance: sender.rcoins });
  });
}

async function acceptPayment(userId, paymentId) {
  validateUserId(userId);
  return withDatabase(async (database) => {
    const payment = database.activePayments[paymentId];
    if (!payment) return Object.freeze({ status: 'not-found' });
    if (userId !== payment.senderId && userId !== payment.recipientId) return Object.freeze({ status: 'not-authorized' });
    if (Date.now() >= payment.endsAt) {
      const sender = database.accounts[payment.senderId];
      validateAccount(payment.senderId, sender);
      if (!Number.isSafeInteger(sender.rcoins + payment.amount)) throw new Error('O reembolso excederia o limite seguro de RCoins.');
      sender.rcoins += payment.amount;
      delete database.activePayments[paymentId];
      await writeDatabase(database);
      return Object.freeze({ status: 'expired', payment: Object.freeze({ ...payment }) });
    }

    if (!Array.isArray(payment.accepted)) payment.accepted = [];
    if (payment.accepted.some((id) => id !== payment.senderId && id !== payment.recipientId)
      || new Set(payment.accepted).size !== payment.accepted.length) {
      throw new Error(`Confirmações inválidas para o pagamento ${paymentId}.`);
    }
    if (payment.accepted.includes(userId)) return Object.freeze({ status: 'already-accepted' });
    const wouldFinish = new Set([...payment.accepted, userId]).size === 2;
    const recipient = database.accounts[payment.recipientId];
    validateAccount(payment.recipientId, recipient);
    if (wouldFinish && !Number.isSafeInteger(recipient.rcoins + payment.amount)) {
      return Object.freeze({ status: 'balance-limit' });
    }

    payment.accepted.push(userId);
    if (!wouldFinish) {
      await writeDatabase(database);
      return Object.freeze({
        status: 'pending', payment: Object.freeze({ ...payment, accepted: [...payment.accepted] }),
      });
    }

    recipient.rcoins += payment.amount;
    const dailyTask = applyDailyTaskMark(database, payment.senderId, 'pay');
    delete database.activePayments[paymentId];
    await writeDatabase(database);
    return Object.freeze({
      status: 'accepted', payment: Object.freeze({ ...payment, accepted: [...payment.accepted] }),
      balance: recipient.rcoins, taskReward: dailyTask.result.reward,
    });
  });
}

async function startBet(creatorId, opponentId, stake) {
  validateUserId(creatorId);
  validateUserId(opponentId);
  if (creatorId === opponentId) throw new TypeError('Você não pode apostar contra si mesmo.');
  if (!Number.isSafeInteger(stake) || stake < 1 || !Number.isSafeInteger(stake * 2)) throw new TypeError('A aposta deve ser um valor inteiro positivo e seguro.');
  return withDatabase(async (database, migrated) => {
    let changed = migrated;
    for (const id of [creatorId, opponentId]) {
      if (!database.accounts[id]) {
        database.accounts[id] = { rcoins: 0, createdAt: new Date().toISOString() };
        changed = true;
      }
    }
    const account = database.accounts[creatorId];
    validateAccount(creatorId, account);
    validateAccount(opponentId, database.accounts[opponentId]);
    if (account.rcoins < stake) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
    }
    const now = Date.now();
    const bet = {
      id: randomUUID(), creatorId, opponentId, stake,
      accepted: [], escrowed: [creatorId],
      createdAt: now, endsAt: now + 60_000, channelId: null, messageId: null,
    };
    account.rcoins -= stake;
    database.activeBets[bet.id] = bet;
    await writeDatabase(database);
    return Object.freeze({ status: 'started', bet: Object.freeze({ ...bet, accepted: [], escrowed: [creatorId] }) });
  });
}

async function setBetMessage(betId, channelId, messageId) {
  return withDatabase(async (database) => {
    const bet = database.activeBets[betId];
    if (!bet) return false;
    bet.channelId = channelId;
    bet.messageId = messageId;
    await writeDatabase(database);
    return true;
  });
}

async function getActiveBets() {
  return withDatabase(async (database) => Object.values(database.activeBets).map((bet) => Object.freeze({
    ...bet, accepted: [...bet.accepted], escrowed: [...bet.escrowed],
  })));
}

async function acceptBet(userId, betId, treasuryId) {
  validateUserId(userId);
  validateUserId(treasuryId);
  return withDatabase(async (database, migrated) => {
    const bet = database.activeBets[betId];
    if (!bet) return Object.freeze({ status: 'not-found' });
    if (Date.now() >= bet.endsAt) return Object.freeze({ status: 'expired' });
    if (userId !== bet.creatorId && userId !== bet.opponentId) return Object.freeze({ status: 'not-authorized' });
    if (bet.accepted.includes(userId)) return Object.freeze({ status: 'already-accepted' });
    let changed = migrated;
    if (!database.accounts[userId]) {
      database.accounts[userId] = { rcoins: 0, createdAt: new Date().toISOString() };
      changed = true;
    }
    const account = database.accounts[userId];
    validateAccount(userId, account);
    if (userId !== bet.creatorId && account.rcoins < bet.stake) {
      if (changed) await writeDatabase(database);
      return Object.freeze({ status: 'insufficient-funds', balance: account.rcoins });
    }
    if (userId !== bet.creatorId) {
      account.rcoins -= bet.stake;
      bet.escrowed.push(userId);
    }
    bet.accepted.push(userId);
    if (bet.accepted.length < 2) {
      await writeDatabase(database);
      return Object.freeze({ status: 'accepted', bet: Object.freeze({ ...bet, accepted: [...bet.accepted], escrowed: [...bet.escrowed] }) });
    }
    const winner = randomInt(2) === 0 ? bet.creatorId : bet.opponentId;
    const grossPrize = bet.stake * 2;
    const tax = calculateHouseTax(grossPrize);
    const prize = grossPrize - tax;
    let treasury = database.accounts[treasuryId];
    if (!treasury) {
      treasury = { rcoins: 0, createdAt: new Date().toISOString() };
      database.accounts[treasuryId] = treasury;
    }
    const winnerAccount = database.accounts[winner];
    validateAccount(treasuryId, treasury);
    validateAccount(winner, winnerAccount);
    if (winner === treasuryId) {
      if (!Number.isSafeInteger(winnerAccount.rcoins + prize + tax)) throw new Error('O prêmio excederia o limite seguro de RCoins.');
      winnerAccount.rcoins += prize + tax;
    } else {
      if (!Number.isSafeInteger(winnerAccount.rcoins + prize) || !Number.isSafeInteger(treasury.rcoins + tax)) {
        throw new Error('O prêmio ou a taxa excederia o limite seguro de RCoins.');
      }
      winnerAccount.rcoins += prize;
      treasury.rcoins += tax;
    }
    delete database.activeBets[betId];
    await writeDatabase(database);
    return Object.freeze({
      status: 'finished', bet: Object.freeze({ ...bet, accepted: [...bet.accepted], escrowed: [...bet.escrowed] }),
      winner, prize, grossPrize, tax,
    });
  });
}

async function cancelBet(betId) {
  return withDatabase(async (database) => {
    const bet = database.activeBets[betId];
    if (!bet) return Object.freeze({ status: 'not-found' });
    const copy = { ...bet, accepted: [...bet.accepted], escrowed: [...bet.escrowed] };
    for (const userId of bet.escrowed) {
      const account = database.accounts[userId];
      validateAccount(userId, account);
      if (!Number.isSafeInteger(account.rcoins + bet.stake)) throw new Error('O reembolso excederia o limite seguro de RCoins.');
      account.rcoins += bet.stake;
    }
    delete database.activeBets[betId];
    await writeDatabase(database);
    return Object.freeze({ status: 'cancelled', bet: Object.freeze(copy) });
  });
}

module.exports = {
  acceptBet, acceptPayment, adjustRcoins, blackjackAction, cancelBet, cancelBlackjackGame, cancelPayment, cancelPenaltyGame, getActiveBets, getActivePayments, getDailyTaskProgress, markDailyTask, setBetMessage, setPaymentMessage, startBet, startBlackjackGame, startPenaltyGame, startPayment, resolvePenaltyGame,
  cancelMinesGame, cancelRace, cashoutMinesGame, claimDaily, getActiveMinesGame,
  getActiveMinesGameByMessage, getActiveRaces, getOrCreateAccount, getLeaderboard, joinRace, resolveRace,
  selectMinesCell, setMinesMessage, setRaceMessage, startMinesGame, startRace,
};
