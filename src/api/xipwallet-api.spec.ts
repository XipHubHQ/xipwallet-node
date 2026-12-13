// @vitest-environment node
/**
 * The API's client, against a stand-in `fetch`: where each request goes and what it carries; the key
 * in no result, and with no request that a call sends elsewhere or by its own `fetch`, nor where the
 * call gives its own credential; a payment's token left out of printing and kept whole in a read and
 * in its JSON, where a call's own response transformer gives `undefined`, returns the answer, a copy
 * of it or a wrapper round it, a link's token and an x402 payment's signature read through another
 * method among the answers, the transformer run once on the answer as the API sent it, and a
 * payment's answer it hands back frozen, or freezes as it was given and hands back a copy of, given
 * as the error the runtime throws. The other shapes a transformer may put an answer in, and the
 * answer sealed or closed to extension, are held in `hide-secrets.spec.ts`. Outside the line, and
 * held by no case: a copy in a Promise's value, behind a prototype or in a getter's value, a
 * private field, a closure, a secret the transformer reads out by its name into a shape of its
 * own, a parse mode other than JSON, and a call's own `client`. An answer that isn't the API's
 * error is given the API's error shape, and a success that names no `Xip-Version`, or whose body
 * isn't a JSON object, as an empty body, a page, `null` or an array isn't, given it too, each
 * other success the stand-ins give naming one; the API's own errors and what `fetch` threw left as
 * they are, a body that can't be read, or that the call's own signal aborts as it is read, among
 * what `fetch` threw, whether the client's `fetch` or a call's own sent the request, and
 * a payment's body that can't be read, where a call's own `fetch` sends it, among them; what a
 * call's own `responseValidator` threw beside a success left as it is; and a key no header can
 * hold refused without its text.
 */
import { inspect } from 'node:util';
import { describe, expect, it, vi, type Mock } from 'vitest';
import config from '../lib/sdk.json' with { type: 'json' };
import { REFUSAL_BY_STATUS, UNRECOGNIZED_REFUSAL, type Refusal } from './api-error.js';
import type { ResponseTransformer } from './hide-secrets.js';
import openapi from './openapi.json' with { type: 'json' };
import { XipWalletApi } from './xipwallet-api.js';

const KEY = 'example-key';
const WALLET = { address: null, chains: [] };
/** The header in which the API names its version, on each answer it gives. */
const VERSIONED = { 'Xip-Version': openapi.info.version };

/** A stand-in `fetch` that answers every request with `answer`: a wallet unless one is given. */
function standIn(answer: unknown = WALLET): Mock<typeof fetch> {
  return vi.fn<typeof fetch>(() => Promise.resolve(Response.json(answer, { headers: VERSIONED })));
}

/** The request `sender` was handed first, which must be a `Request`. */
function requestOf(sender: Mock<typeof fetch>): Request {
  const sent = sender.mock.calls[0]?.[0];
  if (!(sent instanceof Request)) throw new Error('No request was sent.');
  return sent;
}

/** A card payment, as the API sends it. */
const CARD_PAYMENT = { id: 'example-payment', object: 'card_payment', token: 'example-token' };

/** A call's own transformer that puts the answer in a wrapper. */
const WRAPPED: ResponseTransformer = (data) => Promise.resolve({ payment: data });

/** What a call may give as its own response transformer, and where the payment is in what it returns. */
const OWN_TRANSFORMERS: ReadonlyArray<
  readonly [string, ResponseTransformer | undefined, (answer: object) => object]
> = [
  ['gives `undefined`', undefined, (answer) => answer],
  ['returns the answer as it is', (data) => Promise.resolve(data), (answer) => answer],
  [
    'returns a copy of the answer',
    (data) => Promise.resolve(Object.assign({}, data)),
    (answer) => answer,
  ],
  ['returns the answer in a wrapper', WRAPPED, (answer) => memberOf(answer, 'payment')],
];

/** What a call's own transformer may do that freezes a payment's answer, which can't then be hidden. */
const FREEZING_TRANSFORMERS: ReadonlyArray<readonly [string, ResponseTransformer]> = [
  ['returns the answer frozen', (data) => Promise.resolve(Object.freeze(data))],
  [
    'freezes the answer it was given and returns a copy',
    (data) => {
      Object.freeze(data);
      return Promise.resolve(Object.assign({}, data));
    },
  ],
];

/** A payment's call besides a card's, with the answer it gives, its secret's member and the secret. */
interface PaymentCall {
  readonly name: string;
  readonly answer: object;
  readonly member: string;
  readonly secret: string;
  readonly call: (
    api: XipWalletApi,
    responseTransformer: ResponseTransformer,
  ) => Promise<{ data?: object }>;
}

const PAYMENT_CALLS: readonly PaymentCall[] = [
  {
    name: 'a link payment, which a GET reads',
    answer: { id: 'example-payment', object: 'link_payment', token: 'example-token' },
    member: 'token',
    secret: 'example-token',
    call: (api, responseTransformer) =>
      api.getLinkPayment({ path: { id: 'example-payment' }, responseTransformer }),
  },
  {
    name: 'an x402 payment, which a POST makes',
    answer: {
      id: 'example-payment',
      object: 'x402_payment',
      payment_signature: 'example-signature',
    },
    member: 'payment_signature',
    secret: 'example-signature',
    call: (api, responseTransformer) =>
      api.createX402Payment({
        headers: { 'Idempotency-Key': 'example-payment-1' },
        body: { address: 'https://example.com/report', payment_required: 'example-header' },
        responseTransformer,
      }),
  },
];

/** A card payment through `api`, the call giving `responseTransformer` as it is, `undefined` among them. */
function payByCard(api: XipWalletApi, responseTransformer?: ResponseTransformer) {
  return api.createCardPayment({
    headers: { 'Idempotency-Key': 'example-payment-1' },
    body: {
      merchant: 'example.com',
      seller_profile: 'profile_example',
      amount: { amount_minor: 100, currency: 'USD' },
    },
    responseTransformer,
  });
}

/** The answer a call gave, which must be one. */
function dataOf(result: { data?: object }): object {
  if (result.data === undefined) throw new Error('No answer was given.');
  return result.data;
}

/** The object `value` holds as `name`. */
function memberOf(value: object, name: string): object {
  const member: unknown = Reflect.get(value, name);
  if (typeof member !== 'object' || member === null) throw new Error(`No ${name} was given.`);
  return member;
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

  it("leaves a payment's token out of printing and keeps it whole in a read and in its JSON", async () => {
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
    expect(inspect(result.data)).toContain(payment.id);
    expect(Reflect.get(result.data ?? {}, 'token')).toBe('example-token');
    expect(JSON.stringify(result.data)).toBe(JSON.stringify(payment));
  });

  it.each(OWN_TRANSFORMERS)(
    "leaves a card payment's token out of printing and out of a spread where a call's own transformer %s",
    async (_name, transformer, paymentIn) => {
      const api = new XipWalletApi({ apiKey: KEY, fetch: standIn(CARD_PAYMENT) });

      const data = dataOf(await payByCard(api, transformer));

      expect(inspect(data)).toContain(CARD_PAYMENT.id);
      expect(inspect(data)).not.toContain(CARD_PAYMENT.token);
      expect(Object.keys({ ...paymentIn(data) })).not.toContain('token');
    },
  );

  it.each(OWN_TRANSFORMERS)(
    "gives a card payment's token by its name and in its JSON where a call's own transformer %s",
    async (_name, transformer, paymentIn) => {
      const api = new XipWalletApi({ apiKey: KEY, fetch: standIn(CARD_PAYMENT) });
      const returned =
        transformer === undefined ? CARD_PAYMENT : await transformer({ ...CARD_PAYMENT });

      const data = dataOf(await payByCard(api, transformer));

      expect(Reflect.get(paymentIn(data), 'token')).toBe(CARD_PAYMENT.token);
      expect(JSON.stringify(data)).toBe(JSON.stringify(returned));
    },
  );

  it.each(PAYMENT_CALLS)(
    "leaves $name's secret out of printing and out of a spread, and gives it by its name, where a call's own transformer wraps the answer",
    async ({ answer, member, secret, call }) => {
      const api = new XipWalletApi({ apiKey: KEY, fetch: standIn(answer) });

      const data = dataOf(await call(api, WRAPPED));
      const payment = memberOf(data, 'payment');

      expect(inspect(data)).not.toContain(secret);
      expect(Object.keys({ ...payment })).not.toContain(member);
      expect(Reflect.get(payment, member)).toBe(secret);
    },
  );

  it("runs a call's own transformer once, on the answer as the API sent it", async () => {
    const received: unknown[] = [];
    const own: ResponseTransformer = (data) => {
      received.push(structuredClone(data));
      return Promise.resolve(data);
    };

    await payByCard(new XipWalletApi({ apiKey: KEY, fetch: standIn(CARD_PAYMENT) }), own);

    expect(received).toStrictEqual([CARD_PAYMENT]);
  });

  it.each(FREEZING_TRANSFORMERS)(
    "gives the error the runtime threw, beside the response and no answer, where a call's own transformer %s",
    async (_name, transformer) => {
      const { data, error, response } = await payByCard(
        new XipWalletApi({ apiKey: KEY, fetch: standIn(CARD_PAYMENT) }),
        transformer,
      );

      expect(error).toHaveProperty('name', 'TypeError');
      expect(response?.status).toBe(200);
      expect(data).toBeUndefined();
    },
  );

  it('sends the credential a call gives as its auth, in place of the key', async () => {
    const sender = standIn();

    await new XipWalletApi({ apiKey: KEY, fetch: sender }).getWallet({
      auth: 'example-agent-token',
    });

    expect(requestOf(sender).headers.get('Authorization')).toBe('Bearer example-agent-token');
  });

  it('sends the Authorization header a call gives, in place of the key', async () => {
    const sender = standIn();

    await new XipWalletApi({ apiKey: KEY, fetch: sender }).getWallet({
      headers: { Authorization: 'Bearer example-own' },
    });

    expect(requestOf(sender).headers.get('Authorization')).toBe('Bearer example-own');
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

describe('XipWalletApi, where a call fails', () => {
  /** The wallet read through a `fetch` whose answer, or whose failure, `answer` gives. */
  function readWallet(answer: () => Promise<Response>) {
    const sender = vi.fn<typeof fetch>(answer);
    return new XipWalletApi({ apiKey: KEY, fetch: sender }).getWallet();
  }

  /** The refusal the table holds for `status`, which must be there. */
  function refusalFor(status: number): Refusal {
    const refusal = REFUSAL_BY_STATUS.get(status);
    if (refusal === undefined) throw new Error(`No refusal is held for ${status}.`);
    return refusal;
  }

  it("gives 502, 503 and 504 the API's own codes", () => {
    expect([502, 503, 504].map((status) => refusalFor(status).code)).toStrictEqual([
      'upstream_error',
      'service_unavailable',
      'upstream_timeout',
    ]);
  });

  it.each([
    ['an empty 403', 403, () => new Response(null, { status: 403 }), UNRECOGNIZED_REFUSAL],
    [
      'a JSON answer with no error',
      400,
      () => Response.json({ message: 'Bad request' }, { status: 400 }),
      UNRECOGNIZED_REFUSAL,
    ],
    ['an empty 502', 502, () => new Response(null, { status: 502 }), refusalFor(502)],
    ['an empty 504', 504, () => new Response(null, { status: 504 }), refusalFor(504)],
    [
      'a plain 503',
      503,
      () =>
        new Response('Service Unavailable', {
          status: 503,
          headers: { 'Content-Type': 'text/plain' },
        }),
      refusalFor(503),
    ],
    [
      'an HTML 504',
      504,
      () =>
        new Response('<html><body>Gateway Timeout</body></html>', {
          status: 504,
          headers: { 'Content-Type': 'text/html' },
        }),
      refusalFor(504),
    ],
    [
      'a 200 HTML page',
      200,
      () =>
        new Response('<html><body>Welcome</body></html>', {
          status: 200,
          headers: { ...VERSIONED, 'Content-Type': 'text/html' },
        }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 whose JSON body is cut',
      200,
      () =>
        new Response('{"address":', {
          status: 200,
          headers: { ...VERSIONED, 'Content-Type': 'application/json' },
        }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 204 with no body',
      204,
      () => new Response(null, { status: 204, headers: VERSIONED }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 whose Content-Length is 0',
      200,
      () => new Response('', { status: 200, headers: { ...VERSIONED, 'Content-Length': '0' } }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 with an empty body and no length',
      200,
      () => new Response('', { status: 200, headers: VERSIONED }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 whose body is only whitespace',
      200,
      () =>
        new Response(' \n', {
          status: 200,
          headers: { ...VERSIONED, 'Content-Type': 'application/json' },
        }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 whose JSON is null',
      200,
      () => Response.json(null, { headers: VERSIONED }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 whose JSON is a string',
      200,
      () => Response.json('ok', { headers: VERSIONED }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 whose JSON is a number',
      200,
      () => Response.json(5, { headers: VERSIONED }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 whose JSON is a boolean',
      200,
      () => Response.json(true, { headers: VERSIONED }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 whose JSON is an array',
      200,
      () => Response.json([], { headers: VERSIONED }),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      "a 200 wallet that names no Xip-Version, as the API's answers do",
      200,
      () => Response.json(WALLET),
      UNRECOGNIZED_REFUSAL,
    ],
    [
      'a 200 wallet whose Xip-Version is empty',
      200,
      () => Response.json(WALLET, { headers: { 'Xip-Version': '' } }),
      UNRECOGNIZED_REFUSAL,
    ],
  ])(
    "gives %s the API's error shape, and its status stays at response.status",
    async (_what, status, answer, refusal) => {
      const { data, error, response } = await readWallet(() => Promise.resolve(answer()));

      expect(data).toBeUndefined();

      expect(error).toStrictEqual({
        error: {
          code: refusal.code,
          message: refusal.message,
          details: [],
          request_id: '',
          doc_url: null,
        },
      });
      expect(response?.status).toBe(status);
    },
  );

  it("keeps the API's own error body as it came", async () => {
    const body = {
      error: {
        code: 'invalid_request',
        message: 'The amount is missing.',
        details: [],
        request_id: 'example-request',
        doc_url: null,
      },
    };

    const { error } = await readWallet(() => Promise.resolve(Response.json(body, { status: 422 })));

    expect(error).toStrictEqual(body);
  });

  it('keeps what fetch threw as it was thrown', async () => {
    const thrown = new TypeError('fetch failed');

    const { error, response } = await readWallet(() => Promise.reject(thrown));

    expect(error).toBe(thrown);
    expect(response).toBeUndefined();
  });

  it("keeps what a call's own responseValidator threw beside a success, and the response", async () => {
    const refused = new Error('refused');

    const { data, error, response } = await new XipWalletApi({
      apiKey: KEY,
      fetch: standIn(),
    }).getWallet({ responseValidator: () => Promise.reject(refused) });

    expect(error).toBe(refused);
    expect(response?.status).toBe(200);
    expect(data).toBeUndefined();
  });

  describe.each([
    ["the client's fetch", readByClientFetch],
    ["a call's own fetch", readByCallFetch],
  ])('sent by %s', (_sender, read) => {
    it.each([200, 422])(
      "gives what the stream threw, and no response, where a %s answer's body fails partway",
      async (status) => {
        const failure = new TypeError('terminated');
        const body = cutBody('{"address":', failure);
        const sender = vi.fn<typeof fetch>(() =>
          Promise.resolve(
            new Response(body, {
              status,
              headers: { ...VERSIONED, 'Content-Type': 'application/json' },
            }),
          ),
        );

        const { data, error, response } = await read(sender);

        expect(error).toBe(failure);
        expect(response).toBeUndefined();
        expect(data).toBeUndefined();
      },
    );

    it("gives an AbortError, and no response, where the call's own signal aborts as its body is read", async () => {
      const controller = new AbortController();
      const sender = vi.fn<typeof fetch>((input) => {
        if (!(input instanceof Request)) throw new Error('No request was sent.');
        const { signal } = input;
        const body = new ReadableStream<Uint8Array>({
          start(stream) {
            stream.enqueue(new TextEncoder().encode('{"address":'));
            signal.addEventListener('abort', () => stream.error(signal.reason), { once: true });
          },
        });
        return Promise.resolve(
          new Response(body, { headers: { ...VERSIONED, 'Content-Type': 'application/json' } }),
        );
      });

      const reading = read(sender, { signal: controller.signal });
      await vi.waitFor(() => expect(sender).toHaveBeenCalledOnce());
      controller.abort();
      const { error, response } = await reading;

      expect(error).toHaveProperty('name', 'AbortError');
      expect(response).toBeUndefined();
    });
  });

  it("gives what the stream threw, and no response, where a payment's 201 body is cut and the call's own fetch sent it", async () => {
    const failure = new TypeError('terminated');
    const own = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(cutBody('{"id":', failure), {
          status: 201,
          headers: { ...VERSIONED, 'Content-Type': 'application/json' },
        }),
      ),
    );

    const { data, error, response } = await new XipWalletApi({
      apiKey: KEY,
      fetch: standIn(),
    }).createCardPayment({
      headers: { 'Idempotency-Key': 'example-payment-1' },
      body: {
        merchant: 'example.com',
        seller_profile: 'profile_example',
        amount: { amount_minor: 100, currency: 'USD' },
      },
      fetch: own,
    });

    expect(own).toHaveBeenCalledOnce();
    expect(error).toBe(failure);
    expect(response).toBeUndefined();
    expect(data).toBeUndefined();
  });
});

/** A body that gives `start`, then fails with `failure` as it is read on. */
function cutBody(start: string, failure: Error): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(stream) {
      stream.enqueue(new TextEncoder().encode(start));
    },
    pull(stream) {
      stream.error(failure);
    },
  });
}

/** The wallet read with `sender` as the client's `fetch`. */
function readByClientFetch(sender: typeof fetch, options: Pick<RequestInit, 'signal'> = {}) {
  return new XipWalletApi({ apiKey: KEY, fetch: sender }).getWallet(options);
}

/** The wallet read with `sender` as the call's own `fetch`, the client's being one that answers a wallet. */
function readByCallFetch(sender: typeof fetch, options: Pick<RequestInit, 'signal'> = {}) {
  return new XipWalletApi({ apiKey: KEY, fetch: standIn() }).getWallet({
    ...options,
    fetch: sender,
  });
}
