import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const chromeCandidates = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

const executablePath = chromeCandidates.find(path => fs.existsSync(path));

function mockSessionHtml(mode) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8">
    <script>
      window.startVerityConversation = function(options) {
        if (${JSON.stringify(mode)} === 'stall') {
          window.parent.__verityStallStarted = true;
          return new Promise(() => {});
        }
        const muteCalls = [];
        const sentMessages = [];
        window.parent.__verityTestHook = {
          options,
          muteCalls,
          sentMessages,
          pushCheck: check => options.clientTools.push_fact_check(check),
          emitToolResponse: event => options.onAgentToolResponse?.(event),
        };
        return Promise.resolve({
          getId: () => 'conv-test-1',
          getInputVolume: () => 0.1,
          setMicMuted: muted => { muteCalls.push(muted); },
          sendUserMessage: msg => { sentMessages.push(msg); },
          endSession: () => Promise.resolve(),
        });
      };
    </script>
  </head>
</html>`;
}

async function createTestPage(browser, baseUrl, sessionMode = 'live') {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('verity-welcome-guide-seen', 'true');
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: () => Promise.resolve({}) },
    });
  });
  await page.route('**/session.html', route => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: mockSessionHtml(sessionMode),
  }));
  await page.goto(baseUrl);
  return { context, page };
}

test('browser regressions', { skip: !executablePath && 'No Chrome/Chromium binary available' }, async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
  await server.listen();
  const address = server.httpServer.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const browser = await chromium.launch({ executablePath, headless: true });

  t.after(async () => {
    await browser.close();
    await server.close();
  });

  await t.test('holding M while focused in mic bar stays muted and ignores outside focus', async () => {
    const { context, page } = await createTestPage(browser, baseUrl, 'live');
    try {
      await page.click('#start');
      await page.waitForSelector('#status[data-state="live"]');

      // Pressing M outside the mic bar should not toggle mute.
      await page.focus('#claim-scroll');
      await page.keyboard.press('m');
      assert.equal(await page.getAttribute('#mute', 'aria-pressed'), 'false');

      // Focusing inside the mic bar and holding M (initial + repeated keydown) stays muted.
      await page.focus('#mute');
      await page.evaluate(() => {
        const mute = document.querySelector('#mute');
        mute.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true, repeat: false }));
        mute.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true, repeat: true }));
        mute.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true, repeat: true }));
      });
      assert.equal(await page.getAttribute('#mute', 'aria-pressed'), 'true');
      assert.equal(await page.textContent('#mic-state-label'), 'Mic muted');
      const muteCallsAfterHold = await page.evaluate(() => window.__verityTestHook.muteCalls.slice());
      assert.deepEqual(muteCallsAfterHold, [true]);

      // A separate deliberate keypress unmutes.
      await page.evaluate(() => {
        const mute = document.querySelector('#mute');
        mute.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true, repeat: false }));
      });
      assert.equal(await page.getAttribute('#mute', 'aria-pressed'), 'false');
      assert.equal(await page.textContent('#mic-state-label'), 'Mic on');
      const muteCallsAfterUnmute = await page.evaluate(() => window.__verityTestHook.muteCalls.slice());
      assert.deepEqual(muteCallsAfterUnmute, [true, false]);
    } finally {
      await context.close();
    }
  });

  await t.test('stalled handshake after iframe load times out, removes iframe, and preserves checks', async () => {
    const { context, page } = await createTestPage(browser, baseUrl, 'stall');
    try {
      await page.clock.install();
      await page.click('#try-sample');
      await page.waitForSelector('#claims .claim');

      await page.click('#start');
      await page.waitForSelector('#status[data-state="connecting"]');
      await page.waitForSelector('iframe[title="Verity voice session"]', { state: 'attached' });
      await page.waitForFunction(() => window.__verityStallStarted === true);

      // Advance past the 15s connection deadline while startVerityConversation() stays pending.
      await page.clock.fastForward(16000);

      assert.equal(await page.getAttribute('#status', 'data-state'), 'disconnected');
      assert.match(await page.textContent('#status-message'), /timed out/i);
      assert.equal(await page.locator('iframe[title="Verity voice session"]').count(), 0);
      assert.ok((await page.locator('#claims .claim').count()) >= 1);
    } finally {
      await context.close();
    }
  });

  await t.test('filtered recheck keeps card visible and focused, preserves original check, and updates searching status', async () => {
    const { context, page } = await createTestPage(browser, baseUrl, 'live');
    try {
      await page.click('#start');
      await page.waitForSelector('#status[data-state="live"]');

      await page.evaluate(() => {
        window.__verityTestHook.pushCheck({
          claim_id: 'claim-mars',
          speaker: 'Sam',
          timestamp: '00:01:00',
          claim: 'Mars has two moons.',
          verdict: 'False',
          confidence: 'medium',
          explanation: 'Initial incorrect check explanation.',
          sources: 'https://science.nasa.gov/mars/moons/',
          evidence_receipt: 'rcpt-orig',
          evidence_claim: 'Mars has two moons.',
          evidence_results: [{
            url: 'https://science.nasa.gov/mars/moons/',
            title: 'NASA Mars Moons',
            content: 'Phobos and Deimos orbit Mars.',
          }],
        });
      });

      // Filter to False checks only.
      await page.click('.filter-pill[data-filter="false"]');
      assert.equal(await page.locator('#claims .claim:not([hidden])').count(), 1);

      // Open evidence panel and click Recheck.
      await page.click('.evidence-panel summary');
      await page.focus('.recheck-button');
      await page.click('.recheck-button');

      // Searching sources… should appear immediately without needing agent_tool_request.
      assert.equal(await page.textContent('#status-message'), 'Searching sources…');

      // Deliver a conclusive recheck that changes verdict from False -> True.
      await page.evaluate(() => {
        const raw = window.__verityTestHook.sentMessages[0];
        const command = JSON.parse(raw.replace(/^ROOM_NOTES_RECHECK\s+/, ''));
        window.__verityTestHook.emitToolResponse({
          tool_name: 'search_evidence',
          is_called: true,
          is_error: false,
        });
        window.__verityTestHook.pushCheck({
          recheck_id: command.request_id,
          claim_id: 'claim-mars',
          speaker: 'Sam',
          timestamp: '00:01:00',
          claim: 'Mars has two moons.',
          verdict: 'True',
          confidence: 'high',
          explanation: 'Confirmed: Mars has two moons, Phobos and Deimos.',
          sources: 'https://science.nasa.gov/mars/moons/',
          evidence_receipt: 'rcpt-recheck',
          evidence_claim: 'Mars has two moons.',
          evidence_results: [{
            url: 'https://science.nasa.gov/mars/moons/',
            title: 'NASA Mars Moons',
            content: 'NASA confirms Phobos and Deimos are the two moons of Mars.',
          }],
        });
      });

      // Live status clears back to listening.
      assert.equal(await page.textContent('#status-message'), 'Verity is listening');

      // Card remains visible (pinned) and focused despite active False filter.
      assert.equal(await page.locator('#claims .claim:not([hidden])').count(), 1);
      const focusedClass = await page.evaluate(() => document.activeElement?.className || '');
      assert.equal(focusedClass, 'recheck-button');

      // External announcer reports the revision and filter counts update.
      assert.match(await page.textContent('#feed-announcer'), /Check revised to True/);
      assert.equal(await page.textContent('.filter-pill[data-filter="false"]'), 'False (0)');
      assert.equal(await page.textContent('.filter-pill[data-filter="true"]'), 'True (1)');

      // Card header reflects revised verdict while Original check section preserves original details.
      assert.equal(await page.textContent('.claim .verdict'), 'Verdict: True');
      assert.equal(await page.textContent('.claim .revised-tag'), 'Revised');
      const originalText = await page.textContent('.original-check');
      assert.match(originalText, /Original check · False/);
      assert.match(originalText, /Medium confidence/);
      assert.match(originalText, /Initial incorrect check explanation\./);

      // Re-clicking False filter unpins and hides the now-True card.
      await page.click('.filter-pill[data-filter="false"]');
      assert.equal(await page.locator('#claims .claim:not([hidden])').count(), 0);
      assert.equal(await page.isHidden('#filter-empty'), false);
    } finally {
      await context.close();
    }
  });
});
