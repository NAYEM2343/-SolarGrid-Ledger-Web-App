// Builders for the documented response envelopes.
//
// Success: { success: true, data, meta }
// Error:   { success: false, error: { code, message, details } }

export function sendSuccess(res, { data, meta = {} }, status = 200) {
  return res.status(status).json({ success: true, data, meta });
}

export function errorBody(code, message, details = []) {
  return { success: false, error: { code, message, details } };
}
