// Thin fetch wrapper for the documented response envelope:
//   success: { success: true, data, meta }
//   error:   { success: false, error: { code, message, details } }
// Resolves to { data, meta }; rejects with ApiError.

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000').replace(
  /\/+$/,
  '',
);

export class ApiError extends Error {
  constructor({ status = 0, code = 'UNKNOWN_ERROR', message, details = [] }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function buildUrl(path, params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== '') query.append(key, String(value));
  }
  const queryString = query.toString();
  return `${API_BASE_URL}${path}${queryString ? `?${queryString}` : ''}`;
}

export async function apiGet(path, { params, signal } = {}) {
  let response;
  try {
    response = await fetch(buildUrl(path, params), {
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError({
      code: 'NETWORK_ERROR',
      message: 'Could not reach the SolarGrid API. Check that the backend is running, then try again.',
    });
  }

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok || body?.success === false) {
    throw new ApiError({
      status: response.status,
      code: body?.error?.code ?? 'HTTP_ERROR',
      message: body?.error?.message ?? `The request failed with status ${response.status}.`,
      details: body?.error?.details ?? [],
    });
  }

  if (body?.success !== true) {
    throw new ApiError({
      status: response.status,
      code: 'INVALID_RESPONSE',
      message: 'The server returned a response the dashboard could not read.',
    });
  }

  return { data: body.data, meta: body.meta ?? {} };
}
