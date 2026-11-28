import test from 'node:test';
import assert from 'node:assert/strict';
import { formatClaimText, formatRoomNotesMarkdown, verdictBucket } from '../src/notes.js';

test('verdictBucket normalizes known verdicts and groups others', () => {
  assert.equal(verdictBucket('True'), 'true');
  assert.equal(verdictBucket(' false '), 'false');
  assert.equal(verdictBucket('UNVERIFIED'), 'unverified');
  assert.equal(verdictBucket('Misleading'), 'other');
});

test('formatClaimText formats single claim for clipboard sharing', () => {
  const text = formatClaimText({
    claim: 'Mars has three moons.',
    verdict: 'False',
    revised: true,
    explanation: 'Mars has two known moons, Phobos and Deimos.',
    sources: [new URL('https://science.nasa.gov/mars/moons/')],
  });
  assert.equal(
    text,
    [
      'Claim: Mars has three moons.',
      'Verdict: False (Revised)',
      'Mars has two known moons, Phobos and Deimos.',
      'Sources: https://science.nasa.gov/mars/moons/',
    ].join('\n'),
  );
});

test('formatRoomNotesMarkdown generates structured markdown export', () => {
  const md = formatRoomNotesMarkdown([
    {
      claim: 'The Sun is a star.',
      speaker: 'Ari',
      timestamp: '00:00:00',
      verdict: 'True',
      confidence: 'high',
      explanation: 'The Sun is the star at the center of our solar system.',
      sources: [new URL('https://science.nasa.gov/sun/facts/')],
      revised: false,
    },
  ], { exportedAt: '2026-11-28T11:50:00.000Z', isSample: true });

  assert.match(md, /^# Verity Room Notes \(Sample\)/);
  assert.match(md, /Exported: 2026-11-28T11:50:00\.000Z/);
  assert.match(md, /Total checks: 1/);
  assert.match(md, /## The Sun is a star\./);
  assert.match(md, /- \*\*Verdict:\*\* True/);
  assert.match(md, /  - https:\/\/science\.nasa\.gov\/sun\/facts\//);
});
