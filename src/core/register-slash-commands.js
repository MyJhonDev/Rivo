'use strict';

const { REST, Routes } = require('discord.js');
const { getSlashCommandData } = require('../commands/command-registry');

async function registerSlashCommands({ token, applicationId, logger }) {
  if (!applicationId) throw new Error('Discord não informou o ID da aplicação do bot.');
  const rest = new REST({ version: '10' }).setToken(token);
  const registeredCommands = await rest.put(Routes.applicationCommands(applicationId), { body: getSlashCommandData() });
  const names = registeredCommands.map((command) => `/${command.name}`).join(', ');
  logger.info(`Comandos slash globais registrados (${registeredCommands.length}): ${names}.`);
}

module.exports = { registerSlashCommands };
