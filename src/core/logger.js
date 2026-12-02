'use strict';

const priorities = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40 });

function createLogger(level = 'info') {
  const threshold = priorities[level] ?? priorities.info;

  function write(method, message, details) {
    if (priorities[method] < threshold) return;
    const timestamp = new Date().toISOString();
    const suffix = details === undefined ? '' : ` ${safeSerialize(details)}`;
    const output = `[${timestamp}] [${method.toUpperCase()}] ${message}${suffix}`;
    const stream = method === 'error' ? console.error : method === 'warn' ? console.warn : console.log;
    stream(output);
  }

  return Object.freeze({
    debug: (message, details) => write('debug', message, details),
    info: (message, details) => write('info', message, details),
    warn: (message, details) => write('warn', message, details),
    error: (message, details) => write('error', message, details),
  });
}

function safeSerialize(value) {
  try {
    if (value instanceof Error) return JSON.stringify({ name: value.name, message: value.message, stack: value.stack });
    return JSON.stringify(value);
  } catch {
    return '"[detalhes não serializáveis]"';
  }
}

module.exports = { createLogger };
