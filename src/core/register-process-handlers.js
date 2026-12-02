'use strict';

function registerProcessHandlers({ client, logger }) {
  let shuttingDown = false;

  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Sinal ${signal} recebido; encerrando o Rivo.`);

    try {
      client.destroy();
      process.exitCode = 0;
    } catch (error) {
      logger.error('Falha durante o encerramento.', error);
      process.exitCode = 1;
    }
  }

  const onSigint = () => void shutdown('SIGINT');
  const onSigterm = () => void shutdown('SIGTERM');
  const onUnhandledRejection = (reason) => logger.error('Promise rejeitada sem tratamento.', reason);
  const onUncaughtException = (error) => {
    logger.error('Exceção não capturada; encerrando por segurança.', error);
    void shutdown('uncaughtException');
  };

  process.on('SIGINT', onSigint);
  process.on('SIGTERM', onSigterm);
  process.on('unhandledRejection', onUnhandledRejection);
  process.on('uncaughtException', onUncaughtException);

  return () => {
    process.off('SIGINT', onSigint);
    process.off('SIGTERM', onSigterm);
    process.off('unhandledRejection', onUnhandledRejection);
    process.off('uncaughtException', onUncaughtException);
  };
}

module.exports = { registerProcessHandlers };
