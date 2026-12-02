'use strict';

const SUFFIX_EXPONENT = Object.freeze({ '': 0, k: 3, m: 6, b: 9, t: 12 });

function parseAmount(input) {
  if (typeof input === 'number') return Number.isSafeInteger(input) && input > 0 ? input : null;
  if (typeof input !== 'string') return null;

  const match = /^\s*(\d+)(?:[.,](\d+))?\s*([kmbt]?)\s*$/i.exec(input);
  if (!match) return null;

  const [, whole, fraction = '', suffixRaw] = match;
  const exponent = SUFFIX_EXPONENT[suffixRaw.toLowerCase()];
  const scale = 10n ** BigInt(fraction.length);
  const numeric = BigInt(`${whole}${fraction}` || '0') * (10n ** BigInt(exponent));
  if (numeric % scale !== 0n) return null;

  const value = numeric / scale;
  if (value <= 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(value);
}

module.exports = { parseAmount };
