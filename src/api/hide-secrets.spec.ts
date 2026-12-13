// @vitest-environment node
/**
 * What a payment's answer shows when Node prints it: its token or signature on none of the printing
 * paths, `console.log`, `console.log` with `%o`, `console.dir`, `console.table` over one answer and
 * over a list, `util.inspect`, `util.inspect` with `showHidden` and an assertion's message, and the
 * rest of the answer on each, a nested answer's too; and what stays whole: the member as read by
 * its name, and the answer's JSON, in its order. A spread, `Object.keys` and a copy leave the
 * member out. Only a print that gives both `showHidden` and `customInspect: false`, one that
 * names the member as a column, as `console.table(answers, ['token'])` does, or one that prints
 * the answer's JSON, as `%j` does, shows it. A structure that refers to itself is walked once, and
 * a secret that is no member of its own, a class's getter, is left as it is. Where a call's own
 * response transformer returns the answer it was given, in a Map, a Set, a resolved Promise, a
 * symbol-keyed member, a member that is not enumerable, behind a getter, or as a prototype, or a
 * copy of it in a Map's key or value, a Set, a symbol-keyed member or a member that is not
 * enumerable, the secret is on no printing path and a read gives it; no getter runs, an enumerable
 * one or not; a Map or a Set is read by its own methods, never a subclass's, and a Proxy over one,
 * or an object that only has its prototype, by its own members; and an answer sealed or closed to
 * extension fails whole, before any change, as a frozen one does. The getter stands for a class's
 * getter over a private field, which the SDK's compile has no helper for. Outside the line, and
 * held by no case: a copy in a Promise's value, behind a prototype or in a getter's value, a
 * private field, a closure, and a secret the transformer reads out by its name into a shape of its
 * own.
 */
import { deepStrictEqual } from 'node:assert';
import { Console } from 'node:console';
import { Writable } from 'node:stream';
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { hideSecrets, hideSecretsAfter } from './hide-secrets.js';

const CARD = { id: 'example-1', object: 'card_payment', token: 'example-token', proof: null };
const LINK = { id: 'example-2', object: 'link_payment', token: 'example-token', status: 'pending' };
const X402 = { id: 'example-3', object: 'x402_payment', payment_signature: 'example-signature' };

/** Each payment's answer, its secret's member and the secret it holds. */
const PAYMENTS = [
  ['card', CARD, 'token', 'example-token'],
  ['link', LINK, 'token', 'example-token'],
  ['x402', X402, 'payment_signature', 'example-signature'],
] as const;

/** `answer` as the client hands it back, hidden. */
async function marked<T>(answer: T): Promise<T> {
  const copy = structuredClone(answer);
  await hideSecrets(copy);
  return copy;
}

/** What `show` prints on a `console` of Node's own class that writes to text. */
function printedBy(show: (out: Console) => void): string {
  let text = '';
  const stream = new Writable({
    write(chunk: Buffer | string, _encoding, done) {
      text += String(chunk);
      done();
    },
  });
  show(new Console({ stdout: stream, stderr: stream }));
  return text;
}

/** The message of the assertion that `answer` equals nothing, which prints the answer. */
function assertionPrinting(answer: object): string {
  try {
    deepStrictEqual(answer, {});
  } catch (error) {
    if (error instanceof Error) return error.message;
  }
  return '';
}

/** Each of Node's printing paths, by what it prints for an answer. */
const PATHS: ReadonlyArray<readonly [string, (answer: object) => string]> = [
  ['console.log', (answer) => printedBy((out) => out.log(answer))],
  [
    'console.log with %o, which lists hidden members',
    (answer) => printedBy((out) => out.log('paid: %o', answer)),
  ],
  ['util.inspect', (answer) => inspect(answer)],
  ['util.inspect with showHidden', (answer) => inspect(answer, { showHidden: true })],
  ['console.dir to any depth', (answer) => printedBy((out) => out.dir(answer, { depth: null }))],
  ['console.table over one answer', (answer) => printedBy((out) => out.table(answer))],
  [
    'console.table over a list of answers',
    (answer) => printedBy((out) => out.table([answer, answer])),
  ],
  ["an assertion's message", assertionPrinting],
];

/** Each path but `console.table`, which lists a Map's and a Set's members its own way. */
const SHAPE_PATHS = PATHS.filter(([path]) => !path.startsWith('console.table'));

/** What a call's own transformer returns, and the payment, inside it or behind it, that holds the secret. */
interface Handback {
  readonly returned: object;
  readonly payment: object;
}

/** A shape that holds the answer the transformer was given, by reference. */
function holdingAnswer(wrap: (answer: object) => object): (answer: object) => Handback {
  return (answer) => ({ returned: wrap(answer), payment: answer });
}

/** A shape that holds a copy of the answer, made as the transformer runs, with its secret whole. */
function holdingCopy(wrap: (copy: object) => object): (answer: object) => Handback {
  return (answer) => {
    const copy = { ...answer };
    return { returned: wrap(copy), payment: copy };
  };
}

/** Where a call's own transformer may put the answer it was given, or a copy of it, in what it returns. */
const SHAPES: ReadonlyArray<readonly [string, (answer: object) => Handback]> = [
  ['holds the answer in a Map', holdingAnswer((answer) => new Map([['payment', answer]]))],
  ['holds the answer in a Set', holdingAnswer((answer) => new Set([answer]))],
  [
    'holds the answer in a resolved Promise',
    holdingAnswer((answer) => ({ payment: Promise.resolve(answer) })),
  ],
  [
    'holds the answer in a symbol-keyed member',
    holdingAnswer((answer) => ({ [Symbol('payment')]: answer })),
  ],
  [
    'holds the answer in a member that is not enumerable',
    holdingAnswer((answer) => Object.defineProperty({}, 'payment', { value: answer })),
  ],
  [
    'holds the answer behind a getter',
    holdingAnswer((answer) => Object.defineProperty({}, 'payment', { get: () => answer })),
  ],
  ['has the answer as its prototype', holdingAnswer((answer) => Object.create(answer))],
  [
    "holds a copy of the answer in a Map's value",
    holdingCopy((copy) => new Map([['payment', copy]])),
  ],
  [
    "holds a copy of the answer as a Map's key",
    holdingCopy((copy) => new Map([[copy, 'payment']])),
  ],
  ['holds a copy of the answer in a Set', holdingCopy((copy) => new Set([copy]))],
  [
    'holds a copy of the answer in a symbol-keyed member',
    holdingCopy((copy) => ({ [Symbol('payment')]: copy })),
  ],
  [
    'holds a copy of the answer in a member that is not enumerable',
    holdingCopy((copy) => Object.defineProperty({}, 'payment', { value: copy })),
  ],
];

/** What `instanceof` takes for a Map or a Set, though the type's own methods throw on it, holding a copy as a member of its own. */
const IMPOSTORS: ReadonlyArray<readonly [string, (copy: object) => object]> = [
  [
    'a Proxy over a Map',
    (copy) => new Proxy(Object.assign(new Map<string, object>(), { payment: copy }), {}),
  ],
  [
    'a Proxy over a Set',
    (copy) => new Proxy(Object.assign(new Set<object>(), { payment: copy }), {}),
  ],
  [
    "an object that only has a Map's prototype",
    (copy) => Object.assign(Object.create(Map.prototype), { payment: copy }),
  ],
];

/** Each way an answer can refuse the hiding: no member of it can change, or none can be added. */
const CLOSINGS: ReadonlyArray<readonly [string, (answer: object) => void]> = [
  [
    'frozen',
    (answer) => {
      Object.freeze(answer);
    },
  ],
  [
    'sealed',
    (answer) => {
      Object.seal(answer);
    },
  ],
  [
    'closed to extension',
    (answer) => {
      Object.preventExtensions(answer);
    },
  ],
];

describe('hideSecrets', () => {
  it.each(PAYMENTS)(
    "prints a %s payment's secret on no path, and the rest of the answer on each",
    async (_kind, answer, _member, secret) => {
      const hidden = await marked(answer);

      for (const [path, print] of PATHS) {
        const printed = print(hidden);
        expect(printed, path).toContain(answer.id);
        expect(printed, path).not.toContain(secret);
      }
    },
  );

  it.each(PAYMENTS)(
    "leaves a %s payment's secret out of what lists hidden members, member and all",
    async (_kind, answer, member) => {
      const hidden = await marked(answer);

      expect(inspect(hidden, { showHidden: true })).toBe(
        inspect({ ...hidden }, { showHidden: true }),
      );
      expect(inspect(hidden, { showHidden: true })).not.toContain(member);
      expect(printedBy((out) => out.log('paid: %o', hidden))).not.toContain(member);
    },
  );

  it.each(PAYMENTS)(
    "shows a %s payment's secret only where a print lists hidden members and takes no printer",
    async (_kind, answer, member, secret) => {
      const hidden = await marked(answer);

      const printed = inspect(hidden, { showHidden: true, customInspect: false });

      expect(printed).toContain(`[${member}]: '${secret}'`);
      expect(inspect(hidden, { customInspect: false })).not.toContain(secret);
    },
  );

  it.each(PAYMENTS)(
    "keeps a %s payment's secret whole in a read by its name and in JSON, in its order",
    async (_kind, answer, member, secret) => {
      const hidden = await marked(answer);

      expect(Reflect.get(hidden, member)).toBe(secret);
      expect(JSON.stringify(hidden)).toBe(JSON.stringify(answer));
    },
  );

  it.each(PAYMENTS)(
    "leaves a %s payment's secret out of a spread, of its keys and of a copy",
    async (_kind, answer, member) => {
      const hidden = await marked(answer);
      const members = Object.keys(answer).filter((name) => name !== member);

      expect(Object.keys({ ...hidden })).toStrictEqual(members);
      expect(Object.keys(hidden)).toStrictEqual(members);
      expect(Object.keys(structuredClone(hidden))).toStrictEqual(members);
    },
  );

  it('prints a secret that is not held as it is, and keeps it in a spread', async () => {
    const hidden = await marked({ ...CARD, token: null });

    expect(inspect(hidden)).toContain('token: null');
    expect(Object.keys({ ...hidden })).toContain('token');
    expect(JSON.stringify(hidden)).toBe(JSON.stringify({ ...CARD, token: null }));
  });

  it('hides each payment in a list or inside another answer, and keeps each in JSON', async () => {
    const answer = { data: [CARD, X402], has_more: false };
    const hidden = await marked(answer);

    for (const [path, print] of PATHS) {
      expect(print(hidden), path).not.toContain('example-token');
      expect(print(hidden), path).not.toContain('example-signature');
    }
    expect(JSON.stringify(hidden)).toBe(JSON.stringify(answer));
  });

  it('hides a payment in a structure that refers to itself, and ends', async () => {
    const answer: { payment: typeof CARD; self?: unknown } = { payment: { ...CARD } };
    answer.self = answer;

    const hidden = await marked(answer);

    expect(inspect(hidden)).toContain(CARD.id);
    expect(inspect(hidden)).not.toContain(CARD.token);
    expect(Reflect.get(hidden.payment, 'token')).toBe(CARD.token);
  });

  it("leaves a secret that is a class's getter, not the answer's own member, as it is", async () => {
    class Payment {
      readonly id = 'example-1';
      readonly object = 'card_payment';
      readonly held = 'example-token';
      get token(): string {
        return this.held;
      }
    }
    const answer = new Payment();

    await hideSecrets(answer);

    expect(Reflect.get(answer, 'token')).toBe('example-token');
    expect(Object.getOwnPropertyNames(answer)).toStrictEqual(['id', 'object', 'held']);
  });

  it.each(SHAPES)(
    "keeps a card payment's token out of every print, and gives it by its name, where a call's own transformer %s",
    async (_shape, shape) => {
      const answer = structuredClone(CARD);
      const { returned, payment } = shape(answer);

      await hideSecretsAfter(() => Promise.resolve(returned))(answer);

      for (const [path, print] of SHAPE_PATHS) {
        expect(print(returned), path).not.toContain(CARD.token);
        expect(print(payment), path).not.toContain(CARD.token);
      }
      expect(Object.keys({ ...payment })).not.toContain('token');
      expect(Reflect.get(payment, 'token')).toBe(CARD.token);
      expect(JSON.stringify(payment)).toBe(JSON.stringify(CARD));
    },
  );

  it.each([
    ['is not enumerable', false],
    ['is enumerable', true],
  ] as const)(
    'runs no getter that %s, and hides the answer it was given',
    async (_kind, enumerable) => {
      let reads = 0;
      const answer = structuredClone(CARD);
      const returned = Object.defineProperty({}, 'payment', {
        enumerable,
        get: () => {
          reads += 1;
          return answer;
        },
      });

      await hideSecretsAfter(() => Promise.resolve(returned))(answer);

      expect(reads).toBe(0);
      expect(Object.keys({ ...answer })).not.toContain('token');
    },
  );

  it.each(IMPOSTORS)(
    'reads %s by its own members, hides the copy it holds, and the call goes on',
    async (_shape, wrap) => {
      const answer = structuredClone(CARD);
      const copy = { ...answer };
      const returned = wrap(copy);

      await expect(hideSecretsAfter(() => Promise.resolve(returned))(answer)).resolves.toBe(
        returned,
      );

      expect(inspect(copy)).not.toContain(CARD.token);
      expect(Object.keys({ ...copy })).not.toContain('token');
      expect(Reflect.get(copy, 'token')).toBe(CARD.token);
      expect(Object.keys({ ...answer })).not.toContain('token');
    },
  );

  it.each(CLOSINGS)(
    "fails whole, with the runtime's TypeError and no change, where the answer it was given is %s",
    async (_state, close) => {
      const answer = structuredClone(CARD);
      close(answer);

      await expect(
        hideSecretsAfter((data) => Promise.resolve(data))(answer),
      ).rejects.toHaveProperty('name', 'TypeError');

      expect(Object.keys(answer)).toContain('token');
      expect(Object.getOwnPropertyNames(answer)).not.toContain('toJSON');
      expect(Object.getOwnPropertySymbols(answer)).toHaveLength(0);
    },
  );

  it("reads a Map by its own methods, never a subclass's", async () => {
    class Counted extends Map<string, object> {
      calls = 0;
      override forEach(): void {
        this.calls += 1;
      }
    }
    const answer = structuredClone(CARD);
    const copy = { ...answer };
    const returned = new Counted([['payment', copy]]);

    await hideSecretsAfter(() => Promise.resolve(returned))(answer);

    expect(returned.calls).toBe(0);
    expect(Object.keys({ ...copy })).not.toContain('token');
  });

  it('prints an answer with no secret as it is', async () => {
    const wallet = { address: null, chains: [{ id: 'base', name: 'Base' }] };

    expect(inspect(await marked(wallet))).toBe(inspect(wallet));
    expect(JSON.stringify(await marked(wallet))).toBe(JSON.stringify(wallet));
  });

  it('hands back what it was given, and nothing that is not an object changes', async () => {
    const answer = { ...CARD };

    expect(await hideSecrets(answer)).toBe(answer);
    expect(await hideSecrets('text')).toBe('text');
    expect(await hideSecrets(null)).toBeNull();
    expect(await hideSecrets(7)).toBe(7);
  });
});
