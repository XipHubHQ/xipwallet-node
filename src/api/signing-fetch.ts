/**
 * The `fetch` that carries a developer's API key: it adds `authorization` to a request for `origin`
 * that carries none, and to no other. The generated client lays a call's own options over its
 * configuration, so a call that names another `baseUrl` is still sent by this `fetch`: such a
 * request, and one whose address doesn't parse, goes on as it came. A call that names its own
 * credential, as its `auth` or an `Authorization` header, which the client puts on the request, is
 * sent with it, and the key stays out. The key is set on a copy, never on the request the client
 * built, which a call's result hands back.
 */
export function signingFetch(
  origin: string,
  authorization: string,
  base: typeof fetch,
): typeof fetch {
  return (input, init) => {
    if (!isForOrigin(input, origin)) return base(input, init);
    const request = new Request(input, init);
    if (!request.headers.has('Authorization')) request.headers.set('Authorization', authorization);
    return base(request);
  };
}

/** Whether `input`'s address is one of `origin`'s: not where the address doesn't parse. */
function isForOrigin(input: RequestInfo | URL, origin: string): boolean {
  try {
    return new URL(input instanceof Request ? input.url : input).origin === origin;
  } catch {
    return false;
  }
}
