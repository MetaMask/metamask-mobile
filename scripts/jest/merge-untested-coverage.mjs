#!/usr/bin/env node
import fs from 'fs';

const [shardFinal, sideFinal, out] = process.argv.slice(2);
if (!shardFinal || !sideFinal || !out) {
  console.error(
    'usage: merge-untested.mjs <shard-coverage-final.json> <side-coverage-final.json> <out.json>',
  );
  process.exit(2);
}

const shard = JSON.parse(fs.readFileSync(shardFinal, 'utf8'));
const side = JSON.parse(fs.readFileSync(sideFinal, 'utf8'));

const merged = { ...shard };
let added = 0;
for (const [file, cov] of Object.entries(side)) {
  if (!(file in merged)) {
    merged[file] = cov;
    added += 1;
  }
}
fs.writeFileSync(out, JSON.stringify(merged));
console.log(
  JSON.stringify({
    shardFiles: Object.keys(shard).length,
    sideFiles: Object.keys(side).length,
    added,
    mergedFiles: Object.keys(merged).length,
  }),
);
