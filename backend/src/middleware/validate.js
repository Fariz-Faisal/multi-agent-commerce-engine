/**
 * validate(schema, source)
 *
 * Validates req.body / req.query / req.params against a Zod schema.
 * On success the parsed (trimmed, coerced) value replaces the raw input
 * in req.validated[source]; on failure a 422 VALIDATION_ERROR is returned
 * with field-level messages.
 */
const AppError = require('../utils/AppError');

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      return next(AppError.validation(details));
    }
    req.validated = { ...(req.validated || {}), [source]: result.data };
    return next();
  };
}

module.exports = { validate };
