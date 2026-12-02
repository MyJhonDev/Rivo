'use strict';

const { adjustRcoins } = require('../database/accounts');
const { parseAmount } = require('../utils/parse-amount');

const number = (amount) => new Intl.NumberFormat('pt-BR').format(amount);

function hasRequiredRole(member, roleId) {
  const roles = member?.roles;
  if (roles?.cache && typeof roles.cache.has === 'function') return roles.cache.has(roleId);
  return Array.isArray(roles) && roles.includes(roleId);
}

async function adjustBalance(context, direction) {
  const roleId = context.config?.adminRoleId;
  if (!roleId) {
    await context.reply({
      content: 'Este comando está desativado: defina `ADMIN_ROLE_ID` no arquivo `.env` com o ID do cargo autorizado a gerenciar RCoins.',
      ephemeral: true,
    });
    return;
  }
  if (!hasRequiredRole(context.member, roleId)) {
    await context.reply({ content: 'Você não tem o cargo necessário para alterar RCoins.', ephemeral: true });
    return;
  }

  const amount = parseAmount(context.amount);
  if (!amount || !context.target) {
    await context.reply({ content: 'Informe um usuário e um valor válido em RCoins.', ephemeral: true });
    return;
  }

  const change = direction * amount;
  const result = await adjustRcoins(context.target.id, change);
  if (result.status === 'insufficient-funds') {
    await context.reply({ content: `${context.target} tem apenas **${number(result.balance)} RCoins**; não é possível remover ${number(amount)} RCoins.`, ephemeral: true });
    return;
  }

  const verb = direction > 0 ? 'adicionados ao' : 'removidos do';
  await context.reply(`✅ **${number(amount)} RCoins** foram ${verb} saldo de ${context.target}. Novo saldo: **${number(result.balance)} RCoins**.`);
}

async function addRcoins(context) {
  await adjustBalance(context, 1);
}

async function removeRcoins(context) {
  await adjustBalance(context, -1);
}

module.exports = { addRcoins, hasRequiredRole, removeRcoins };
