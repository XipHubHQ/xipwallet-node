// @vitest-environment node
/**
 * The API's client, against a stand-in `fetch`: where each request goes and what it carries; the key
 * in no result, and with no request that a call sends elsewhere or by its own `fetch`; a payment's
 * token printed as `*` and kept whole in its JSON; and a key no header can hold refused without its
 * text.
 */
import { inspect } from 'node:util';
import { describe, expect, it, vi, type Mock } from 'vitest';
import config from '../lib/sdk.json' with { type: 'json' };
import openapi from './openapi.json' with { type: 'json' };
import { XipWalletApi } from './xipwallet-api.js';

const KEY = 'example-key';
const WALLET = { address: null, chains: [] };

/** A stand-in `fetch` that answers every request with `answer`: a wallet unless one is given. */
function standIn(answer: unknown = WALLET): Mock<typeof fetch> {
  return vi.fn<typeof fetch>(() => Promise.resolve(Response.json(answer)));
}

/** The request `sender` was handed first, which must be a `Request`. */
function requestOf(sender: Mock<typeof fetch>): Request {
  const sent = sender.mock.calls[0]?.[0];
  if (!(sent instanceof Request)) throw new Error('No request was sent.');
  return sent;
}

describe('XipWalletApi', () => {
  it("sends a request to production's API with the key and the document's version", async () => {
    const sender = standIn();

    const { data } = await new XipWalletApi({ apiKey: KEY, fetch: sender }).getWallet();

    const sent = requestOf(sender);
    expect(sent.url).toBe(`${config.apiEnvironments.production}/wallet`);
    expect(sent.headers.get('Authorization')).toBe(`Bearer ${KEY}`);
    expect(sent.headers.get('Xip-Version')).toBe(openapi.info.version);
    expect(sent.headers.has('Idempotency-Key')).toBe(false);
    expect(data).toEqual(WALLET);
  });

  it('calls the development API where asked', async () => {
    const sender = standIn();

    await new XipWalletApi({ apiKey: KEY, environment: 'development', fetch: sender }).getWallet();

    const sent = requestOf(sender);
    expect(sent.url).toBe(`${config.apiEnvironments.development}/wallet`);
    expect(sent.headers.get('Authorization')).toBe(`Bearer ${KEY}`);
  });

  it("names each API's address as its document does, production's first", () => {
    expect(openapi.servers.map(({ url }) => url)).toStrictEqual([
      config.apiEnvironments.production,
      config.apiEnvironments.development,
    ]);
  });

  it('sends the Idempotency-Key a call gives', async () => {
    const sender = standIn();

    await new XipWalletApi({ apiKey: KEY, fetch: sender }).createApprovalRequest({
      headers: { 'Idempotency-Key': 'example-payment-1' },
      body: { merchant: 'example.com', amount: { amount_minor: 100, currency: 'USD' } },
    });

    const sent = requestOf(sender);
    expect(sent.method).toBe('POST');
    expect(sent.headers.get('Idempotency-Key')).toBe('example-payment-1');
  });

  it("prints a payment's token as * and keeps it whole in its JSON", async () => {
    const payment = { id: 'example-payment', object: 'card_payment', token: 'example-token' };

    const result = await new XipWalletApi({
      apiKey: KEY,
      fetch: standIn(payment),
    }).createCardPayment({
      headers: { 'Idempotency-Key': 'example-payment-1' },
      body: {
        merchant: 'example.com',
        seller_profile: 'profile_example',
        amount: { amount_minor: 100, currency: 'USD' },
      },
    });

    expect(inspect(result.data)).not.toContain('example-token');
    expect(inspect(result.data)).toContain("token: '*'");
    expect(JSON.stringify(result.data)).toContain('example-token');
    expect(result.data).toStrictEqual(payment);
  });

  it('hands back no key in a result', async () => {
    const { request } = await new XipWalletApi({ apiKey: KEY, fetch: standIn() }).getWallet();

    expect(request?.headers.get('Authorization')).toBeNull();
  });

  it('sends no key to another host that a call names', async () => {
    const sender = standIn();

    await new XipWalletApi({ apiKey: KEY, fetch: sender }).getWallet({
      baseUrl: 'https://example.org',
    });

    const sent = requestOf(sender);
    expect(sent.url).toBe('https://example.org/wallet');
    expect(sent.headers.get('Authorization')).toBeNull();
  });

  it("sends no key through a call's own fetch", async () => {
    const sender = standIn();
    const own = standIn();

    await new XipWalletApi({ apiKey: KEY, fetch: sender }).getWallet({ fetch: own });

    expect(sender).not.toHaveBeenCalled();
    expect(requestOf(own).headers.get('Authorization')).toBeNull();
  });

  it('refuses an empty key', () => {
    const make = () => new XipWalletApi({ apiKey: '' });

    expect(make).toThrow(TypeError);
    expect(make).toThrow(/^Give an API key\.$/);
  });

  it("refuses a key no header can hold, without the key's text", () => {
    const make = () => new XipWalletApi({ apiKey: 'first line\nsecond line' });

    expect(make).toThrow(TypeError);
    expect(make).toThrow(/^The API key can't go in a header\.$/);
  });
});
