import './style.css';
import { sampleChecks } from './sample-checks.js';
import { evidenceUrl, normalizedClaim, selectEvidence } from './evidence.js';
import { createEvidencePanel } from './evidence-panel.js';
import { formatClaimText, formatRoomNotesMarkdown, verdictBucket } from './notes.js';

const startButton = document.querySelector('#start');
const muteButton = document.querySelector('#mute');
const stopButton = document.querySelector('#stop');
const status = document.querySelector('#status');
const statusMessage = document.querySelector('#status-message');
const micStateLabel = document.querySelector('#mic-state-label');
const micBar = document.querySelector('#mic-bar');
const inputMeter = document.querySelector('#input-meter');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const count = document.querySelector('#count');
const feedOrder = document.querySelector('#feed-order');
const newChecksButton = document.querySelector('#new-checks');
const exportNotesButton = document.querySelector('#export-notes');
const feedFilters = document.querySelector('#feed-filters');
const filterButtons = [...feedFilters.querySelectorAll('.filter-pill')];
const filterEmpty = document.querySelector('#filter-empty');
const feedAnnouncer = document.querySelector('#feed-announcer');
const claimScroll = document.querySelector('#claim-scroll');
const empty = document.querySelector('#empty');
const emptyMessage = document.querySelector('#empty-message');
const sampleButton = document.querySelector('#try-sample');
const clearSamplesButton = document.querySelector('#clear-samples');
const claims = document.querySelector('#claims');
const welcomeGuide = document.querySelector('#welcome-guide');
const guideButton = document.querySelector('#open-guide');
const demoButton = document.querySelector('#open-demo');
const demoDialog = document.querySelector('#demo-dialog');
const demoVideo = document.querySelector('#demo-video');
const demoMessage = document.querySelector('#demo-message');
const demoFallback = document.querySelector('#demo-fallback');
const guideKey = 'verity-welcome-guide-seen';
const idleFeedMessage = emptyMessage.textContent;
const sampleIntervalMs = 2000;
const recheckCooldownMs = 6000;
const recheckTimeoutMs = 30000;
const connectTimeoutMs = 15000;
const closeTimeoutMs = 4000;
const requiredFields = [
  'claim_id', 'speaker', 'timestamp', 'claim', 'verdict',
  'confidence', 'explanation',
];
const filterLabels = {
  all: 'All',
  false: 'False',
  unverified: 'Unverified',
  true: 'True',
};

let activeSession;
let sampleRun;
let feedEntries = [];
let activeFilter = 'all';
let newChecks = 0;
let inputTimer;
let demoMedia;

function enableBackdropDismiss(dialog) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) dialog.close();
  });
}

enableBackdropDismiss(demoDialog);
enableBackdropDismiss(welcomeGuide);

demoButton.addEventListener('click', async () => {
  if (activeSession) return;
  demoDialog.showModal();
  if (!demoVideo.src) {
    demoMessage.textContent = 'Loading the demo…';
    demoMessage.hidden = false;
    demoFallback.hidden = true;
    try {
      // The static host serves the MP4 as a whole file. A local blob makes
      // native seeking work even when the host ignores video range requests.
      demoMedia ??= fetch(demoFallback.href).then(async response => {
        if (!response.ok) throw new Error('Demo video unavailable');
        return URL.createObjectURL(await response.blob());
      });
      const media = await demoMedia;
      if (!demoVideo.src) demoVideo.src = media;
      demoMessage.hidden = true;
    } catch {
      demoMedia = undefined;
      demoMessage.textContent = 'Couldn’t load the demo. Try reopening it or use the link below.';
      demoFallback.hidden = false;
      return;
    }
  }
  if (demoDialog.open) void demoVideo.play().catch(() => {});
});
demoDialog.addEventListener('close', () => {
  demoVideo.pause();
});

guideButton.addEventListener('click', () => welcomeGuide.showModal());
welcomeGuide.addEventListener('close', () => {
  try {
    localStorage.setItem(guideKey, 'true');
  } catch {
    // Storage can be disabled by the browser.
  }
  if (document.activeElement === document.body) guideButton.focus();
});

let guideSeen = false;
try {
  guideSeen = localStorage.getItem(guideKey) === 'true';
} catch {
  // The guide remains available when storage is disabled.
}
if (!guideSeen) welcomeGuide.showModal();

function setNewChecks(total) {
  if (newChecks === total) return;
  newChecks = total;
  if (total > 0) {
    newChecksButton.textContent = `New checks (${total}) ↑`;
  } else if (document.activeElement === newChecksButton) {
    claimScroll.focus({ preventScroll: true });
  }
  newChecksButton.hidden = total === 0;
}

function updateFilterView() {
  const hasEntries = feedEntries.length > 0;
  feedFilters.hidden = !hasEntries;
  exportNotesButton.hidden = !hasEntries;
  if (!hasEntries) {
    filterEmpty.hidden = true;
    return;
  }

  const totals = { all: feedEntries.length, false: 0, unverified: 0, true: 0 };
  let visibleCount = 0;
  for (const entry of feedEntries) {
    const bucket = verdictBucket(entry.verdict);
    if (bucket in totals) totals[bucket] += 1;
    const matches = activeFilter === 'all' || bucket === activeFilter || entry.pinned;
    entry.card.hidden = !matches;
    if (matches) visibleCount += 1;
  }
  for (const button of filterButtons) {
    const key = button.dataset.filter;
    const isActive = key === activeFilter;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
    button.textContent = `${filterLabels[key]} (${totals[key]})`;
  }
  filterEmpty.hidden = visibleCount > 0;
}

for (const button of filterButtons) {
  button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    for (const entry of feedEntries) entry.pinned = false;
    updateFilterView();
    claimScroll.scrollTop = 0;
    setNewChecks(0);
  });
}

exportNotesButton.addEventListener('click', () => {
  if (!feedEntries.length) return;
  const markdown = formatRoomNotesMarkdown(feedEntries, { isSample: Boolean(sampleRun) });
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `verity-room-notes-${date}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

claimScroll.addEventListener('scroll', () => {
  if (claimScroll.scrollTop <= 1) setNewChecks(0);
}, { passive: true });

newChecksButton.addEventListener('click', () => {
  claimScroll.scrollTop = 0;
  setNewChecks(0);
});

function refreshLiveStatus(session) {
  if (activeSession !== session || !session.conversation || session.stopping) return;
  if (session.muted) {
    micStateLabel.textContent = 'Mic muted';
    statusMessage.textContent = 'Microphone is paused';
  } else if (session.searching) {
    micStateLabel.textContent = 'Mic on';
    statusMessage.textContent = 'Searching sources…';
  } else if (session.agentMode === 'speaking') {
    micStateLabel.textContent = 'Mic on';
    statusMessage.textContent = 'Verity is speaking';
  } else {
    micStateLabel.textContent = 'Mic on';
    statusMessage.textContent = 'Verity is listening';
  }
}

function updateStatus(state, message) {
  const focusedControl = document.activeElement;
  const live = state === 'live';
  const canStop = state === 'connecting' || live;
  const sessionActive = canStop || state === 'stopping';
  const muted = Boolean(live && activeSession?.muted);
  status.dataset.state = state;
  micBar.classList.toggle('is-live', live);
  micStateLabel.textContent = live
    ? (muted ? 'Mic muted' : 'Mic on')
    : state === 'connecting' ? 'Connecting' : state === 'stopping' ? 'Stopping' : 'Mic off';
  statusMessage.textContent = message;
  startButton.hidden = startButton.disabled = sessionActive;
  muteButton.hidden = muteButton.disabled = !live;
  muteButton.setAttribute('aria-pressed', String(muted));
  muteButton.textContent = muted ? 'Unmute' : 'Mute';
  demoButton.disabled = sessionActive;
  demoButton.title = sessionActive ? 'Turn off the mic to watch the demo.' : '';
  sampleButton.hidden = sessionActive;
  clearSamplesButton.disabled = sessionActive;
  stopButton.hidden = !sessionActive;
  stopButton.disabled = !canStop;
  if (focusedControl === startButton && canStop) stopButton.focus({ preventScroll: true });
  if ((focusedControl === stopButton || focusedControl === muteButton) && !sessionActive) {
    startButton.focus({ preventScroll: true });
  }
  inputMeter.hidden = !live;
  clearInterval(inputTimer);
  inputMeter.style.setProperty('--level', '0');
  if (live && !reducedMotion.matches) {
    const session = activeSession;
    inputTimer = setInterval(() => {
      if (document.hidden || session.muted) {
        inputMeter.style.setProperty('--level', '0');
        return;
      }
      const volume = session.conversation.getInputVolume();
      const level = Math.min(1, Math.max(0, (volume - 0.015) * 4));
      inputMeter.style.setProperty('--level', level.toFixed(2));
    }, 50);
  }
  if (!claims.childElementCount) {
    emptyMessage.textContent = live ? 'Listening for checkable claims.' : idleFeedMessage;
  }
}

muteButton.addEventListener('click', () => {
  const session = activeSession;
  if (!session?.conversation || session.stopping) return;
  session.muted = !session.muted;
  try {
    session.conversation.setMicMuted(session.muted);
  } catch (error) {
    session.muted = !session.muted;
    console.error('Could not toggle microphone mute.', error);
    return;
  }
  muteButton.setAttribute('aria-pressed', String(session.muted));
  muteButton.textContent = session.muted ? 'Unmute' : 'Mute';
  if (session.muted) inputMeter.style.setProperty('--level', '0');
  refreshLiveStatus(session);
});

document.addEventListener('keydown', event => {
  if (event.repeat || event.isComposing) return;
  if (event.key.toLowerCase() !== 'm' || event.metaKey || event.ctrlKey || event.altKey) return;
  if (demoDialog.open || welcomeGuide.open) return;
  const target = event.target;
  if (!(target instanceof Node) || !micBar.contains(target)) return;
  if (activeSession?.conversation && !activeSession.stopping) {
    event.preventDefault();
    muteButton.click();
  }
});

function element(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function sourceLabel(url) {
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'science.nasa.gov') {
    if (url.pathname.includes('/mars/moons')) return 'NASA · Mars moons';
    if (url.pathname === '/sun/facts/') return 'NASA · Sun facts';
    if (url.pathname === '/jupiter/jupiter-facts/') return 'NASA · Jupiter facts';
    return 'NASA Science';
  }
  if (host.endsWith('.wikipedia.org') && url.pathname.startsWith('/wiki/')) {
    try {
      return 'Wikipedia · ' + decodeURIComponent(url.pathname.slice(6)).replaceAll('_', ' ');
    } catch {
      return 'Wikipedia';
    }
  }
  return host;
}

function sourceLinks(value) {
  if (typeof value !== 'string') return [];
  return value.split('|').map(part => evidenceUrl(part.trim())).filter(Boolean);
}

function renderSources(urls) {
  const list = document.createElement('ul');
  list.className = 'sources';
  for (const url of urls) {
    const item = document.createElement('li');
    const link = element('a', sourceLabel(url));
    link.href = url.href;
    link.title = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const arrow = document.createElement('img');
    arrow.src = '/room-notes/source-arrow.svg';
    arrow.alt = '';
    arrow.width = arrow.height = 12;
    link.append(arrow);
    item.append(link);
    list.append(item);
  }
  return list;
}

function isCompleteCheck(check) {
  return requiredFields.every(field => typeof check?.[field] === 'string' && check[field].trim());
}

function formatConfidence(value) {
  const text = value.trim().toLowerCase();
  return text ? `${text[0].toUpperCase()}${text.slice(1)} confidence` : '';
}

function checkResult(feed, check, minimumSequence) {
  const cited = sourceLinks(check.sources);
  const evidence = selectEvidence(feed, check, cited, minimumSequence);
  // Older events carried links only. New evidence and recheck events must
  // refer to citations from an actual tool result for this claim.
  const requiresReceipt = minimumSequence !== undefined || 'evidence_receipt' in check
    || 'evidence_claim' in check || 'evidence_results' in check;
  const sources = requiresReceipt ? evidence.map(source => new URL(source.url)) : cited;
  return {
    evidence,
    sources,
    requiresReceipt,
    confidence: check.confidence.trim(),
    verdict: sources.length ? check.verdict.trim() : 'Unverified',
    explanation: sources.length
      ? check.explanation
      : 'Insufficient evidence. No valid source was provided for this claim.',
    checkedAt: new Date().toISOString(),
  };
}

function hasOpenEvidenceInView() {
  const viewport = claimScroll.getBoundingClientRect();
  return [...claims.querySelectorAll('.evidence-panel[open] .evidence-body')].some(panel => {
    const bounds = panel.getBoundingClientRect();
    return bounds.top < viewport.bottom && bounds.bottom > viewport.top;
  });
}

function addClaim(feed, check) {
  if (!isCompleteCheck(check)) {
    console.warn('Verity sent an incomplete fact-check.');
    return { displayed: false, reason: 'Incomplete fact-check.' };
  }
  if (feed.claimIds.has(check.claim_id)) return { displayed: false, reason: 'Duplicate claim ID.' };

  const result = checkResult(feed, check);
  const { sources, verdict } = result;
  if (!feed.isSample && (result.evidence.length || result.requiresReceipt)) feed.hasVerifiedEvidence = true;
  const canRecheck = !feed.isSample && (result.evidence.length > 0 || result.requiresReceipt
    || (verdict.toLowerCase() === 'unverified' && feed.hasVerifiedEvidence));

  const card = document.createElement('article');
  card.className = 'claim';
  const meta = document.createElement('div');
  meta.className = 'claim-meta';
  const initial = element('span', [...check.speaker.trim()][0].toLocaleUpperCase(), 'speaker-initial');
  initial.setAttribute('aria-hidden', 'true');
  const divider = element('span', '·');
  divider.setAttribute('aria-hidden', 'true');
  const metaActions = document.createElement('div');
  metaActions.className = 'claim-meta-actions';
  if (feed.isSample) metaActions.append(element('span', 'Sample', 'sample-tag'));
  const copyButton = element('button', 'Copy', 'copy-claim');
  copyButton.type = 'button';
  copyButton.setAttribute('aria-label', `Copy fact-check for ${check.claim}`);
  metaActions.append(copyButton);
  meta.append(
    initial,
    element('span', check.speaker, 'speaker'),
    divider,
    element('span', check.timestamp, 'claim-time'),
    metaActions,
  );
  const verdictEl = element('p', '', 'verdict');
  const explanationEl = element('p', '', 'explanation');
  let evidenceEl;
  let revisedTag;
  let copyTimer;

  const entry = {
    claim: check.claim,
    speaker: check.speaker,
    timestamp: check.timestamp,
    verdict: result.verdict,
    confidence: result.confidence,
    explanation: result.explanation,
    sources: result.sources,
    revised: false,
    pinned: false,
    card,
  };

  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(formatClaimText(entry));
      clearTimeout(copyTimer);
      copyButton.textContent = 'Copied';
      copyTimer = setTimeout(() => { copyButton.textContent = 'Copy'; }, 1800);
    } catch {
      copyButton.textContent = 'Copy failed';
      copyTimer = setTimeout(() => { copyButton.textContent = 'Copy'; }, 1800);
    }
  });

  const panel = createEvidencePanel({
    original: result,
    sourceLabel,
    sample: feed.isSample,
    recheck: canRecheck ? () => requestRecheck(feed, check) : undefined,
    onResult: revisedResult => {
      if (activeFilter !== 'all' && verdictBucket(revisedResult.verdict) !== activeFilter) {
        entry.pinned = true;
      }
      applyResult(revisedResult, true);
      updateFilterView();
      feedAnnouncer.textContent = `Check revised to ${revisedResult.verdict}. ${check.claim}`;
    },
    signal: feed.endController?.signal,
  });

  function applyResult(nextResult, revised = false) {
    entry.verdict = nextResult.verdict;
    entry.confidence = nextResult.confidence;
    entry.explanation = nextResult.explanation;
    entry.sources = nextResult.sources;
    if (revised) entry.revised = true;
    card.dataset.verdict = nextResult.verdict.toLowerCase();
    verdictEl.textContent = `Verdict: ${nextResult.verdict}`;
    explanationEl.textContent = nextResult.explanation;
    if (nextResult.sources.length) {
      const nextEvidence = document.createElement('div');
      nextEvidence.className = 'claim-evidence';
      nextEvidence.append(renderSources(nextResult.sources), element('p', formatConfidence(nextResult.confidence), 'confidence'));
      if (evidenceEl) evidenceEl.replaceWith(nextEvidence);
      else panel.before(nextEvidence);
      evidenceEl = nextEvidence;
    } else if (evidenceEl) {
      evidenceEl.remove();
      evidenceEl = undefined;
    }
    if (revised && !revisedTag) {
      revisedTag = element('span', 'Revised', 'revised-tag');
      copyButton.before(revisedTag);
    }
  }

  card.append(
    meta,
    element('h3', `Claim: ${check.claim}`),
    verdictEl,
    explanationEl,
    panel,
  );
  applyResult(result);

  const scrollTop = claimScroll.scrollTop;
  const readingEarlier = scrollTop > 1 || hasOpenEvidenceInView();
  const previousHeight = readingEarlier ? claimScroll.scrollHeight : 0;
  if (!readingEarlier) card.classList.add('arriving');
  claims.prepend(card);
  feedEntries.unshift(entry);
  feed.claimIds.add(check.claim_id);
  empty.hidden = true;
  updateFilterView();
  if (readingEarlier) {
    // Offset the added height so the card the viewer is reading stays in place.
    claimScroll.scrollTop = scrollTop + claimScroll.scrollHeight - previousHeight;
    setNewChecks(claimScroll.scrollTop > 1 ? newChecks + 1 : 0);
  } else {
    setNewChecks(0);
  }

  const total = feed.claimIds.size;
  const label = feed.isSample ? 'sample check' : 'check';
  count.textContent = `${total} ${label}${total === 1 ? '' : 's'}`;
  feedOrder.hidden = false;
  feedAnnouncer.textContent = `New check: ${verdict}. ${check.claim}`;
  return { displayed: true, verdict, sourceCount: sources.length };
}

function resetFeed() {
  claims.replaceChildren();
  feedEntries = [];
  activeFilter = 'all';
  claimScroll.scrollTop = 0;
  setNewChecks(0);
  count.textContent = '0 checks';
  feedOrder.hidden = true;
  clearSamplesButton.hidden = true;
  feedAnnouncer.textContent = '';
  empty.hidden = false;
  updateFilterView();
}

function stopSamplePlayback() {
  if (sampleRun) clearTimeout(sampleRun.timer);
}

function scheduleSamplePlayback(run) {
  if (activeSession || sampleRun !== run || run.nextIndex >= sampleChecks.length) return;
  run.timer = setTimeout(() => {
    if (activeSession || sampleRun !== run || run.nextIndex >= sampleChecks.length) return;
    addClaim(run, sampleChecks[run.nextIndex]);
    run.nextIndex += 1;
    scheduleSamplePlayback(run);
  }, sampleIntervalMs);
}

sampleButton.addEventListener('click', () => {
  if (activeSession || sampleRun || claims.childElementCount) return;

  const run = { claimIds: new Set(), isSample: true, timer: undefined, nextIndex: 0 };
  sampleRun = run;
  clearSamplesButton.hidden = false;
  const restoreFocus = document.activeElement === sampleButton;

  addClaim(run, sampleChecks[run.nextIndex]);
  run.nextIndex += 1;
  scheduleSamplePlayback(run);
  if (restoreFocus) claimScroll.focus({ preventScroll: true });
});

clearSamplesButton.addEventListener('click', () => {
  if (activeSession || !sampleRun) return;
  stopSamplePlayback();
  sampleRun = undefined;
  resetFeed();
  sampleButton.focus({ preventScroll: true });
});

function receiveClaim(session, check) {
  if (activeSession !== session || session.stopping) {
    return { displayed: false, reason: 'Session ended.' };
  }
  if (check?.recheck_id) return receiveRecheck(session, check);
  if (session.conversation) return addClaim(session, check);
  return new Promise(resolve => session.pendingChecks.push({ check, resolve }));
}

function settleRecheck(session, outcome) {
  const pending = session.pendingRecheck;
  if (!pending) return;
  session.pendingRecheck = undefined;
  session.searching = false;
  clearTimeout(pending.timeout);
  refreshLiveStatus(session);
  pending.resolve(outcome);
}

function requestRecheck(session, check) {
  if (activeSession !== session || !session.conversation || session.endController.signal.aborted) {
    return { error: 'Recheck is available during a live session.' };
  }
  if (session.pendingRecheck) return { error: 'Another recheck is already running.' };
  if (Date.now() < session.recheckAvailableAt) return { error: 'Wait a few seconds before rechecking again.' };
  if (check.claim.length > 1200) return { error: 'This claim is too long to recheck.' };

  const requestId = crypto.randomUUID();
  const command = { request_id: requestId, claim_id: check.claim_id, claim: check.claim };
  session.recheckAvailableAt = Date.now() + recheckCooldownMs;
  return new Promise(resolve => {
    const timeout = setTimeout(() => {
      settleRecheck(session, { error: 'Recheck took too long. Try again.' });
    }, recheckTimeoutMs);
    session.pendingRecheck = {
      requestId, claimId: check.claim_id, claim: normalizedClaim(check.claim),
      evidenceSequence: session.evidenceSequence, resolve, timeout,
    };
    session.searching = true;
    refreshLiveStatus(session);
    try {
      session.conversation.sendUserMessage(`ROOM_NOTES_RECHECK ${JSON.stringify(command)}`);
    } catch {
      settleRecheck(session, { error: 'Could not start a recheck. Try again.' });
    }
  });
}

function receiveRecheck(session, check) {
  const pending = session.pendingRecheck;
  if (!pending || !isCompleteCheck(check) || check.recheck_id !== pending.requestId
    || check.claim_id !== pending.claimId || normalizedClaim(check.claim) !== pending.claim) {
    return { displayed: false, reason: 'Recheck did not match an active request.' };
  }
  const result = checkResult(session, check, pending.evidenceSequence);
  settleRecheck(session, { result });
  return { displayed: true, verdict: result.verdict, sourceCount: result.sources.length };
}

function stopRechecks(session) {
  session.endController.abort();
  settleRecheck(session, { error: 'The session ended before the recheck finished.' });
}

function finishSession(session, state, message) {
  if (activeSession !== session) return;
  activeSession = undefined;
  clearTimeout(session.connectTimer);
  stopRechecks(session);
  for (const { resolve } of session.pendingChecks.splice(0)) {
    resolve({ displayed: false, reason: 'Session ended before connecting.' });
  }
  session.frame.remove();
  updateStatus(state, message);
  if (sampleRun && sampleRun.nextIndex < sampleChecks.length) {
    scheduleSamplePlayback(sampleRun);
  }
}

async function closeSession(session) {
  let timer;
  try {
    await Promise.race([
      session.conversation.endSession(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Session close timed out.')), closeTimeoutMs);
      }),
    ]);
  } catch (error) {
    console.error('Verity session could not close.', error);
  } finally {
    clearTimeout(timer);
    finishSession(session, 'stopped', 'Session stopped');
  }
}

function isEvidenceTool(toolName) {
  return toolName === 'search_evidence' || toolName === 'retrieve_verdict_evidence';
}

async function connectSession(session) {
  if (activeSession !== session) return;
  try {
    const conversation = await session.frame.contentWindow.startVerityConversation({
      clientTools: { push_fact_check: check => receiveClaim(session, check) },
      onModeChange: ({ mode }) => {
        if (activeSession !== session || session.stopping) return;
        session.agentMode = mode;
        refreshLiveStatus(session);
      },
      onAgentToolRequest: event => {
        if (activeSession !== session || session.stopping) return;
        if (isEvidenceTool(event?.tool_name)) {
          session.searching = true;
          refreshLiveStatus(session);
        }
      },
      onAgentToolResponse: event => {
        if (activeSession !== session || session.stopping) return;
        if (isEvidenceTool(event?.tool_name)) {
          session.searching = false;
          if (event.is_called && !event.is_error) session.evidenceSequence += 1;
          refreshLiveStatus(session);
        }
      },
      onDisconnect: details => {
        if (session.stopping) return;
        finishSession(session, 'disconnected', 'Session disconnected. Start again to reconnect.');
        console.info('Verity session disconnected.', details?.reason);
      },
      onError: message => {
        console.error('Verity session error.', message);
      },
    });

    if (activeSession !== session) return;
    clearTimeout(session.connectTimer);
    session.conversation = conversation;
    status.dataset.conversationId = conversation.getId();
    // A failed or cancelled connection leaves the last session's feed intact.
    sampleRun = undefined;
    resetFeed();
    updateStatus('live', 'Verity is listening');
    for (const { check, resolve } of session.pendingChecks.splice(0)) {
      resolve(addClaim(session, check));
    }
  } catch (error) {
    if (activeSession !== session) return;
    console.error('Verity could not start.', error);
    const message = error?.name === 'NotAllowedError'
      ? 'Microphone permission denied. Allow access and try again.'
      : 'Could not start Verity. Check your microphone and connection, then retry.';
    finishSession(session, 'disconnected', message);
  }
}

startButton.addEventListener('click', () => {
  if (activeSession) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    updateStatus('disconnected', 'Microphone access requires HTTPS or localhost.');
    return;
  }

  // The SDK owns startup resources and provides no cancellation handle until
  // connected. Removing its frame cancels pending microphone and socket work.
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.title = 'Verity voice session';
  frame.allow = 'microphone; autoplay';
  frame.src = '/session.html';

  const session = {
    frame, claimIds: new Set(), pendingChecks: [], stopping: false,
    muted: false, agentMode: 'listening', searching: false,
    usedEvidenceReceipts: new Set(), evidenceSequence: 0,
    endController: new AbortController(), recheckAvailableAt: 0,
    connectTimer: undefined,
  };
  stopSamplePlayback();
  activeSession = session;
  delete status.dataset.conversationId;
  updateStatus('connecting', 'Starting the room session…');

  session.connectTimer = setTimeout(() => {
    finishSession(session, 'disconnected', 'Connection timed out. Check your microphone and connection, then retry.');
  }, connectTimeoutMs);
  frame.addEventListener('error', () => {
    finishSession(session, 'disconnected', 'Could not load Verity voice session. Check your connection and retry.');
  }, { once: true });
  frame.addEventListener('load', () => {
    void connectSession(session);
  }, { once: true });
  document.body.append(frame);
});

stopButton.addEventListener('click', () => {
  const session = activeSession;
  if (!session || session.stopping) return;
  if (!session.conversation) {
    finishSession(session, 'stopped', 'Session stopped');
    return;
  }
  session.stopping = true;
  stopRechecks(session);
  updateStatus('stopping', 'Stopping…');
  void closeSession(session);
});
