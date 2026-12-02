'use strict';

const { loadConfig } = require('./config/env');
const { createClient } = require('./core/create-client');
const { createLogger } = require('./core/logger');
const { registerProcessHandlers } = require('./core/register-process-handlers');
const { registerCommandHandlers } = require('./core/register-command-handlers');
const { registerSlashCommands } = require('./core/register-slash-commands');
const { resumeRaceTimers } = require('./races/race-manager');
const { resumeBetTimers } = require('./games/bet-manager');
const { resumePaymentTimers } = require('./games/pay-manager');

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(`[CONFIG] ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const logger = createLogger(config.logLevel);
  const client = createClient();
  registerProcessHandlers({ client, logger });

  registerCommandHandlers(client, logger, config);

  client.once('ready', async (readyClient) => {
    logger.info(`Rivo está conectado como ${readyClient.user.tag}.`);
    try {
      await registerSlashCommands({ token: config.token, applicationId: readyClient.application.id, logger });
    } catch (error) {
      logger.error('Não foi possível registrar os comandos slash.', error);
    }
    try {
      await resumeRaceTimers(readyClient, logger);
    } catch (error) {
      logger.error('Não foi possível restaurar os temporizadores das corridas.', error);
    }
    try {
      await resumeBetTimers(readyClient, logger);
    } catch (error) {
      logger.error('Não foi possível restaurar os temporizadores das apostas.', error);
    }
    try {
      await resumePaymentTimers(readyClient, logger);
    } catch (error) {
      logger.error('Não foi possível restaurar os temporizadores dos pagamentos.', error);
    }
  });

  client.on('error', (error) => logger.error('Erro emitido pelo cliente Discord.', error));
  client.on('shardError', (error) => logger.error('Falha na conexão do gateway Discord.', error));

  try {
    await client.login(config.token);
  } catch (error) {
    logger.error('Não foi possível conectar ao Discord. Verifique o token e a conexão.', error);
    client.destroy();
    process.exitCode = 1;
  }
}

void main();
