import test from 'node:test';
import assert from 'node:assert/strict';
import { evidenceUrl, normalizedClaim, normalizedUrlKey, selectEvidence } from '../src/evidence.js';
import { describeChange } from '../src/evidence-panel.js';

function makeSession(overrides = {}) {
  return {
    isSample: false,
    usedEvidenceReceipts: new Set(),
    evidenceSequence: 1,
    ...overrides,
  };
}

test('evidenceUrl validates http(s) URLs and rejects credentials or other schemes', () => {
  assert.equal(evidenceUrl('https://science.nasa.gov/sun/facts/')?.href, 'https://science.nasa.gov/sun/facts/');
  assert.equal(evidenceUrl('javascript:alert(1)'), null);
  assert.equal(evidenceUrl('https://user:pass@example.com/a'), null);
  assert.equal(evidenceUrl('not a url'), null);
});

test('normalizedUrlKey ignores fragments, tracking params, and trailing slashes', () => {
  const a = normalizedUrlKey(new URL('https://science.nasa.gov/sun/facts/'));
  const b = normalizedUrlKey(new URL('https://science.nasa.gov/sun/facts#overview'));
  const c = normalizedUrlKey(new URL('https://science.nasa.gov/sun/facts/?utm_source=verity&fbclid=123'));
  assert.equal(a, 'https://science.nasa.gov/sun/facts');
  assert.equal(b, a);
  assert.equal(c, a);
  assert.equal(normalizedUrlKey(new URL('https://example.com/')), 'https://example.com/');
});

test('selectEvidence matches cited results beyond the first 5 search results', () => {
  const session = makeSession();
  const results = Array.from({ length: 8 }, (_, index) => ({
    url: `https://example.com/article-${index + 1}`,
    title: `Article ${index + 1}`,
    content: `Excerpt ${index + 1}`,
  }));
  const check = {
    claim: 'Mars has two moons.',
    evidence_receipt: 'receipt-1',
    evidence_claim: 'Mars has two moons.',
    evidence_results: results,
  };
  const cited = [new URL('https://example.com/article-7/')];

  const matched = selectEvidence(session, check, cited);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].url, 'https://example.com/article-7');
  assert.equal(session.usedEvidenceReceipts.has('receipt-1'), true);
});

test('selectEvidence matches normalized URLs and preserves tool URL', () => {
  const session = makeSession();
  const check = {
    claim: 'The Sun is a star.',
    evidence_receipt: 'receipt-2',
    evidence_claim: 'The Sun is a star.',
    evidence_results: [{
      url: 'https://science.nasa.gov/sun/facts/',
      title: 'Sun Facts',
      content: 'The Sun is a G2 V star.',
    }],
  };
  const cited = [new URL('https://science.nasa.gov/sun/facts?utm_medium=social#facts')];

  const matched = selectEvidence(session, check, cited);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].url, 'https://science.nasa.gov/sun/facts/');
});

test('selectEvidence does not burn receipt when no cited URLs match, and blocks replay once matched', () => {
  const session = makeSession();
  const check = {
    claim: 'Jupiter is the largest planet.',
    evidence_receipt: 'receipt-3',
    evidence_claim: 'Jupiter is the largest planet.',
    evidence_results: [{
      url: 'https://science.nasa.gov/jupiter/jupiter-facts/',
      title: 'Jupiter Facts',
      content: 'Largest planet.',
    }],
  };

  assert.deepEqual(selectEvidence(session, check, [new URL('https://unrelated.example/page')]), []);
  assert.equal(session.usedEvidenceReceipts.has('receipt-3'), false);

  const first = selectEvidence(session, check, [new URL('https://science.nasa.gov/jupiter/jupiter-facts/')]);
  assert.equal(first.length, 1);
  assert.equal(session.usedEvidenceReceipts.has('receipt-3'), true);

  // Replay with the same receipt is rejected.
  assert.deepEqual(selectEvidence(session, check, [new URL('https://science.nasa.gov/jupiter/jupiter-facts/')]), []);
});

test('selectEvidence enforces minimumSequence for rechecks and claim matching', () => {
  const session = makeSession({ evidenceSequence: 2 });
  const check = {
    claim: 'Paris is the capital of France.',
    evidence_receipt: 'receipt-4',
    evidence_claim: 'Paris is the capital of France.',
    evidence_results: [{ url: 'https://en.wikipedia.org/wiki/Paris', title: 'Paris', content: 'Capital of France.' }],
  };
  const cited = [new URL('https://en.wikipedia.org/wiki/Paris')];

  assert.deepEqual(selectEvidence(session, check, cited, 2), []);
  assert.equal(selectEvidence(session, check, cited, 1).length, 1);
  assert.equal(normalizedClaim('  Paris   is\tcapital '), 'Paris is capital');
});

test('describeChange summarizes verdict and source updates', () => {
  const prev = { verdict: 'Unverified', sources: [] };
  const next = { verdict: 'True', sources: [new URL('https://science.nasa.gov/sun/facts/')] };
  assert.equal(describeChange(prev, next), 'Verdict changed from Unverified to True. Sources: 1 added.');
  assert.equal(
    describeChange(next, { verdict: 'Unverified', sources: [] }),
    'No new conclusion. Previous results are still shown.',
  );
  assert.equal(
    describeChange(next, { verdict: 'True', sources: [new URL('https://science.nasa.gov/sun/facts/')] }),
    'Verdict stayed True. The sources stayed the same.',
  );
});
