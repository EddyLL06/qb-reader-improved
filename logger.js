'use strict';
/* ==========================================================================
   Structured logger — zero dependencies
   • Development  : colourised, human-readable text to stdout
   • Production   : newline-delimited JSON  (Railway / any log aggregator)

   Log level is controlled by the LOG_LEVEL env var (error|warn|info|debug).
   Defaults: "debug" in dev, "info" in production.
   ========================================================================== */

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

const COLOUR = {
  error : '\x1b[31m',   // red
  warn  : '\x1b[33m',   // yellow
  info  : '\x1b[36m',   // cyan
  debug : '\x1b[90m',   // dark grey
};
const BOLD  = '\x1b[1m';
const RESET = '\x1b[0m';

const isProd    = process.env.NODE_ENV === 'production';
const levelName = (process.env.LOG_LEVEL || (isProd ? 'info' : 'debug')).toLowerCase();
const maxLevel  = LEVELS[levelName] ?? LEVELS.info;

function write(level, message, meta) {
  if ((LEVELS[level] ?? 0) > maxLevel) return;

  const ts = new Date().toISOString();

  if (isProd) {
    // Structured JSON — clean for Railway's log viewer + external aggregators
    const entry = { ts, level, message };
    if (meta && Object.keys(meta).length > 0) Object.assign(entry, meta);
    process.stdout.write(JSON.stringify(entry) + '\n');
  } else {
    // Colourised text for local development
    const col     = COLOUR[level] ?? '';
    const tag     = `${BOLD}${col}[${level.toUpperCase().padEnd(5)}]${RESET}`;
    const metaStr = meta && Object.keys(meta).length > 0
      ? '  ' + JSON.stringify(meta)
      : '';
    process.stdout.write(`${ts}  ${tag}  ${message}${metaStr}\n`);
  }
}

module.exports = {
  error : (msg, meta = {}) => write('error', msg, meta),
  warn  : (msg, meta = {}) => write('warn',  msg, meta),
  info  : (msg, meta = {}) => write('info',  msg, meta),
  debug : (msg, meta = {}) => write('debug', msg, meta),
};
