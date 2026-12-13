/**
 * The `fetch` that reads each answer's body whole before it hands the answer back. The client's
 * own is made with it, for every request the client sends, whoever it goes to, and a call's own
 * `fetch` is given it too, where the call gives one. A body that can't be read, or that the call's
 * own signal aborts as it is read, is thrown from `fetch` as a request that got no answer is: the
 * call has no `response`, and `error` is what `fetch` threw. The answer handed back is the one
 * `base` gave, whose body the read leaves whole, since the read is of a clone.
 */
export function wholeAnswer(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const answer = await base(input, init);
    await answer.clone().arrayBuffer();
    return answer;
  };
}
