import type { ActErrorCode } from './protocol.js';

/**
 * Why an act didn't go, as the README's table gives each code: the pop-up's own three, `declined`,
 * `refused` and `failed`; and the SDK's, `blocked` where the browser didn't open the pop-up, `busy`
 * where another act's pop-up is open, and `unknown` where the pop-up closed after the person
 * confirmed a send or an approval.
 */
export type XipWalletErrorCode = ActErrorCode | 'blocked' | 'busy' | 'unknown';

/** An act's rejection: its `code`, which is also its message, and its cause where one is known. */
export class XipWalletError extends Error {
  constructor(
    readonly code: XipWalletErrorCode,
    options?: ErrorOptions,
  ) {
    super(code, options);
    this.name = 'XipWalletError';
  }
}
