/**
 * What the pop-up and the partner's page that opened it say to each other, by `postMessage`
 * (XIPWALLET-158): the shapes the SDK posts and reads, which the app's act page (`/act`) holds its
 * own schemas to.
 *
 * 1. The pop-up, once it can take an act, posts `xipwallet:ready` to its opener, to any origin,
 *    since it doesn't know the opener's yet; it carries nothing.
 * 2. The SDK, reading a message only from the pop-up it opened and only from the app's origin,
 *    answers each ready with `xipwallet:request` to the app's origin: the act's id and its
 *    arguments.
 * 3. The pop-up, reading a request only from its opener, takes the opener's origin from the message
 *    itself, as the browser sets it, and answers that origin alone: `xipwallet:result` with the
 *    act's result, or `xipwallet:error` with a code; a send or an approval first posts
 *    `xipwallet:confirmed` once the person has confirmed it, so a pop-up closed after that may
 *    still have sent it.
 *
 * A collectible's token id travels as its decimal digits, so every message is JSON's.
 */

/** Where the pop-up opens, on the app's origin: the app's act page, which the app serves at it. */
export const ACT_PATH = '/act';

/** A sign-in's arguments: the partner's nonce. */
export interface SignInArguments {
  readonly act: 'signIn';
  readonly nonce: string;
}

/**
 * A collectible's send or approval: its contract, the address it goes to and its token id; and the
 * partner's server's signed request for it, a compact JWS, where the partner gives one
 * (XIPWALLET-173).
 */
export interface CollectibleArguments {
  readonly act: 'sendCollectible' | 'approveCollectible';
  readonly contract: string;
  readonly to: string;
  readonly tokenId: string;
  readonly request?: string;
}

/** An act and its arguments. */
export type ActArguments = SignInArguments | CollectibleArguments;

/** A sign-in's result: the person's wallet address, and the token XipWallet signed for the page. */
export interface SignInResult {
  readonly address: string;
  readonly token: string;
}

/** A send's or an approval's result: the transaction that carried it, once Base holds it. */
export interface CollectibleResult {
  readonly transactionHash: string;
}

/** Why the pop-up didn't take an act: the person said no, it refused it, or it failed. */
export type ActErrorCode = 'declined' | 'refused' | 'failed';

/** The pop-up's word that it can take an act. */
export interface ReadyMessage {
  readonly type: 'xipwallet:ready';
}

/** The SDK's request, answering each ready. */
export type RequestMessage = {
  readonly type: 'xipwallet:request';
  readonly id: string;
} & ActArguments;

/** The act's result. */
export interface ResultMessage {
  readonly type: 'xipwallet:result';
  readonly id: string;
  readonly result: SignInResult | CollectibleResult;
}

/** Why the act didn't go. */
export interface ErrorMessage {
  readonly type: 'xipwallet:error';
  readonly id: string;
  readonly code: ActErrorCode;
}

/** The person's confirmation of a send or an approval, before its result. */
export interface ConfirmedMessage {
  readonly type: 'xipwallet:confirmed';
  readonly id: string;
}

/** A message the pop-up posts. */
export type FrameMessage = ReadyMessage | ResultMessage | ErrorMessage | ConfirmedMessage;
