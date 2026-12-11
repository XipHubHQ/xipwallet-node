/**
 * The generator's client keeps no doc comment, so an editor shows this package's own lines alone:
 * each one is dropped from the files in the folder given, and one left in any other place fails the
 * generation.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// A doc comment on lines of its own. The match ends at that comment's own end or not at all, so it
// never takes code with it.
const HINT = /^[ \t]*\/\*\*(?!\/)(?:(?!\*\/)[\s\S])*\*\/[ \t]*\n/gm;

const client = process.argv[2];
const left = [];
for (const name of readdirSync(client, { recursive: true })) {
  if (!name.endsWith('.ts')) continue;
  const file = join(client, name);
  const text = readFileSync(file, 'utf8').replace(HINT, '');
  writeFileSync(file, text);
  if (text.includes('/**')) left.push(name);
}
if (left.length > 0) {
  console.error(`A doc comment is left in the generated client: ${left.sort().join(', ')}`);
  process.exitCode = 1;
}
