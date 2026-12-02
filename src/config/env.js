'use strict';

const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`A variável de ambiente ${name} não foi definida. Configure-a no arquivo .env local.`);
  }
  return value;
}

function optionalSnowflake(name) {
  const value = process.env[name]?.trim();
  if (!value) return null;
  if (!/^\d{17,20}$/.test(value)) {
    throw new Error(`${name} deve ser o ID numérico de um cargo do Discord (17 a 20 dígitos).`);
  }
  return value;
}

function loadConfig() {
  const token = required('DISCORD_TOKEN');
  const logLevel = (process.env.LOG_LEVEL || 'info').toLowerCase();
  const adminRoleId = optionalSnowflake('ADMIN_ROLE_ID');
  const validLogLevels = new Set(['debug', 'info', 'warn', 'error']);

  if (!validLogLevels.has(logLevel)) {
    throw new Error('LOG_LEVEL deve ser debug, info, warn ou error.');
  }

  return Object.freeze({ token, logLevel, adminRoleId });
}

module.exports = { loadConfig };
