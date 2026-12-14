import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const expectedCommands = [
  'new', 'status', 'step', 'preview', 'preview-batch', 'play-turn',
  'save-checkpoint', 'list-checkpoints', 'load-checkpoint', 'query', 'artifact', 'board-image',
].sort();

assert.equal(report.ok, true, 'Player smoke failed');
// Compare sorted arrays so that order is immaterial but duplicates still fail.
assert.deepEqual(report.commands.sort(), expectedCommands, 'Unexpected Player smoke commands');
assert.deepEqual(report.seeds.map(({ seed }) => seed).sort(), [1, 7], 'Expected smoke seeds 1 and 7');
assert.equal(report.replayMatched, true, 'Player smoke replay mismatch');
