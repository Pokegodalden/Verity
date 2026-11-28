const maxSources = 5;
const maxInputResults = 50;
const maxSessionReceipts = 1000;
const trackingParams = /^(?:utm_[^=]+|fbclid|gclid)$/i;

function boundedText(value, maxLength) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return text.length <= maxLength ? text : '';
}

export function evidenceUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\/[^/\s]/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function normalizedUrlKey(url) {
  const copy = new URL(url.href);
  copy.hash = '';
  for (const key of [...copy.searchParams.keys()]) {
    if (trackingParams.test(key)) copy.searchParams.delete(key);
  }
  if (copy.pathname.length > 1 && copy.pathname.endsWith('/')) {
    copy.pathname = copy.pathname.slice(0, -1);
  }
  return copy.href;
}

export function normalizedClaim(value) {
  return typeof value === 'string'
    ? value.normalize('NFC').trim().replace(/\s+/g, ' ')
    : '';
}

function evidenceSources(data, sample, selectedKeys) {
  if (!Array.isArray(data)) return [];
  const seenKeys = new Set();
  const sources = [];
  for (const [index, item] of data.slice(0, maxInputResults).entries()) {
    const parsed = evidenceUrl(item?.url);
    if (!parsed) continue;
    const key = normalizedUrlKey(parsed);
    if (seenKeys.has(key) || (selectedKeys && !selectedKeys.has(key))) continue;
    seenKeys.add(key);
    const text = sample ? item.excerpt : item.content;
    sources.push({
      id: `source-${index + 1}`,
      url: parsed.href,
      title: boundedText(item.title, 240),
      excerpt: typeof text === 'string' ? text.trim().slice(0, 1400) : '',
    });
    if (sources.length >= maxSources) break;
  }
  return sources;
}

export function selectEvidence(session, check, sourceUrls, minimumSequence) {
  const selectedKeys = new Set(sourceUrls.map(url => normalizedUrlKey(url)));
  if (session.isSample) {
    return evidenceSources(check.sample_evidence, true, selectedKeys);
  }
  const receipt = boundedText(check.evidence_receipt, 96);
  const query = normalizedClaim(boundedText(check.evidence_claim, 1200));
  if (!receipt || !query || query !== normalizedClaim(check.claim)
    || !Array.isArray(check.evidence_results)
    || session.usedEvidenceReceipts.has(receipt) || session.usedEvidenceReceipts.size >= maxSessionReceipts
    || (minimumSequence !== undefined && session.evidenceSequence <= minimumSequence)) return [];

  // The search tool assigns these three payload fields. The model only
  // chooses which URLs to cite from that already retrieved result.
  const matched = evidenceSources(check.evidence_results, false, selectedKeys);
  if (!matched.length) return [];
  session.usedEvidenceReceipts.add(receipt);
  return matched;
}
