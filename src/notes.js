export function verdictBucket(verdict) {
  const normalized = typeof verdict === 'string' ? verdict.trim().toLowerCase() : '';
  if (normalized === 'true') return 'true';
  if (normalized === 'false') return 'false';
  if (normalized === 'unverified') return 'unverified';
  return 'other';
}

export function formatClaimText(entry) {
  const lines = [
    `Claim: ${entry.claim}`,
    `Verdict: ${entry.verdict}${entry.revised ? ' (Revised)' : ''}`,
    entry.explanation,
  ];
  if (entry.sources.length) {
    lines.push(`Sources: ${entry.sources.map(url => url.href).join(', ')}`);
  }
  return lines.join('\n');
}

export function formatRoomNotesMarkdown(entries, { exportedAt = new Date().toISOString(), isSample = false } = {}) {
  const heading = isSample ? '# Verity Room Notes (Sample)' : '# Verity Room Notes';
  const lines = [
    heading,
    '',
    `Exported: ${exportedAt}`,
    `Total checks: ${entries.length}`,
    '',
  ];
  for (const entry of entries) {
    const revised = entry.revised ? ' · Revised' : '';
    lines.push(`## ${entry.claim}`);
    lines.push(`- **Verdict:** ${entry.verdict}${revised}`);
    lines.push(`- **Speaker:** ${entry.speaker} (${entry.timestamp})`);
    if (entry.confidence && entry.sources.length) {
      lines.push(`- **Confidence:** ${entry.confidence}`);
    }
    lines.push(`- **Summary:** ${entry.explanation}`);
    if (entry.sources.length) {
      lines.push('- **Sources:**');
      for (const url of entry.sources) {
        lines.push(`  - ${url.href}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}
