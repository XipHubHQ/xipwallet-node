// @vitest-environment node
/**
 * What a payment's answer shows when it is printed: its token or signature as `*`, and nowhere else
 * changed; and what stays whole: the member as read, and the answer's JSON.
 */
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { hideSecrets } from './hide-secrets.js';

const CARD = { id: 'example-1', object: 'card_payment', token: 'example-token', proof: null };
const LINK = { id: 'example-2', object: 'link_payment', token: 'example-token', status: 'pending' };
const X402 = { id: 'example-3', object: 'x402_payment', payment_signature: 'example-signature' };

/** `answer` as the client hands it back, marked. */
async function marked<T>(answer: T): Promise<T> {
  const copy = structuredClone(answer);
  await hideSecrets(copy);
  return copy;
}

describe('hideSecrets', () => {
  it.each([
    ['card', CARD, 'example-token'],
    ['link', LINK, 'example-token'],
    ['x402', X402, 'example-signature'],
  ])("prints a %s payment's secret as * and the rest as it is", async (_kind, answer, secret) => {
    const shown = inspect(await marked(answer));

    expect(shown).not.toContain(secret);
    expect(shown).toContain("'*'");
    expect(shown).toContain(answer.id);
  });

  it.each([
    ['card', CARD, 'token'],
    ['link', LINK, 'token'],
    ['x402', X402, 'payment_signature'],
  ])(
    "keeps a %s payment's secret whole in a read, in JSON and in a copy",
    async (_kind, answer, member) => {
      const got = await marked(answer);

      expect(Reflect.get(got, member)).toBe(Reflect.get(answer, member));
      expect(JSON.parse(JSON.stringify(got))).toStrictEqual(answer);
      expect(Object.keys(got)).toStrictEqual(Object.keys(answer));
      expect(structuredClone(got)).toStrictEqual(answer);
    },
  );

  it('prints a secret that is not held as it is', async () => {
    const shown = inspect(await marked({ ...CARD, token: null }));

    expect(shown).toContain('token: null');
    expect(shown).not.toContain("'*'");
  });

  it('prints each payment in a list or inside another answer', async () => {
    const shown = inspect(await marked({ data: [CARD, X402], has_more: false }));

    expect(shown).not.toContain('example-token');
    expect(shown).not.toContain('example-signature');
    expect(shown.match(/'\*'/g)).toHaveLength(2);
  });

  it('prints an answer with no secret as it is', async () => {
    const wallet = { address: null, chains: [{ id: 'base', name: 'Base' }] };

    expect(inspect(await marked(wallet))).toBe(inspect(wallet));
  });

  it('hands back what it was given, and nothing that is not an object changes', async () => {
    const answer = { ...CARD };

    expect(await hideSecrets(answer)).toBe(answer);
    expect(await hideSecrets('text')).toBe('text');
    expect(await hideSecrets(null)).toBeNull();
    expect(await hideSecrets(7)).toBe(7);
  });
});
