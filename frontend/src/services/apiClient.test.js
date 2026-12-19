import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiGet } from './apiClient.js';

function respond(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiGet', () => {
  it('resolves to { data, meta } from the success envelope', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(respond(200, { success: true, data: [1, 2], meta: { total: 2 } }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiGet('/api/readings')).resolves.toEqual({ data: [1, 2], meta: { total: 2 } });
  });

  it('builds the query string and drops empty values', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { success: true, data: {}, meta: {} }));
    vi.stubGlobal('fetch', fetchMock);

    await apiGet('/api/zones/summary', {
      params: { zoneId: '2', from: '2026-12-01', to: '', status: undefined, page: null },
    });

    const [url] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/zones\/summary\?zoneId=2&from=2026-12-01$/);
  });

  it('turns the error envelope into an ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        respond(400, {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Please check the submitted fields.',
            details: [{ field: 'zoneId', message: 'Must be a positive whole number.' }],
          },
        }),
      ),
    );

    const error = await apiGet('/api/zones/summary').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Please check the submitted fields.',
      details: [{ field: 'zoneId', message: 'Must be a positive whole number.' }],
    });
  });

  it('reports an unreachable server as NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const error = await apiGet('/api/zones').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).toMatch(/backend is running/);
  });

  it('lets aborts through untouched so callers can ignore them', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort));

    await expect(apiGet('/api/zones')).rejects.toBe(abort);
  });

  it('handles a non-JSON error response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token <');
        },
      }),
    );

    const error = await apiGet('/api/zones').catch((e) => e);
    expect(error).toMatchObject({ status: 502, code: 'HTTP_ERROR' });
  });

  it('rejects a 200 response that is not the documented envelope', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(200, { hello: 'world' })));

    const error = await apiGet('/api/zones').catch((e) => e);
    expect(error.code).toBe('INVALID_RESPONSE');
  });
});
