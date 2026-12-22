/**
 * Standardized fixed API response helper.
 * Ensures every response using this helper returns a consistent JSON shape:
 * { success, status, message, data | error, timestamp }
 */

export function sendSuccess(
  res,
  { status = 200, message = 'Success', data = null, meta = undefined } = {}
) {
  const payload = {
    success: true,
    status,
    message,
    data,
    timestamp: new Date().toISOString(),
  };
  if (meta !== undefined) {
    payload.meta = meta;
  }
  return res.status(status).json(payload);
}

export function sendError(
  res,
  { status = 500, message = 'Internal Server Error', error = null, details = undefined } = {}
) {
  const payload = {
    success: false,
    status,
    message,
    error: error || message,
    timestamp: new Date().toISOString(),
  };
  if (details !== undefined) {
    payload.details = details;
  }
  return res.status(status).json(payload);
}

export function sendValidationError(res, message = 'Validation failed', details = undefined) {
  return sendError(res, {
    status: 400,
    message,
    error: message,
    details,
  });
}

export function sendNotFound(res, message = 'Resource not found') {
  return sendError(res, {
    status: 404,
    message,
    error: message,
  });
}
