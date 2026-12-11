/**
 * Printing a payment's answer hands out what pays: a card's or a link's token, an x402 payment's
 * signature. `hideSecrets` marks each such answer so that Node's own printing, `console.log` and
 * `util.inspect`, shows that member as `*`, or as it is where none is held. The answer is the
 * same object the API sent: its members are read as they were, and JSON keeps each whole, since
 * the mark is a member no loop, spread or JSON text reaches.
 */
const INSPECT = Symbol.for('nodejs.util.inspect.custom');

/** The member that holds the secret, by the `object` of each answer that has one. */
const SECRET_MEMBERS: ReadonlyMap<string, string> = new Map([
  ['card_payment', 'token'],
  ['link_payment', 'token'],
  ['x402_payment', 'payment_signature'],
]);

type Inspect = (value: unknown, options?: object) => string;

/** The client's response transformer: marks each payment answer in `data`, and changes nothing else. */
export function hideSecrets(data: unknown): Promise<unknown> {
  mark(data);
  return Promise.resolve(data);
}

function mark(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach((item) => mark(item));
    return;
  }
  if (!isRecord(value)) return;
  const kind = value['object'];
  const member = typeof kind === 'string' ? SECRET_MEMBERS.get(kind) : undefined;
  if (member !== undefined) {
    Object.defineProperty(value, INSPECT, { value: printerOf(member), configurable: true });
  }
  Object.values(value).forEach((inner) => mark(inner));
}

/** A printer for an answer whose `member` holds a secret: the answer's own copy, with it as `*`. */
function printerOf(member: string) {
  return function (
    this: Record<string, unknown>,
    depth: number,
    options: object,
    inspect: Inspect,
  ): string {
    const shown: Record<string, unknown> = { ...this };
    if (shown[member] !== null && shown[member] !== undefined) shown[member] = '*';
    return inspect(shown, { ...options, depth });
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
