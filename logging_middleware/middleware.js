// logging_middleware/middleware.js
// Express middleware that logs request lifecycle events through the reusable logger.

const { Log } = require('./logger');

function requestLogger(req, res, next) {
  const start = Date.now();
  Log('backend', 'debug', 'middleware', `incoming request ${req.method} ${req.originalUrl}`);

  res.on('finish', () => {
    const duration = Date.now() - start;
    const message = `request completed ${req.method} ${req.originalUrl} ${res.statusCode} in ${duration}ms`;
    Log('backend', 'info', 'middleware', message);
  });

  res.on('close', () => {
    if (!res.writableEnded) {
      Log('backend', 'warn', 'middleware', `request closed before completion ${req.method} ${req.originalUrl}`);
    }
  });

  next();
}

module.exports = requestLogger;
