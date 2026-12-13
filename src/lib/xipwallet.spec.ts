/**
 * The SDK on a partner's page, against a pop-up standing in for XipWallet's act page: each act opens
 * the pop-up at once, in the click that calls it; answers each ready with its request, to the app's
 * origin alone, once a nonce or a signed request given as a promise is in, a collectible act carrying
 * the partner's signed request where it gives one; reads no message but its own pop-up's, from that
 * origin, about that act; and settles with the act's result, or rejects with the code the README's
 * table gives it.
 */
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { ACT_PATH } from './protocol.js';
import config from './sdk.json' with { type: 'json' };
import { XipWalletError } from './xipwallet-error.js';
import { XipWallet } from './xipwallet.js';

const DEVELOPMENT = config.environments.development;
const PRODUCTION = config.environments.production;
const NONCE = 'n0nceOfThePartner';
const ADDRESS = `0x${'5a'.repeat(20)}`;
const TOKEN = 'h.p.s';
const CONTRACT = `0x${'12'.repeat(20)}`;
const RECIPIENT = `0x${'34'.repeat(20)}`;
const TRANSACTION_HASH = `0x${'ab'.repeat(32)}`;
const READY = { type: 'xipwallet:ready' };
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The pop-up as the SDK uses it: what it was posted, whether it's closed, and its focus. */
interface FakePopup {
  closed: boolean;
  readonly posted: { readonly message: unknown; readonly origin: string }[];
  readonly focus: Mock<() => void>;
  close(): void;
  postMessage(message: unknown, origin: string): void;
}

function fakePopup(): FakePopup {
  const popup: FakePopup = {
    closed: false,
    posted: [],
    focus: vi.fn(),
    close: () => {
      popup.closed = true;
    },
    postMessage: (message, origin) => {
      popup.posted.push({ message, origin });
    },
  };
  return popup;
}

/** The pop-up as the window `window.open` gives: the SDK reads and calls only what `FakePopup` has. */
function windowOf(popup: FakePopup): Window {
  return popup as unknown as Window;
}

/** `window.open`, giving each of `popups` in turn, then null, as a browser that blocks a pop-up. */
function stubOpen(...popups: FakePopup[]): Mock<typeof window.open> {
  const open = vi.fn<typeof window.open>(() => {
    const popup = popups.shift();
    return popup === undefined ? null : windowOf(popup);
  });
  vi.stubGlobal('open', open);
  return open;
}

/** A message `popup` posts, as the browser delivers it from `origin`. */
function fromPopup(popup: FakePopup, data: unknown, origin = DEVELOPMENT): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin, source: windowOf(popup) }));
}

/** A task later, once every promise the SDK chains has settled. */
function aTaskLater(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** The id of the request the SDK last posted to `popup`. */
function requestIdOf(popup: FakePopup): string {
  const message = popup.posted.at(-1)?.message;
  if (typeof message !== 'object' || message === null || !('id' in message)) {
    throw new Error('no request was posted');
  }
  if (typeof message.id !== 'string') throw new Error('the request has no id');
  return message.id;
}

/** The code `act` rejects with, its rejection caught at once, so none is left unhandled. */
async function codeOf(act: Promise<unknown>): Promise<string> {
  const error = await act.then(
    () => null,
    (cause: unknown) => cause,
  );
  if (!(error instanceof XipWalletError)) throw new Error('the act did not reject as it should');
  return error.code;
}

/** `popup` made ready, and its request answered with `message`, the request's id added. */
async function answer(popup: FakePopup, message: Record<string, unknown>): Promise<void> {
  fromPopup(popup, READY);
  await aTaskLater();
  fromPopup(popup, { ...message, id: requestIdOf(popup) });
}

/** `crypto` as a page that isn't a secure context has it: `getRandomValues` and no `randomUUID`. */
function stubInsecureCrypto(): void {
  const real = crypto;
  vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('XipWallet', () => {
  it('opens the act page in a pop-up within the click, before a nonce given as a promise is in', async () => {
    const popup = fakePopup();
    const open = stubOpen(popup);
    let giveNonce: (nonce: string) => void = () => undefined;
    const nonce = new Promise<string>((resolve) => {
      giveNonce = resolve;
    });

    const signingIn = new XipWallet({ environment: 'development' }).signIn({ nonce });

    expect(open).toHaveBeenCalledExactlyOnceWith(
      `${DEVELOPMENT}${ACT_PATH}`,
      '_blank',
      expect.stringMatching(
        new RegExp(
          `^popup,width=${config.popup.width},height=${config.popup.height},left=-?\\d+,top=-?\\d+$`,
        ),
      ),
    );
    fromPopup(popup, READY);
    await aTaskLater();
    expect(popup.posted).toEqual([]);
    giveNonce(NONCE);
    await aTaskLater();
    expect(popup.posted).toEqual([
      {
        message: { type: 'xipwallet:request', id: expect.any(String), act: 'signIn', nonce: NONCE },
        origin: DEVELOPMENT,
      },
    ]);
    fromPopup(popup, {
      type: 'xipwallet:result',
      id: requestIdOf(popup),
      result: { address: ADDRESS, token: TOKEN },
    });
    await expect(signingIn).resolves.toEqual({ address: ADDRESS, token: TOKEN });
    expect(popup.closed).toBe(true);
  });

  it("opens XipWallet's own app where no environment is named, and reads only that app's messages", async () => {
    const popup = fakePopup();
    const open = stubOpen(popup);

    const code = codeOf(new XipWallet().signIn({ nonce: NONCE }));
    fromPopup(popup, READY, DEVELOPMENT);
    await aTaskLater();
    expect(popup.posted).toEqual([]);
    fromPopup(popup, READY, PRODUCTION);
    await aTaskLater();
    fromPopup(
      popup,
      { type: 'xipwallet:error', id: requestIdOf(popup), code: 'declined' },
      PRODUCTION,
    );

    expect(open.mock.calls[0]?.[0]).toBe(`${PRODUCTION}${ACT_PATH}`);
    expect(popup.posted.map(({ origin }) => origin)).toEqual([PRODUCTION]);
    expect(await code).toBe('declined');
  });

  it('answers each ready with the same request, as a pop-up that loads again asks again', async () => {
    const popup = fakePopup();
    stubOpen(popup);

    const code = codeOf(new XipWallet({ environment: 'development' }).signIn({ nonce: NONCE }));
    fromPopup(popup, READY);
    await aTaskLater();
    fromPopup(popup, READY);
    fromPopup(popup, { type: 'xipwallet:error', id: requestIdOf(popup), code: 'failed' });

    expect(popup.posted).toHaveLength(2);
    expect(popup.posted[1]).toEqual(popup.posted[0]);
    expect(await code).toBe('failed');
  });

  it("reads no message but its own pop-up's, from the app's origin, about this act", async () => {
    const popup = fakePopup();
    const another = fakePopup();
    stubOpen(popup);
    const result = { address: ADDRESS, token: TOKEN };

    const signingIn = new XipWallet({ environment: 'development' }).signIn({ nonce: NONCE });
    fromPopup(popup, READY);
    await aTaskLater();
    const id = requestIdOf(popup);
    fromPopup(another, { type: 'xipwallet:result', id, result });
    fromPopup(popup, { type: 'xipwallet:result', id, result }, 'https://example.com');
    fromPopup(popup, { type: 'xipwallet:result', id: 'another act', result });
    fromPopup(popup, 'xipwallet:result');
    await aTaskLater();

    expect(popup.closed).toBe(false);
    fromPopup(popup, { type: 'xipwallet:result', id, result });
    await expect(signingIn).resolves.toEqual(result);
  });

  it('sends a collectible by its contract, the address it goes to and its token id, as its decimal digits', async () => {
    const popup = fakePopup();
    stubOpen(popup);

    const sending = new XipWallet({ environment: 'development' }).sendCollectible({
      contract: CONTRACT,
      to: RECIPIENT,
      tokenId: 2n ** 70n,
    });
    fromPopup(popup, READY);
    await aTaskLater();
    const id = requestIdOf(popup);
    fromPopup(popup, { type: 'xipwallet:confirmed', id });
    fromPopup(popup, {
      type: 'xipwallet:result',
      id,
      result: { transactionHash: TRANSACTION_HASH },
    });

    expect(popup.posted[0]?.message).toEqual({
      type: 'xipwallet:request',
      id,
      act: 'sendCollectible',
      contract: CONTRACT,
      to: RECIPIENT,
      tokenId: '1180591620717411303424',
    });
    await expect(sending).resolves.toEqual({ transactionHash: TRANSACTION_HASH });
  });

  it('approves an address to move a collectible, by the same three', async () => {
    const popup = fakePopup();
    stubOpen(popup);

    const approving = new XipWallet({ environment: 'development' }).approveCollectible({
      contract: CONTRACT,
      to: RECIPIENT,
      tokenId: 7n,
    });
    await answer(popup, {
      type: 'xipwallet:result',
      result: { transactionHash: TRANSACTION_HASH },
    });

    expect(popup.posted[0]?.message).toMatchObject({
      act: 'approveCollectible',
      contract: CONTRACT,
      to: RECIPIENT,
      tokenId: '7',
    });
    await expect(approving).resolves.toEqual({ transactionHash: TRANSACTION_HASH });
  });

  it("carries the partner's signed request with a collectible act, given as a promise, once it is in, and none where none is given", async () => {
    const signedPopup = fakePopup();
    const plainPopup = fakePopup();
    stubOpen(signedPopup, plainPopup);
    const wallet = new XipWallet({ environment: 'development' });

    const signing = wallet.sendCollectible({
      contract: CONTRACT,
      to: RECIPIENT,
      tokenId: 7n,
      request: Promise.resolve(TOKEN),
    });
    await answer(signedPopup, {
      type: 'xipwallet:result',
      result: { transactionHash: TRANSACTION_HASH },
    });
    expect(signedPopup.posted[0]?.message).toMatchObject({
      act: 'sendCollectible',
      request: TOKEN,
    });
    await expect(signing).resolves.toEqual({ transactionHash: TRANSACTION_HASH });

    const plain = wallet.approveCollectible({ contract: CONTRACT, to: RECIPIENT, tokenId: 7n });
    await answer(plainPopup, {
      type: 'xipwallet:result',
      result: { transactionHash: TRANSACTION_HASH },
    });
    expect(plainPopup.posted[0]?.message).not.toHaveProperty('request');
    await expect(plain).resolves.toEqual({ transactionHash: TRANSACTION_HASH });
  });

  it.each([
    ['declined', 'declined'],
    ['refused', 'refused'],
    ['failed', 'failed'],
    ['stopped', 'failed'],
  ])(
    "rejects on the pop-up's code %s as %s, any code but its three read as failed",
    async (sent, expected) => {
      const popup = fakePopup();
      stubOpen(popup);

      const code = codeOf(new XipWallet({ environment: 'development' }).signIn({ nonce: NONCE }));
      await answer(popup, { type: 'xipwallet:error', code: sent });

      expect(await code).toBe(expected);
      expect(popup.closed).toBe(true);
    },
  );

  it('rejects a result in another shape as failed, or as unknown once the person confirmed', async () => {
    const first = fakePopup();
    const second = fakePopup();
    stubOpen(first, second);
    const wallet = new XipWallet({ environment: 'development' });

    const unconfirmed = codeOf(wallet.signIn({ nonce: NONCE }));
    await answer(first, {
      type: 'xipwallet:result',
      result: { address: 'an address', token: TOKEN },
    });
    const confirmed = codeOf(
      wallet.sendCollectible({ contract: CONTRACT, to: RECIPIENT, tokenId: 7n }),
    );
    fromPopup(second, READY);
    await aTaskLater();
    const id = requestIdOf(second);
    fromPopup(second, { type: 'xipwallet:confirmed', id });
    fromPopup(second, { type: 'xipwallet:result', id, result: { transactionHash: '0x12' } });

    expect(await unconfirmed).toBe('failed');
    expect(await confirmed).toBe('unknown');
  });

  it('rejects as declined where the person closes the pop-up, and as unknown where they close it after confirming', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const first = fakePopup();
    const second = fakePopup();
    stubOpen(first, second);
    const wallet = new XipWallet({ environment: 'development' });

    const declined = codeOf(wallet.signIn({ nonce: NONCE }));
    first.closed = true;
    vi.advanceTimersByTime(config.closedPollMs);
    const unknown = codeOf(
      wallet.sendCollectible({ contract: CONTRACT, to: RECIPIENT, tokenId: 7n }),
    );
    fromPopup(second, READY);
    await aTaskLater();
    fromPopup(second, { type: 'xipwallet:confirmed', id: requestIdOf(second) });
    second.closed = true;
    vi.advanceTimersByTime(config.closedPollMs);

    expect(await declined).toBe('declined');
    expect(await unknown).toBe('unknown');
  });

  it('rejects as blocked where the browser opens no pop-up, a nonce that fails left unreported', async () => {
    stubOpen();

    const code = codeOf(new XipWallet().signIn({ nonce: Promise.reject(new Error('no nonce')) }));

    expect(await code).toBe('blocked');
  });

  it("rejects as busy while another act's pop-up is open, bringing that one forward", async () => {
    const first = fakePopup();
    const second = fakePopup();
    const open = stubOpen(first, second);
    const wallet = new XipWallet({ environment: 'development' });

    const signingIn = wallet.signIn({ nonce: NONCE });
    const busy = codeOf(wallet.sendCollectible({ contract: CONTRACT, to: RECIPIENT, tokenId: 7n }));
    expect(await busy).toBe('busy');
    expect(first.focus).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledOnce();
    await answer(first, { type: 'xipwallet:result', result: { address: ADDRESS, token: TOKEN } });
    await expect(signingIn).resolves.toEqual({ address: ADDRESS, token: TOKEN });
    const next = codeOf(wallet.signIn({ nonce: NONCE }));
    await answer(second, { type: 'xipwallet:error', code: 'declined' });

    expect(open).toHaveBeenCalledTimes(2);
    expect(await next).toBe('declined');
  });

  it('rejects as refused where a promise the partner passed rejects, with its error as the cause, the pop-up closed at once', async () => {
    const popup = fakePopup();
    stubOpen(popup);
    const cause = new Error('no nonce');

    const error = await new XipWallet({ environment: 'development' })
      .signIn({ nonce: Promise.reject(cause) })
      .catch((rejection: unknown) => rejection);

    expect(error).toBeInstanceOf(XipWalletError);
    expect(error).toMatchObject({ code: 'refused', cause });
    expect(popup.closed).toBe(true);
    expect(popup.posted).toEqual([]);
  });

  it("posts a request whose id is a version 4 UUID where the page has no randomUUID, as one that isn't a secure context has none, and settles with the act's result", async () => {
    stubInsecureCrypto();
    const popup = fakePopup();
    stubOpen(popup);

    const signingIn = new XipWallet({ environment: 'development' }).signIn({ nonce: NONCE });
    fromPopup(popup, READY);
    await aTaskLater();
    fromPopup(popup, {
      type: 'xipwallet:result',
      id: requestIdOf(popup),
      result: { address: ADDRESS, token: TOKEN },
    });

    expect('randomUUID' in crypto).toBe(false);
    expect(requestIdOf(popup)).toMatch(UUID_V4);
    await expect(signingIn).resolves.toEqual({ address: ADDRESS, token: TOKEN });
    expect(popup.closed).toBe(true);
  });

  it('rejects as a XipWalletError where such a page has the person close the pop-up or gives a nonce that fails, and never holds the next act busy', async () => {
    stubInsecureCrypto();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const first = fakePopup();
    const second = fakePopup();
    stubOpen(first, second);
    const wallet = new XipWallet({ environment: 'development' });
    const cause = new Error('no nonce');

    const declined = codeOf(wallet.signIn({ nonce: NONCE }));
    first.closed = true;
    vi.advanceTimersByTime(config.closedPollMs);
    const refused = await wallet
      .signIn({ nonce: Promise.reject(cause) })
      .catch((rejection: unknown) => rejection);

    expect(await declined).toBe('declined');
    expect(refused).toBeInstanceOf(XipWalletError);
    expect(refused).toMatchObject({ code: 'refused', cause });
    expect(second.closed).toBe(true);
  });

  it('rejects as refused where the browser cannot post the request, with its error as the cause, the pop-up closed, and never holds the next act busy', async () => {
    const first = fakePopup();
    const second = fakePopup();
    const open = stubOpen(first, second);
    const wallet = new XipWallet({ environment: 'development' });
    const cause = new DOMException('The request could not be cloned.', 'DataCloneError');
    first.postMessage = () => {
      throw cause;
    };

    const signingIn = wallet.signIn({ nonce: NONCE });
    fromPopup(first, READY);
    const error = await signingIn.catch((rejection: unknown) => rejection);
    const next = wallet.signIn({ nonce: NONCE });
    await answer(second, { type: 'xipwallet:result', result: { address: ADDRESS, token: TOKEN } });

    expect(error).toBeInstanceOf(XipWalletError);
    expect(error).toMatchObject({ code: 'refused', cause });
    expect(first.closed).toBe(true);
    expect(open).toHaveBeenCalledTimes(2);
    await expect(next).resolves.toEqual({ address: ADDRESS, token: TOKEN });
  });
});
