'use strict';

const HOUSE_TAX_PERCENT = 5;

function calculateHouseTax(grossAmount) {
  if (!Number.isSafeInteger(grossAmount) || grossAmount < 0) {
    throw new TypeError('O valor bruto deve ser um inteiro positivo e seguro.');
  }
  return Number((BigInt(grossAmount) * BigInt(HOUSE_TAX_PERCENT) + 50n) / 100n);
}

module.exports = { calculateHouseTax, HOUSE_TAX_PERCENT };
