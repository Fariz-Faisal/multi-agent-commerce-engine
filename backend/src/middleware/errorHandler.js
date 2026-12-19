/**
 * Central error handling.
 * Every error response has the same shape:
 *   { success: false, error: { code, message, details? } }
 * Unexpected errors are logged on the server; their internals are never
 * sent to the client.
 */
const env = require('../config/env');
const AppError = require('../utils/AppError');

function notFoundHandler(req, res, next) {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} does not exist.`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let error = err;

  // Malformed JSON body
  if (err.type === 'entity.parse.failed') {
    error = AppError.badRequest('Request body is not valid JSON.');
  } else if (err.type === 'entity.too.large') {
    error = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  } else if (!(err instanceof AppError)) {
    if (!env.isTest) console.error('[unhandled error]', err);
    error = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }

  const body = { success: false, error: { code: error.code, message: error.message } };
  if (error.details) body.error.details = error.details;
  res.status(error.statusCode).json(body);
}

module.exports = { notFoundHandler, errorHandler };
