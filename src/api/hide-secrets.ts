/**
 * Printing a payment's answer hands out what pays: a card's or a link's token, an x402 payment's
 * signature. `hideSecrets` makes that member of each such answer one that Node's printing doesn't
 * reach, in two ways. It is not enumerable, so `console.log`, `console.dir`, `console.table`,
 * `util.inspect`, an assertion's message and an uncaught error's printout leave it out. And the
 * answer carries Node's own printer, `nodejs.util.inspect.custom`, which prints the answer's
 * members without it, so the printing that lists hidden members too, `%o` and `showHidden: true`,
 * leaves it out as well. Only a print that gives both `showHidden: true` and
 * `customInspect: false`, as `console.dir(answer, { showHidden: true })` does, one that names
 * the member, as `console.table(answers, ['token'])` does, or one that prints the answer's JSON,
 * as `%j` does, shows it. A read by its name gives it, and so does the answer's JSON, through a
 * `toJSON` that puts it back. A loop, a spread and a copy
 * leave it out as a print does. The answer is the same object the API sent, or the one a call's own
 * response transformer returned for it: its members are read as they were.
 *
 * A call's own response transformer runs first, on the answer whole, and then each payment answer
 * is hidden in two places: the answer as the API sent it, the very object the transformer was
 * given, in place, wherever the transformer put it; and each copy of it in what the transformer
 * returned, in the shapes the walk reads: an array's items, an object's own data members,
 * symbol-keyed and not enumerable ones included, a Map's keys and values, and a Set's values.
 * Anything else a transformer builds is its own, outside the line: a Promise's value, a prototype,
 * a getter's value, a private field, a closure, or a secret it reads out by its name into a shape
 * of its own. A transformer can always read the secret by its name, so no design reaches the
 * last. Outside too, since no transformer runs or this isn't the call's: a parse mode other than
 * JSON, and a call's own `client`. An answer that can't take the hiding, one frozen, sealed or
 * closed to extension, fails whole, before any change, with the runtime's `TypeError`, which the
 * call gives as its error.
 */

/** Node's name for the printer an object carries. */
const INSPECT = Symbol.for('nodejs.util.inspect.custom');

/** The member that holds the secret, by the `object` of each answer that has one. */
const SECRET_MEMBERS: ReadonlyMap<string, string> = new Map([
  ['card_payment', 'token'],
  ['link_payment', 'token'],
  ['x402_payment', 'payment_signature'],
]);

/** A response transformer, as the generated client takes one. */
export type ResponseTransformer = (data: unknown) => Promise<unknown>;

/** A response transformer: hides the secret of each payment answer in `data`, and changes nothing else. */
export function hideSecrets(data: unknown): Promise<unknown> {
  hide(data, new WeakSet());
  return Promise.resolve(data);
}

/**
 * `own`, a call's own response transformer, then the hiding of each payment answer: the answer as
 * the API sent it, which `own` was given, in place, and each copy of it in what `own` returned, in
 * the shapes the module's header lists. `own` runs once, on the answer as the API sent it, and what
 * it returns is the answer. Where the answer it was given is frozen, sealed or closed to extension,
 * the hiding throws the runtime's `TypeError` before it changes anything, and the call gives that
 * as its error. A call that gives none gets `hideSecrets` alone. What the header puts outside the
 * line stays outside.
 */
export function hideSecretsAfter(own: ResponseTransformer | undefined): ResponseTransformer {
  if (own === undefined) return hideSecrets;
  return async (data) => {
    const returned = await own(data);
    const seen = new WeakSet<object>();
    hide(data, seen);
    hide(returned, seen);
    return returned;
  };
}

/**
 * Hides each payment answer in `value` and in what it holds, each object once, so a structure that
 * refers to itself ends.
 */
function hide(value: unknown, seen: WeakSet<object>): void {
  if (!isRecord(value) || seen.has(value)) return;
  seen.add(value);
  hideSecretOf(value);
  heldBy(value).forEach((inner) => hide(inner, seen));
}

/**
 * Hides the secret of `value`, where it is a payment answer that holds one as a data member of its
 * own. The `toJSON` and the printer go on first and the secret last, so an answer that can't take
 * them, one sealed or closed to extension, as a frozen one, fails whole before any change.
 */
function hideSecretOf(value: Record<string, unknown>): void {
  const kind = dataMember(value, 'object');
  const member = typeof kind === 'string' ? SECRET_MEMBERS.get(kind) : undefined;
  if (member === undefined || !isHeld(dataMember(value, member))) return;
  Object.defineProperty(value, 'toJSON', { value: withSecrets, configurable: true });
  Object.defineProperty(value, INSPECT, { value: printedWithoutSecret, configurable: true });
  Object.defineProperty(value, member, { enumerable: false });
}

/**
 * What `value` holds, for the walk to follow: a Map's keys and values, a Set's values, and the
 * value of each own data member, symbol-keyed or not enumerable, read by its descriptor, so no
 * getter of the caller's runs: a getter's value is outside the line. A value is read as a Map or a
 * Set only where its type's own `size` getter answers for it, and then by the type's own methods,
 * never a subclass's; a Proxy over one is read by its own members, as any object is.
 */
function heldBy(value: object): unknown[] {
  const held: unknown[] = [];
  if (isMap(value)) {
    Map.prototype.forEach.call(value, (item, key) => {
      held.push(key, item);
    });
  }
  if (isSet(value)) {
    Set.prototype.forEach.call(value, (item) => {
      held.push(item);
    });
  }
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && 'value' in descriptor) held.push(descriptor.value);
  }
  return held;
}

/** The value of `value`'s own data member `name`, by its descriptor, never by a getter. */
function dataMember(value: object, name: string): unknown {
  return Object.getOwnPropertyDescriptor(value, name)?.value;
}

function isMap(value: object): value is Map<unknown, unknown> {
  return value instanceof Map && answersSize(Map.prototype, value);
}

function isSet(value: object): value is Set<unknown> {
  return value instanceof Set && answersSize(Set.prototype, value);
}

/**
 * Whether the `size` getter of `kind`, a Map's or a Set's prototype, answers for `value`: it does
 * only for an object of that type, never for a Proxy over one or an object that only has the
 * type's prototype, where `instanceof` says yes and the type's own methods throw. It is asked of
 * an object `instanceof` already names, so a plain answer never costs a thrown error.
 */
function answersSize(kind: object, value: object): boolean {
  const size = Object.getOwnPropertyDescriptor(kind, 'size')?.get;
  if (size === undefined) return false;
  try {
    size.call(value);
    return true;
  } catch {
    return false;
  }
}

type Inspect = (value: unknown, options?: object) => string;

/**
 * Node's printer for an answer with a hidden secret: the answer's enumerable members, which leave
 * the secret out, printed as Node prints any object, each nested answer through its own printer.
 */
function printedWithoutSecret(
  this: Record<string, unknown>,
  depth: number,
  options: object,
  inspect: Inspect,
): string {
  return inspect({ ...this }, { ...options, depth });
}

/** The answer's JSON: every member it holds, the hidden one in its place, in the order it was read. */
function withSecrets(this: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.getOwnPropertyNames(this)
      .filter((name) => name !== 'toJSON')
      .map((name): [string, unknown] => [name, this[name]]),
  );
}

/** Whether a secret member holds one: a payment answer gives `null` where none is held. */
function isHeld(secret: unknown): boolean {
  return secret !== null && secret !== undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
