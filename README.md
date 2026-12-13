# XipWallet SDK

Opens XipWallet in a pop-up for each act a person takes with their wallet on your site: signing in,
and sending or approving a collectible. The person uses their passkey there, and your page gets the
act's result.

## Before you start

The pop-up answers only pages whose origin is registered as yours. Send us, through
[xipwallet.ai/contact](https://xipwallet.ai/contact) on For businesses:

- your site's name, as people know it;
- each origin your pages open XipWallet from, such as `https://example.com`, for production and for
  development, where one may be `http://localhost` with its port;
- each collectible contract the acts call: an ERC-721 contract's address on Base, and on Base
  Sepolia for development;
- the public half of the key your server signs each send and approval with (below): P-256, as a
  JWK with its `kid`.

Each act runs on Base. While you build, `environment: 'development'` opens XipWallet's development
app on Base Sepolia instead.

## Install

```sh
npm install @xiphub/xipwallet-sdk
```

It has no dependencies and carries its own types.

## Open an act from a click

```ts
import { XipWallet } from '@xiphub/xipwallet-sdk';

const xipwallet = new XipWallet(); // or new XipWallet({ environment: 'development' })
```

Call each act first in a click's handler, before any `await`: the pop-up opens at once, and a
browser blocks one that opens later. What an act needs from your server, such as a sign-in's nonce,
can be passed as a promise; if it rejects, the pop-up closes and the act rejects as `refused`, with
your error as its `cause`.

The pop-up opens on app.xipwallet.ai, or app.dev.xipwallet.ai in development; on a phone, as a tab
of its own. One act runs at a time. The pop-up closes once the act is done, and the act's promise
gives its result, or rejects with a `XipWalletError` (below).

The page that opens the pop-up keeps its link to it only where it sends no
`Cross-Origin-Opener-Policy`, or `same-origin-allow-popups`, never `same-origin`.

## Sign in

```ts
signInButton.addEventListener('click', async () => {
  const { address, token } = await xipwallet.signIn({
    nonce: fetch('/api/nonce').then((response) => response.text()),
  });
  await fetch('/api/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
});
```

The person signs in, or signs up if they're new: a new person makes their passkey, and a returning
person signs in to XipWallet only where they aren't already. They sign nothing. `address` is their
wallet's. A new person's wallet has its address at once and can hold collectibles from then; it's
made on the chain with their first act.

`token` is a JWT XipWallet signs by ES256, which your server checks against XipWallet's key set at
`https://xipwallet.ai/.well-known/jwks.json`. Its header's `typ` is `xipwallet-sign-in+jwt`, and
its `kid` names the key in the set. Its claims:

| Claim     | What it holds                                                    |
| --------- | ---------------------------------------------------------------- |
| `iss`     | `https://xipwallet.ai`, where the key set is                     |
| `aud`     | your page's origin, as registered, such as `https://example.com` |
| `nonce`   | your nonce                                                       |
| `address` | the person's wallet address, checksummed as EIP-55 writes it     |
| `iat`     | when XipWallet signed it, in seconds since the epoch             |
| `exp`     | five minutes after `iat`                                         |
| `jti`     | its own id                                                       |

The nonce is yours: 8 to 128 letters and digits, made by your server for one sign-in.

Check the token on your server with any JWT library: its signature against the key set, its `typ`,
`iss`, `aud` and `exp`, and that its `nonce` is one you made and haven't taken yet. jose's
`jwtVerify` checks all but the nonce:

```ts
import { createRemoteJWKSet, jwtVerify } from 'jose';

const ISSUER = 'https://xipwallet.ai';
const keys = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks.json`));

/** The person's wallet address where their sign-in holds, or null. */
export async function signedIn(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: ISSUER,
      audience: 'https://example.com',
      typ: 'xipwallet-sign-in+jwt',
      algorithms: ['ES256'],
    });
    if (typeof payload.nonce !== 'string' || !takeNonce(payload.nonce)) return null; // yours, once
    return typeof payload.address === 'string' ? payload.address : null;
  } catch {
    return null; // not XipWallet's, not for your page, expired, or XipWallet's key set couldn't be read
  }
}
```

In development, the issuer is `https://dev.xipwallet.ai`, with its key set at
`https://dev.xipwallet.ai/.well-known/jwks.json`.

## Send a collectible

```ts
const { transactionHash } = await xipwallet.sendCollectible({
  contract: collectibleAddress, // your registered ERC-721 contract
  to: recipientAddress,
  tokenId: 42n,
});
```

The person's wallet calls the contract's `safeTransferFrom(wallet, to, tokenId)`, the form with no
data. `transactionHash` is the transaction that carried it, once Base holds it.

## Approve a collectible

```ts
const { transactionHash } = await xipwallet.approveCollectible({
  contract: collectibleAddress,
  to: exchangeAddress, // the address allowed to move the token
  tokenId: 42n,
});
```

The person's wallet calls the contract's `approve(to, tokenId)`, for that one token.
`transactionHash` is as for a send.

The pop-up signs these two calls alone, on contracts registered as yours, for a token the person's
wallet holds.

## Sign each send and approval

Each send and approval carries your server's signed request for it: a JWS, ES256, signed with your
key's private half, its header naming the key's `kid`, of these claims:

| Claim      | What it holds                                                          |
| ---------- | ---------------------------------------------------------------------- |
| `address`  | the person's wallet address, as their sign-in gave it                  |
| `act`      | `sendCollectible` or `approveCollectible`                              |
| `chainId`  | `8453` on Base, or `84532` on Base Sepolia in development              |
| `contract` | the collectible's contract                                             |
| `to`       | the address it goes to, or that may move it                            |
| `tokenId`  | the token's id, in decimal digits                                      |
| `exp`      | when the request ends, in seconds since 1970, a few minutes out        |
| `jti`      | a one-time id, new for each act: 8 to 128 letters, digits, `_` and `-` |

With jose, your server signs one this way:

```ts
import { SignJWT } from 'jose';

const request = await new SignJWT({
  address, // the person's, from their sign-in
  act: 'sendCollectible',
  chainId: 8453,
  contract: collectibleAddress,
  to: recipientAddress,
  tokenId: '42',
})
  .setProtectedHeader({ alg: 'ES256', kid: 'your-key-id' })
  .setExpirationTime('5m')
  .setJti(crypto.randomUUID())
  .sign(privateKey);
```

A key service's signature in DER is turned into JWS's form first: `r` then `s`, 32 bytes each. Your
page passes the request as `request`, or a promise of it, such as your server's answer:

```ts
const { transactionHash } = await xipwallet.sendCollectible({
  contract: collectibleAddress,
  to: recipientAddress,
  tokenId: 42n,
  request: fetch('/api/xipwallet-request', { method: 'POST', body }).then((r) => r.text()),
});
```

In development, until your key is registered, a send or approval goes without one.

## Fees

On Base, the person pays no fee. Your monthly invoice counts the acts on Base that go through: a
person's first act, which makes their wallet, as "XipWallets made", and each act after it as "Acts
sponsored", each at a set price.

## When an act doesn't go

The act's promise rejects with a `XipWalletError`, whose `code` says why:

| `code`     | When                                                                                                                                                                                                                                                                                   | What your page does                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `blocked`  | The browser didn't open the pop-up.                                                                                                                                                                                                                                                    | Call the act before any `await` in a click's handler, and offer it again    |
| `busy`     | Another act's pop-up is open, and it's brought forward.                                                                                                                                                                                                                                | Wait for that act's result                                                  |
| `declined` | The person closed the pop-up, or said no, before the act went.                                                                                                                                                                                                                         | Nothing went: offer the act again                                           |
| `refused`  | XipWallet doesn't take the act: your page's origin or the contract isn't registered, an argument isn't in shape, your signed request doesn't hold, or the token isn't in the person's wallet; or XipWallet can't let the act go and doesn't say why; or a promise you passed rejected. | Check what you registered and what you passed                               |
| `failed`   | The act certainly didn't go: XipWallet couldn't carry it out, or, for a send or an approval, the contract's own call failed.                                                                                                                                                           | Offer it again later. If it fails again, check the contract and the address |
| `unknown`  | The pop-up closed after the person confirmed a send or an approval, before Base held it.                                                                                                                                                                                               | It may still land: read the chain, such as the token's owner                |

```ts
import { XipWalletError } from '@xiphub/xipwallet-sdk';

try {
  await xipwallet.sendCollectible({ contract: collectibleAddress, to: recipientAddress, tokenId });
} catch (error) {
  if (error instanceof XipWalletError && error.code === 'declined') return;
  throw error;
}
```

## Call XipWallet's API from your server

XipWallet's API reads a person's wallet and the limits they set, and pays within them. Call it from
your server: an API key never goes in a page.

[Make a key](https://developer.xipwallet.ai/console/) and set the limits it pays within.

```ts
import { XipWalletApi } from '@xiphub/xipwallet-sdk/api';

const xipwallet = new XipWalletApi({ apiKey: process.env.XIPWALLET_API_KEY ?? '' });
```

Give `environment: 'development'` to call XipWallet's development API.
[The quickstart](https://developer.xipwallet.ai/docs/guides/quickstart) says how to get a key there.

Every method of the API is a method of the client, named as the API's document names it. A call
that gives its own `auth` is sent with it, in place of your key.

### Read

```ts
const { data, error } = await xipwallet.getWallet();

if (error) throw new Error('The wallet could not be read.');

const address = data.address;
```

A method answers `{ data, error, request, response }`. `data` is the answer when the call went
through. `error` is the API's error when it didn't, and its `code` is the one to branch on:
`error.error.code`. Where something other than the API answers, `error` still has its shape: a 502,
503 or 504 takes the API's code for it, and any other answer `response_unrecognized`. Its
`request_id` is empty, and the status is `response.status`. When no answer comes, `error` is what
`fetch` threw. Give `throwOnError: true` to a call to have it throw the error instead.

### Pay

Each call that makes something takes an `Idempotency-Key` that you make: a new one for each payment.

```ts
const { data, error } = await xipwallet.createWalletPayment({
  headers: { 'Idempotency-Key': crypto.randomUUID() },
  body: {
    merchant: 'example.com',
    address: sellerAddress,
    coin: 'USDC',
    network: 'base',
    amount: { amount_minor: 1250, currency: 'USD' },
  },
});

if (error) throw new Error('The payment was not confirmed.');

if (data.object === 'approval_request') {
  // If data.status is 'pending', send the person to data.approval_url to approve this payment.
  // Once they have, make a new call with approval_request_id: data.id.
} else {
  // Read the payment with getWalletPayment until it's done or failed.
}
```

An amount is in cents. Send the same call again with the same `Idempotency-Key` within 24 hours,
and the API won't make it twice. After a success or a 500, it gives the same answer, with any token
or signature left out. After a refusal, it runs the call again. The SDK makes up none.

Printing a payment's answer leaves out its token or signature, and so does a spread of it: read it
by its name. JSON keeps it.

### Versions

Each request carries the version of the API this SDK was made for.

## Naming XipWallet and XipID

Your pages may name XipWallet and XipID only where a person signs in, or makes or uses their
wallet, such as on the button that opens the pop-up. Never in a "powered by" line.
