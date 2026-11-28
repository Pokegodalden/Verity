function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function dateLine(label, time) {
  const line = node('p', label, 'evidence-note');
  const date = node('time', timeFormat.format(new Date(time)));
  date.dateTime = time;
  line.append(date);
  return line;
}

function sourceRows(result, sourceLabel, sample) {
  if (!result.sources.length) {
    return node('p', 'No source excerpts available for this result.', 'evidence-note');
  }
  const detailsByUrl = new Map(result.evidence.map(item => [item.url, item]));
  const rows = node('ul', undefined, 'evidence-rows');
  for (const url of result.sources) {
    const source = detailsByUrl.get(url.href);
    const row = node('li', undefined, 'evidence-source');
    const link = node('a', source?.title || sourceLabel(url), 'evidence-link');
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    row.append(link, node('p', url.hostname, 'evidence-note'));
    if (source?.excerpt) {
      row.append(
        node('p', sample ? 'Curated example' : 'Retrieved excerpt', 'evidence-label'),
        node('p', source.excerpt, 'evidence-excerpt'),
      );
    } else {
      row.append(node('p', 'Excerpt unavailable', 'evidence-note'));
    }
    rows.append(row);
  }
  return rows;
}

export function describeChange(previous, result) {
  if (result.verdict.toLowerCase() === 'unverified') return 'No new conclusion. Previous results are still shown.';
  const previousSources = new Set(previous.sources.map(url => url.href));
  const nextSources = new Set(result.sources.map(url => url.href));
  const added = [...nextSources].filter(url => !previousSources.has(url)).length;
  const removed = [...previousSources].filter(url => !nextSources.has(url)).length;
  const verdict = previous.verdict === result.verdict
    ? `Verdict stayed ${result.verdict}.`
    : `Verdict changed from ${previous.verdict} to ${result.verdict}.`;
  const updates = [];
  if (added) updates.push(`${added} added`);
  if (removed) updates.push(`${removed} removed`);
  return updates.length ? `${verdict} Sources: ${updates.join(', ')}.` : `${verdict} The sources stayed the same.`;
}

export function createEvidencePanel({ original, sourceLabel, sample = false, recheck, onResult, signal }) {
  const panel = node('details', undefined, 'evidence-panel');
  const summary = node('summary', 'Show evidence');
  const body = node('div', undefined, 'evidence-body');
  panel.append(summary, body);
  panel.addEventListener('toggle', () => {
    summary.textContent = panel.open ? 'Hide evidence' : 'Show evidence';
  });

  const originalSection = node('section', undefined, 'original-check');
  originalSection.append(node('h4', `Original check · ${original.verdict}`));
  if (original.checkedAt && !sample) originalSection.append(dateLine('Checked ', original.checkedAt));
  if (original.confidence && original.sources.length) {
    const conf = original.confidence.trim().toLowerCase();
    if (conf) originalSection.append(node('p', `${conf[0].toUpperCase()}${conf.slice(1)} confidence`, 'evidence-note'));
  }
  if (original.explanation) originalSection.append(node('p', original.explanation, 'evidence-note'));
  originalSection.append(sourceRows(original, sourceLabel, sample));
  body.append(originalSection);

  if (recheck) {
    const controls = node('div', undefined, 'recheck-controls');
    const note = node('p', 'Rechecking sends this claim for another evidence search.', 'evidence-note');
    note.id = `recheck-note-${crypto.randomUUID()}`;
    const button = node('button', 'Recheck', 'recheck-button');
    button.type = 'button';
    button.setAttribute('aria-describedby', note.id);
    const feedback = node('p', '', 'recheck-feedback');
    feedback.setAttribute('role', 'status');
    const revisions = node('div', undefined, 'recheck-history');
    controls.append(button, feedback);
    body.append(note, controls, revisions);
    let running = false;
    let previous = original;

    function disableRecheck() {
      button.setAttribute('aria-disabled', 'true');
      feedback.textContent = 'Recheck is available during a live session.';
    }
    if (signal.aborted) disableRecheck();
    else signal.addEventListener('abort', disableRecheck, { once: true });

    button.addEventListener('click', async () => {
      if (running || signal.aborted) return;
      running = true;
      button.setAttribute('aria-disabled', 'true');
      feedback.textContent = 'Searching for fresh evidence…';
      try {
        const outcome = await recheck();
        if (signal.aborted) return;
        if (!outcome.result) {
          feedback.textContent = outcome.error;
          return;
        }

        const result = outcome.result;
        const conclusive = result.verdict.toLowerCase() !== 'unverified';
        const revision = node('section', undefined, 'recheck-revision');
        revision.append(
          node('h4', `Recheck · ${result.verdict}`),
          dateLine('Checked ', result.checkedAt),
          node('p', describeChange(previous, result), 'recheck-change'),
          node('p', result.explanation, 'evidence-note'),
          sourceRows(result, sourceLabel, false),
        );
        revisions.prepend(revision);
        if (conclusive) {
          previous = result;
          onResult?.(result);
          feedback.textContent = 'Recheck updated this card.';
        } else {
          feedback.textContent = 'Recheck added to this card.';
        }
      } catch {
        if (!signal.aborted) feedback.textContent = 'Could not recheck this claim. Please try again.';
      } finally {
        running = false;
        if (!signal.aborted) button.removeAttribute('aria-disabled');
      }
    });
  }

  return panel;
}
