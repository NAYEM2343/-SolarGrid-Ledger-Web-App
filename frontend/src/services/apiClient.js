// Thin fetch wrapper for the documented response envelope:
//   success: { success: true, data, meta }
//   error:   { success: false, error: { code, message, details } }
// Resolves to { data, meta }; rejects with ApiError.

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000').replace(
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

export async function apiRequest(path, { method = 'GET', params, body, headers, signal } = {}) {
  const hasBody = body !== undefined;
  let response;
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      headers: {
        Accept: 'application/json',
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: hasBody ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError({
      code: 'NETWORK_ERROR',
      message: 'Could not reach the SolarGrid API. Check that the backend is running, then try again.',
    });
  }

  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }

  if (!response.ok || json?.success === false) {
    throw new ApiError({
      status: response.status,
      code: json?.error?.code ?? 'HTTP_ERROR',
      message: json?.error?.message ?? `The request failed with status ${response.status}.`,
      details: json?.error?.details ?? [],
    });
  }

  if (json?.success !== true) {
    throw new ApiError({
      status: response.status,
      code: 'INVALID_RESPONSE',
      message: 'The server returned a response the app could not read.',
    });
  }

  return { data: json.data, meta: json.meta ?? {} };
}

export const apiGet = (path, options) => apiRequest(path, { ...options, method: 'GET' });
export const apiPost = (path, body, options) => apiRequest(path, { ...options, method: 'POST', body });
export const apiPatch = (path, body, options) => apiRequest(path, { ...options, method: 'PATCH', body });
export const apiDelete = (path, options) => apiRequest(path, { ...options, method: 'DELETE' });
