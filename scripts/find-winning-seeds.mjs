import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dealFromSeed, solveDeal } from '../public/src/engine/deck.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const deckPath = path.resolve(__dirname, '../public/src/engine/deck.js');

function findSeeds(drawCount, targetCount, startSeed) {
  const found = [];
  let candidate = startSeed;
  const t0 = Date.now();
  while (found.length < targetCount && candidate < startSeed + 50000) {
    const dealt = dealFromSeed(candidate);
    const res = solveDeal(dealt, {
      drawCount,
      maxNodes: drawCount === 1 ? 1800 : 3200,
      maxMs: drawCount === 1 ? 120 : 190,
    });
    if (res.solved) {
      found.push(candidate);
    }
    candidate += 7; // Stride avoids sequential similarity
  }
  const elapsed = Date.now() - t0;
  console.log(`Draw ${drawCount}: found ${found.length}/${targetCount} seeds in ${elapsed}ms`);
  return found;
}

const draw1Seeds = findSeeds(1, 40, 1001);
const draw3Seeds = findSeeds(3, 60, 50003);

if (draw1Seeds.length < 40 || draw3Seeds.length < 60) {
  console.error('Failed to find enough winning seeds');
  process.exit(1);
}

const formatArray = (arr) => {
  const lines = [];
  for (let i = 0; i < arr.length; i += 10) {
    lines.push('  ' + arr.slice(i, i + 10).join(', ') + ',');
  }
  return '[\n' + lines.join('\n') + '\n]';
};

let source = fs.readFileSync(deckPath, 'utf8');
source = source.replace(
  /export const VERIFIED_WINNING_SEEDS_DRAW_1 = \[[\s\S]*?\];/,
  `export const VERIFIED_WINNING_SEEDS_DRAW_1 = ${formatArray(draw1Seeds)};`
);
source = source.replace(
  /export const VERIFIED_WINNING_SEEDS_DRAW_3 = \[[\s\S]*?\];/,
  `export const VERIFIED_WINNING_SEEDS_DRAW_3 = ${formatArray(draw3Seeds)};`
);
fs.writeFileSync(deckPath, source, 'utf8');
console.log('Updated verified winning seeds in public/src/engine/deck.js');
