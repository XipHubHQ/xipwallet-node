/**
 * `@xiphub/xipwallet-sdk/api`: XipWallet's API from a server, as the package's README gives it. The
 * client, its options and each call's, and the shapes the API's OpenAPI document names. The client
 * under it is generated from that document before each build; this entry loads none of the pop-up's
 * code, and the package's main entry none of this.
 */
export { XipWalletApi, type XipWalletApiOptions } from './xipwallet-api.js';
export type { Options } from './client/sdk.gen.js';
export type * from './client/types.gen.js';
