'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { PassThrough, Readable } = require('node:stream');
const PImage = require('pureimage');

const LOGICAL_WIDTH = 1536;
const LOGICAL_HEIGHT = 1930;
const WIDTH = 1000;
const HEIGHT = 1257;
const DRAW_SCALE = WIDTH / LOGICAL_WIDTH;
const IMAGE_CACHE_TTL = 60_000;
const IMAGE_CACHE_LIMIT = 24;
const imageCache = new Map();
const avatarCache = new Map();
const avatarRequests = new Map();
const LOGO_PATH = path.resolve(__dirname, '../../assets/placar-rcoins-logo.png');
let logoPromise;
const FONT_BOLD = PImage.registerFont(
  require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),
  'RivoSansBold',
);
FONT_BOLD.loadSync();

function roundedRect(ctx, x, y, width, height, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
}

async function loadLogo() {
  logoPromise ||= fs.readFile(LOGO_PATH).then((buffer) => PImage.decodePNGFromStream(Readable.from(buffer)));
  return logoPromise;
}

function formatCoins(amount) {
  return new Intl.NumberFormat('pt-BR').format(amount);
}

function normalizeDisplayName(value) {
  const normalized = String(value || '').normalize('NFKC').replace(/[\u200B-\u200D\uFE0E\uFE0F]/g, '');
  const supported = Array.from(normalized).filter((character) => {
    if (/\p{M}/u.test(character)) return false;
    return FONT_BOLD.font.charToGlyph(character)?.index > 0;
  }).join('').replace(/\s+/g, ' ').trim();
  return supported || 'Usuário';
}

function fitText(ctx, value, maxWidth) {
  let text = String(value);
  while (text.length > 2 && ctx.measureText(text).width > maxWidth) text = `${text.slice(0, -2)}…`;
  return text;
}

async function loadAvatar(user) {
  if (!user) return null;
  const url = user.displayAvatarURL({ extension: 'png', size: 128 });
  if (avatarCache.has(url)) return avatarCache.get(url);
  if (avatarRequests.has(url)) return avatarRequests.get(url);
  const request = (async () => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(700) });
      if (!response.ok) return null;
      const avatar = await PImage.decodePNGFromStream(Readable.from(Buffer.from(await response.arrayBuffer())));
      avatarCache.set(url, avatar);
      if (avatarCache.size > 100) avatarCache.delete(avatarCache.keys().next().value);
      return avatar;
    } catch {
      return null;
    } finally {
      avatarRequests.delete(url);
    }
  })();
  avatarRequests.set(url, request);
  return request;
}

function drawAvatar(ctx, avatar, cx, cy, radius, fallbackText) {
  ctx.fillStyle = '#fff0c8';
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
  ctx.fill();
  if (avatar) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatar, cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();
  } else {
    ctx.fillStyle = '#777b82';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = "32pt RivoSansBold";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fallbackText, cx, cy + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
}

function drawRow(ctx, entry, user, avatar, index) {
  const y = 655 + index * 210;
  const light = index % 2 === 0;
  const background = light ? '#ffd17b' : '#414449';
  const foreground = light ? '#342516' : '#fffaf0';
  const muted = light ? '#795322' : '#d5d5d5';
  roundedRect(ctx, 90, y, 1356, 188, 30, background);
  const displayName = normalizeDisplayName(user?.globalName || user?.username || `Usuário ${entry.id.slice(-5)}`);
  drawAvatar(ctx, avatar, 222, y + 94, 67, Array.from(displayName)[0].toUpperCase());

  ctx.fillStyle = foreground;
  ctx.font = "40pt RivoSansBold";
  ctx.fillText(fitText(ctx, displayName, 890), 330, y + 76);
  ctx.fillStyle = muted;
  ctx.font = "27pt RivoSansBold";
  ctx.fillText('SALDO', 330, y + 139);
  ctx.fillStyle = foreground;
  ctx.font = "34pt RivoSansBold";
  ctx.fillText(`${formatCoins(entry.rcoins)} RCoins`, 445, y + 141);

  ctx.fillStyle = '#e99131';
  ctx.beginPath();
  ctx.arc(1360, y + 94, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff2d2';
  ctx.beginPath();
  ctx.arc(1360, y + 94, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#47331d';
  ctx.font = "42pt RivoSansBold";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(entry.position), 1360, y + 95);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

async function renderLeaderboard(entries, page, totalPages, resolveUser) {
  const cacheKey = JSON.stringify({ page, totalPages, entries: entries.map(({ id, position, rcoins }) => [id, position, rcoins]) });
  const cached = imageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.buffer;
  if (cached) imageCache.delete(cacheKey);

  const resolved = await Promise.all(entries.map(async (entry) => {
    let user = null;
    try { user = await resolveUser(entry.id); } catch { /* departed or unavailable user */ }
    return { entry, user, avatar: await loadAvatar(user) };
  }));
  const image = PImage.make(WIDTH, HEIGHT);
  const ctx = image.getContext('2d');
  ctx.scale(DRAW_SCALE, DRAW_SCALE);
  ctx.fillStyle = '#282a2e';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  roundedRect(ctx, 38, 28, 1460, 1874, 42, '#fff0c8');
  roundedRect(ctx, 54, 44, 1428, 1842, 38, '#34363a');
  const logo = await loadLogo();
  const logoWidth = 1356;
  const logoHeight = logoWidth * logo.height / logo.width;
  ctx.drawImage(logo, (LOGICAL_WIDTH - logoWidth) / 2, 72 + (545 - logoHeight) / 2, logoWidth, logoHeight);

  for (let index = 0; index < resolved.length; index++) {
    const { entry, user, avatar } = resolved[index];
    drawRow(ctx, entry, user, avatar, index);
  }

  ctx.fillStyle = '#fff1ce';
  ctx.font = "28pt RivoSansBold";
  ctx.textAlign = 'center';
  ctx.fillText(`RANKING GLOBAL  ·  PÁGINA ${page}/${totalPages}`, LOGICAL_WIDTH / 2, 1800);
  ctx.textAlign = 'left';

  const stream = new PassThrough();
  const chunks = [];
  stream.on('data', (chunk) => chunks.push(chunk));
  await PImage.encodePNGToStream(image, stream);
  const buffer = Buffer.concat(chunks);
  imageCache.set(cacheKey, { buffer, expiresAt: Date.now() + IMAGE_CACHE_TTL });
  if (imageCache.size > IMAGE_CACHE_LIMIT) imageCache.delete(imageCache.keys().next().value);
  return buffer;
}

module.exports = { renderLeaderboard };
