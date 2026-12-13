// @vitest-environment node
/**
 * The `fetch` that carries the key: a request for its origin that carries no `Authorization` takes
 * the key, on a copy; one that carries its own is sent with it; one for any other origin, and one
 * whose address doesn't parse, goes on as it came.
 */
import { describe, expect, it, vi } from 'vitest';
import { signingFetch } from './signing-fetch.js';

const ORIGIN = 'https://api.example.com';
const AUTHORIZATION = 'Bearer example-key';

/** A stand-in for the `fetch` under it, which answers every request. */
function standIn() {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response()));
}

describe('signingFetch', () => {
  it('adds the key to a request for its origin, on a copy', async () => {
    const base = standIn();
    const built = new Request(`${ORIGIN}/wallet`);

    await signingFetch(ORIGIN, AUTHORIZATION, base)(built);

    const sent = base.mock.calls[0]?.[0];
    expect(sent).toBeInstanceOf(Request);
    expect(sent).not.toBe(built);
    expect(sent instanceof Request && sent.headers.get('Authorization')).toBe(AUTHORIZATION);
    expect(built.headers.get('Authorization')).toBeNull();
  });

  it('sends the Authorization a request for its origin already carries, in place of the key', async () => {
    const base = standIn();
    const built = new Request(`${ORIGIN}/wallet`, {
      headers: { Authorization: 'Bearer example-own' },
    });

    await signingFetch(ORIGIN, AUTHORIZATION, base)(built);

    const sent = base.mock.calls[0]?.[0];
    expect(sent instanceof Request && sent.headers.get('Authorization')).toBe('Bearer example-own');
  });

  it('adds the key to an address of its origin given with options', async () => {
    const base = standIn();

    await signingFetch(ORIGIN, AUTHORIZATION, base)(`${ORIGIN}/wallet`, { method: 'GET' });

    const sent = base.mock.calls[0]?.[0];
    expect(sent instanceof Request && sent.headers.get('Authorization')).toBe(AUTHORIZATION);
  });

  it.each([
    ['another origin', 'https://example.org/wallet'],
    ['a host that only starts with its own', 'https://api.example.com.example.org/wallet'],
    ['its host named as a user at another', 'https://api.example.com@example.org/wallet'],
    ['its host over http', 'http://api.example.com/wallet'],
    ["an address that doesn't parse", '/wallet'],
  ])('sends %s as it came, with no key', async (_what, address) => {
    const base = standIn();

    await signingFetch(ORIGIN, AUTHORIZATION, base)(address, { method: 'GET' });

    expect(base.mock.calls).toEqual([[address, { method: 'GET' }]]);
  });
});
