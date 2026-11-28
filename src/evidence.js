const maxSources = 5;
const maxSessionReceipts = 1000;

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

export function normalizedClaim(value) {
  return typeof value === 'string'
    ? value.normalize('NFC').trim().replace(/\s+/g, ' ')
    : '';
}

function evidenceSources(data, sample) {
  if (!Array.isArray(data)) return [];
  const urls = new Set();
  const sources = [];
  for (const [index, item] of data.slice(0, maxSources).entries()) {
    const url = evidenceUrl(item?.url)?.href;
    if (!url || urls.has(url)) continue;
    urls.add(url);
    const text = sample ? item.excerpt : item.content;
    sources.push({
      id: `source-${index + 1}`,
      url,
      title: boundedText(item.title, 240),
      excerpt: typeof text === 'string' ? text.trim().slice(0, 1400) : '',
    });
  }
  return sources;
}

export function selectEvidence(session, check, sourceUrls, minimumSequence) {
  const selected = new Set(sourceUrls.map(url => url.href));
  if (session.isSample) {
    return evidenceSources(check.sample_evidence, true).filter(source => selected.has(source.url));
  }
  const receipt = boundedText(check.evidence_receipt, 96);
  const query = normalizedClaim(boundedText(check.evidence_claim, 1200));
  if (!receipt || !query || query !== normalizedClaim(check.claim)
    || !Array.isArray(check.evidence_results)
    || session.usedEvidenceReceipts.has(receipt) || session.usedEvidenceReceipts.size >= maxSessionReceipts
    || (minimumSequence !== undefined && session.evidenceSequence <= minimumSequence)) return [];

  // The search tool assigns these three payload fields. The model only
  // chooses which URLs to cite from that already retrieved result.
  session.usedEvidenceReceipts.add(receipt);
  return evidenceSources(check.evidence_results, false).filter(source => selected.has(source.url));
}
