// Joins the ordered source parts in src/parts/<name>/ into src/<name>.<ext>.
// Runs automatically before dev and build. The parts are plain text in sorted
// order; joined with no separator they reproduce the source file byte for byte.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const targets = { main: 'ts', shaders: 'ts', city: 'ts', style: 'css', traffic: 'ts', police: 'ts', race: 'ts', net: 'ts', alpine: 'ts', car: 'ts', wayfind: 'ts', render: 'ts' };

for (const [name, ext] of Object.entries(targets)) {
  const dir = join(root, 'src', 'parts', name);
  if (!existsSync(dir)) continue;
  const parts = readdirSync(dir).filter((f) => f.endsWith('.part')).sort();
  if (parts.length === 0) continue;
  const text = parts.map((f) => readFileSync(join(dir, f), 'utf8')).join('');
  writeFileSync(join(root, 'src', `${name}.${ext}`), text);
  console.log(`assemble: src/${name}.${ext} <- ${parts.length} parts`);
}
