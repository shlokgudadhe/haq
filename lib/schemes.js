import { readFileSync } from 'node:fs';

// The server reads its own copy, so a caller cannot slip in made-up scheme facts.
let cache;
export function loadSchemes() {
  cache ??= JSON.parse(readFileSync(new URL('../public/data/schemes.json', import.meta.url), 'utf8')).schemes;
  return cache;
}
