'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { PassThrough, Readable } = require('node:stream');
const PImage = require('pureimage');

const WIDTH = 1200;
const HEIGHT = 740;
const TABLE_PATH = path.resolve(__dirname, '../../assets/blackjack/table-character.png');
const SHEET_PATH = path.resolve(__dirname, '../../assets/blackjack/character-sheet.png');
const FRAME_PATH = path.resolve(__dirname, '../../assets/blackjack/player-frame.png');
const FONT = PImage.registerFont(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'), 'BlackjackBold');
FONT.loadSync();
let tablePromise;
let sheetPromise;
let framePromise;
const avatars = new Map();
const pendingAvatars = new Map();

function roundedRect(ctx, x, y, width, height, radius, fill, stroke, lineWidth = 2) {
  if (stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = stroke;
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + lineWidth, y + lineWidth, width - lineWidth * 2, height - lineWidth * 2, Math.max(1, radius - lineWidth));
    ctx.fillStyle = fill;
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function nameForImage(value) {
  const clean = Array.from(String(value || '').normalize('NFKC').replace(/[\u200B-\u200D\uFE0E\uFE0F]/g, ''))
    .filter((character) => !/\p{M}/u.test(character) && FONT.font.charToGlyph(character)?.index > 0)
    .join('').replace(/\s+/g, ' ').trim();
  return clean || 'Jogador';
}

function handValue(hand) {
  let total = 0;
  let aces = 0;
  for (const card of hand) {
    if (card.rank === 'A') { total += 11; aces++; }
    else if (['J', 'Q', 'K'].includes(card.rank)) total += 10;
    else total += Number(card.rank);
  }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return total;
}

async function decodeAsset(filename, promise) {
  if (promise === 'table') {
    tablePromise ||= fs.readFile(filename).then((buffer) => PImage.decodePNGFromStream(Readable.from(buffer)));
    return tablePromise;
  }
  if (promise === 'sheet') {
    sheetPromise ||= fs.readFile(filename).then((buffer) => PImage.decodePNGFromStream(Readable.from(buffer)));
    return sheetPromise;
  }
  framePromise ||= fs.readFile(filename).then((buffer) => PImage.decodePNGFromStream(Readable.from(buffer)));
  return framePromise;
}

async function loadAvatar(user) {
  if (!user?.displayAvatarURL) return null;
  const url = user.displayAvatarURL({ extension: 'png', size: 128 });
  if (avatars.has(url)) return avatars.get(url);
  if (pendingAvatars.has(url)) return pendingAvatars.get(url);
  const request = (async () => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(450) });
      if (!response.ok) return null;
      const avatar = await PImage.decodePNGFromStream(Readable.from(Buffer.from(await response.arrayBuffer())));
      avatars.set(url, avatar);
      if (avatars.size > 80) avatars.delete(avatars.keys().next().value);
      return avatar;
    } catch { return null; }
    finally { pendingAvatars.delete(url); }
  })();
  pendingAvatars.set(url, request);
  return request;
}

function drawAvatar(ctx, avatar, user, x, y, radius) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.clip();
  if (avatar) {
    const side = Math.min(avatar.width, avatar.height);
    const sourceX = (avatar.width - side) / 2;
    const sourceY = (avatar.height - side) / 2;
    ctx.drawImage(avatar, sourceX, sourceY, side, side, x - radius, y - radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = '#292a30';
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.fillStyle = '#fff';
    ctx.font = '28pt BlackjackBold';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(Array.from(nameForImage(user?.globalName || user?.username))[0], x, y);
  }
  ctx.restore();
}

function drawDealerAvatar(ctx, sheet, x, y, radius) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#17171a';
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  // Front-facing Rivo mascot cropped from the character sheet.
  ctx.drawImage(sheet, 30, 0, 330, 340, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function drawIdentityFrame(ctx, frame, { avatar, sheet, user, isDealer, name, role, score, x, y }) {
  const width = 500;
  const height = width * frame.height / frame.width;
  ctx.drawImage(frame, x, y, width, height);
  const avatarX = x + width * 0.182;
  const avatarY = y + height * 0.5;
  const radius = height * 0.39;
  if (isDealer) drawDealerAvatar(ctx, sheet, avatarX, avatarY, radius);
  else drawAvatar(ctx, avatar, user, avatarX, avatarY, radius);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f5f2ed';
  ctx.font = '20pt BlackjackBold';
  ctx.fillText(nameForImage(name).slice(0, 20), x + width * 0.34, y + height * 0.46, width * 0.43);
  ctx.fillStyle = '#bcbcc4';
  ctx.font = '14pt BlackjackBold';
  ctx.fillText(role, x + width * 0.34, y + height * 0.64);

  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '22pt BlackjackBold';
  ctx.fillText(String(score), x + width * 0.89, avatarY, width * 0.16);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawCard(ctx, card, x, y, hidden = false, width = 74, height = 106) {
  if (hidden) {
    roundedRect(ctx, x, y, width, height, 10, '#9d1621', '#f5e8d5', 3);
    roundedRect(ctx, x + 7, y + 7, width - 14, height - 14, 7, '#b51b27', '#f2d6b6', 2);
    ctx.strokeStyle = '#f2d6b6';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 18 + i * 17);
      ctx.lineTo(x + width - 12, y + 18 + i * 17);
      ctx.stroke();
    }
    return;
  }

  roundedRect(ctx, x, y, width, height, 10, '#fffaf0', '#d4c9b7', 2);
  const red = card.suit === '♥' || card.suit === '♦';
  ctx.fillStyle = red ? '#cc1f2f' : '#17191e';
  ctx.font = '25pt BlackjackBold';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(card.rank, x + 9, y + 31);
  ctx.font = '34pt BlackjackBold';
  ctx.fillText(card.suit, x + 8, y + 66);
  ctx.font = '26pt BlackjackBold';
  ctx.textAlign = 'center';
  ctx.fillText(card.rank, x + width / 2, y + height - 13);
  ctx.textAlign = 'left';
}

function drawHand(ctx, cards, x, y, { hideSecond = false, maxCards = 7 } = {}) {
  const visible = cards.slice(0, maxCards);
  const cardWidth = 74;
  const gap = visible.length > 5 ? 52 : 82;
  visible.forEach((card, index) => drawCard(ctx, card, x + index * gap, y, hideSecond && index === 1, cardWidth, 106));
  if (cards.length > maxCards) {
    ctx.fillStyle = '#fff';
    ctx.font = '21pt BlackjackBold';
    ctx.fillText(`+${cards.length - maxCards}`, x + maxCards * gap, y + 58);
  }
}

async function renderBlackjack(game, user, result = null) {
  const [table, sheet, frame, avatar] = await Promise.all([
    decodeAsset(TABLE_PATH, 'table'),
    decodeAsset(SHEET_PATH, 'sheet'),
    decodeAsset(FRAME_PATH, 'frame'),
    loadAvatar(user),
  ]);
  const image = PImage.make(WIDTH, HEIGHT);
  const ctx = image.getContext('2d');
  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.drawImage(table, 420, 10, 780, 520);

  const dealerVisible = result ? game.dealerCards : game.dealerCards.slice(0, 1);
  const dealerScore = result ? handValue(game.dealerCards) : `${handValue(dealerVisible)}+?`;
  drawIdentityFrame(ctx, frame, {
    sheet, isDealer: true, name: 'Rivo', role: 'Dealer', score: dealerScore, x: 18, y: 15,
  });
  drawHand(ctx, game.dealerCards, 140, 215, { hideSecond: !result });

  const playerName = user?.globalName || user?.username || 'Jogador';
  drawIdentityFrame(ctx, frame, {
    avatar, user, name: playerName, role: 'Sua mão', score: handValue(game.playerCards), x: 18, y: 360,
  });
  drawHand(ctx, game.playerCards, 140, 555);

  if (result) {
    ctx.fillStyle = '#fff';
    ctx.font = '20pt BlackjackBold';
    const messages = {
      win: `VITÓRIA · +${new Intl.NumberFormat('pt-BR').format(result.profit)} RCoins`,
      loss: `DERROTA · -${new Intl.NumberFormat('pt-BR').format(game.stake)} RCoins`,
      bust: `PASSOU DE 21 · -${new Intl.NumberFormat('pt-BR').format(game.stake)} RCoins`,
      push: 'EMPATE · aposta devolvida',
    };
    ctx.fillText(messages[result.outcome] || messages.loss, 42, 710);
  } else {
    ctx.fillStyle = '#d7d7dd';
    ctx.font = '18pt BlackjackBold';
    ctx.fillText('Comecei bonzinho. Não se acostuma.', 42, 710);
  }

  const stream = new PassThrough();
  const chunks = [];
  stream.on('data', (chunk) => chunks.push(chunk));
  await PImage.encodePNGToStream(image, stream);
  return Buffer.concat(chunks);
}

module.exports = { renderBlackjack };
