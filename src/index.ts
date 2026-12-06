/**
 * `@xiphub/xipwallet-sdk`: XipWallet on a partner's page (XIPWALLET-158), as its README gives it. The
 * client and its acts, their options and results, the error each act rejects with and its codes;
 * and the messages the SDK and XipWallet's pop-up exchange, and where the pop-up opens, which the
 * app's act page reads by the same types and serves at the same path.
 */
export {
  XipWallet,
  type CollectibleOptions,
  type Environment,
  type SignInOptions,
  type XipWalletOptions,
} from './lib/xipwallet.js';
export { XipWalletError, type XipWalletErrorCode } from './lib/xipwallet-error.js';
export { ACT_PATH } from './lib/protocol.js';
export type {
  ActArguments,
  ActErrorCode,
  CollectibleArguments,
  CollectibleResult,
  ConfirmedMessage,
  ErrorMessage,
  FrameMessage,
  ReadyMessage,
  RequestMessage,
  ResultMessage,
  SignInArguments,
  SignInResult,
} from './lib/protocol.js';
