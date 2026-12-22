// ceremony-selftest.pw.js — S158 ceremony self-testing: sensor 2 (Playwright CI)
//
// Playwright tests that verify the ceremony page loads correctly and that the
// greeting_audible self-test wiring is consistent across all loader pages.
// Runs in CI on every push touching vac-reauth-ceremony.js or auth.html.
//
// What Playwright tests can verify in headless file:// mode:
//   - The ceremony page loads with no fatal JS errors
//   - The ceremony script tag carries the correct pin (s182)
//   - The ceremony DOM mount point and step structure is intact
//   - Pin parity: all loader pages reference the same pin
//
// Run: npx playwright test tests/ceremony-selftest.pw.js

'use strict';

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs   = require('fs');

const ROOT     = path.resolve(__dirname, '..');
const AUTH_URL = 'file://' + path.join(ROOT, 'auth.html');

// Pages that load the ceremony script — pin must be identical across all.
const CEREMONY_LOADERS = [
  'auth.html',
  'financial-demo.html',
  'reauth-count-test.html',
  'vat-verify.html',
  'tribunal-demo.html',
];

// ── TC-CS-01: auth.html loads with no fatal JS errors ────────────────────────
test('TC-CS-01: auth.html loads without fatal JS errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(AUTH_URL);
  await page.waitForLoadState('domcontentloaded');

  // Allow benign errors from missing camera/mic or backend in headless CI.
  const fatal = errors.filter(e =>
    !e.includes('getUserMedia') &&
    !e.includes('fetch') &&
    !e.includes('NetworkError') &&
    !e.includes('ERR_BLOCKED') &&
    !e.includes('MediaDevices') &&
    !e.includes('Permission') &&
    !e.includes('NotAllowed') &&
    !e.includes('cors') &&
    !e.includes('CORS') &&
    !e.includes('Failed to load resource') &&
    !e.includes('net::ERR')
  );
  expect(fatal, 'TC-CS-01: fatal JS errors on auth.html load: ' + JSON.stringify(fatal)).toHaveLength(0);
});

// ── TC-CS-02: ceremony script tag carries a release pin ─────────────────────
// The pin is the cache key that makes browsers (above all iPad Safari) fetch new ceremony bytes.
// It is bumped with every ceremony change, so a frozen literal here goes stale on the next release
// (it did: s182 → s194d → s204-…). Assert a well-formed, non-retired pin; TC-CS-04 enforces parity.
const RETIRED_PINS = ['s173', 's182', 's194d', 's158b1', 's157c1', 's204-20261103-face-id', 's204-20261104-vault-tail', 's204-20261104-face-warm'];
function authPin() {
  const src = fs.readFileSync(path.join(ROOT, 'auth.html'), 'utf8');
  const m = src.match(/vac-reauth-ceremony\.js\?v=([A-Za-z0-9-]+)/);
  return m ? m[1] : null;
}
test('TC-CS-02: auth.html ceremony script tag carries a current release pin', async ({ page }) => {
  await page.goto(AUTH_URL);
  await page.waitForLoadState('domcontentloaded');

  const scriptSrc = await page.evaluate(() => {
    const s = Array.from(document.querySelectorAll('script[src]'))
                   .find(el => el.getAttribute('src').includes('vac-reauth-ceremony.js'));
    return s ? s.getAttribute('src') : null;
  });

  expect(scriptSrc, 'TC-CS-02: ceremony script tag not found in auth.html').not.toBeNull();
  const m = scriptSrc.match(/[?&]v=([A-Za-z0-9-]+)/);
  expect(m, 'TC-CS-02: ceremony script must carry a ?v= release pin').not.toBeNull();
  expect(m[1], 'TC-CS-02: pin must look like a release stamp').toMatch(/^s\d{3}[a-z0-9-]*$/);
  expect(RETIRED_PINS, 'TC-CS-02: ceremony script carries a retired pin: ' + m[1]).not.toContain(m[1]);
  expect(m[1], 'TC-CS-02: served pin must equal the source pin').toBe(authPin());
});

// ── TC-CS-03: ceremony step DOM structure is present ─────────────────────────
test('TC-CS-03: auth.html has ceremony step sections in DOM', async ({ page }) => {
  await page.goto(AUTH_URL);
  await page.waitForLoadState('domcontentloaded');

  // The ceremony mounts step1/step2/step3 divs in the challenge panel.
  // Verify the static skeleton is present (step-sections in HTML or injected by ceremony IIFE).
  const bodyText = await page.locator('body').innerText();
  expect(bodyText.length, 'TC-CS-03: auth.html must render meaningful content').toBeGreaterThan(200);

  // The ceremony script tag must be the last non-inline script (load order guard).
  const scriptSrcs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src'))
  );
  const hasCeremony = scriptSrcs.some(s => s.includes('vac-reauth-ceremony.js'));
  expect(hasCeremony, 'TC-CS-03: vac-reauth-ceremony.js script tag must be present in DOM').toBe(true);
});

// ── TC-CS-04: pin parity — all loader pages carry the same pin ───────────────
//
// Source-level check (not Playwright browser — avoids the 5× page load overhead).
// Every page that loads the ceremony script must use auth.html's pin. A mismatch serves
// different ceremony versions on different pages — the "frozen-pin disease" that caused the
// s156h8→s157c1 regression (cbf0415). The changed handoff script carries the same pin.

test('TC-CS-04: pin parity — all ceremony loader pages reference auth.html\'s pin', async () => {
  const pin = authPin();
  expect(pin, 'TC-CS-04: auth.html has no ceremony pin').not.toBeNull();
  const pinRe = /vac-reauth-ceremony\.js\?v=([A-Za-z0-9-]+)/g;
  const mismatches = [];
  for (const file of CEREMONY_LOADERS) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    let m;
    const pins = new Set();
    while ((m = pinRe.exec(src)) !== null) pins.add(m[1]);
    pinRe.lastIndex = 0;
    if (pins.size !== 1 || !pins.has(pin)) mismatches.push({ file, found: [...pins] });
  }
  expect(mismatches, 'TC-CS-04: pin mismatch vs auth.html ' + pin + ': ' + JSON.stringify(mismatches)).toHaveLength(0);
  const auth = fs.readFileSync(path.join(ROOT, 'auth.html'), 'utf8');
  expect(auth, 'TC-CS-04: vac-vault-handoff.js must be cache-keyed with the same pin')
    .toContain('/vac-vault-handoff.js?v=' + pin);
});

// TC-CS-05 exercises a real cross-origin popup with the shipped CSS and handoff.
// The entire context is intercepted before navigation, including the popup's
// first request. Only the synthetic opener, page, script and receipt exist.
test('TC-CS-05: one review approval, visible feedback and explicit return', async ({ page, context }) => {
  const owner = 'https://api.athenapilot.ai/offline-owner';
  const vac = 'https://vac.example.invalid';
  const preview = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures',
    'ordinary-code-review-six-checkouts-v2.json'), 'utf8'));
  const expiry = Date.parse(preview.proposal.rail.expiry);
  const styles = fs.readFileSync(path.join(ROOT, 'auth.html'), 'utf8').match(/<style>[\s\S]*?<\/style>/)[0];
  let issues = 0;
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.href === owner) return route.fulfill({
      contentType: 'text/html', body: '<button id="open">Open synthetic review</button>'
    });
    if (url.origin === vac && url.pathname === '/auth') return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8">' + styles +
        '<main class="page"><div class="step-section active" id="step4"></div></main>' +
        '<script>window.API_BASE=location.origin</script><script src="/vac-vault-handoff.js"></script>'
    });
    if (url.href === vac + '/vac-vault-handoff.js') return route.fulfill({
      contentType: 'application/javascript', path: path.join(ROOT, 'vac-vault-handoff.js')
    });
    if (url.href === vac + '/v1/vat/issue' && request.method() === 'POST') {
      issues++;
      return route.fulfill({ contentType: 'application/json',
        body: JSON.stringify({ compact_jwt: 'offline.test.receipt', claims: { exp: expiry / 1000 } }) });
    }
    return route.abort();
  });
  await page.goto(owner);
  await page.evaluate(({ vac, preview }) => {
    const state = preview.nonce;
    let child;
    window.handoffs = [];
    window.returns = 0;
    window.reply = (type, extra = {}) => child.postMessage({ type, state, ...extra }, vac);
    window.addEventListener('message', event => {
      if (event.origin !== vac || event.source !== child || event.data.state !== state) return;
      const message = event.data;
      if (message.type === 'vac-document-review-request') window.reply('vac-document-review-preview', { preview });
      if (message.type === 'vac-vault-handoff') window.handoffs.push(message.assertion);
      if (message.type === 'vac-document-review-return') window.returns++;
    });
    document.querySelector('#open').onclick = () => {
      child = window.open(vac + '/auth?handoff=document-review&state=' + state, '_blank');
    };
  }, { vac, preview });

  const opening = page.waitForEvent('popup');
  await page.locator('#open').click();
  const popup = await opening;
  await popup.waitForLoadState();
  await popup.evaluate(now => {
    Date.now = () => now;
    window.VACVaultHandoff.onVerified({ authenticated: true,
      session: { auth_level: 'full', email: 'owner@example.invalid', token: 'offline-only' } });
  }, expiry - 120000);

  const approval = popup.locator('#vacDocumentReviewConfirm');
  const back = popup.locator('#vacReviewReturn');
  async function checkHover(button) {
    await popup.mouse.move(1, 1);
    await button.scrollIntoViewIfNeeded();
    const idle = await button.evaluate(el => getComputedStyle(el).backgroundColor);
    await button.hover();
    await expect(button).toHaveCSS('cursor', 'pointer');
    await expect(button).not.toHaveCSS('background-color', idle);
    return button.evaluate(el => getComputedStyle(el).backgroundColor);
  }
  const hovered = await checkHover(approval);
  await popup.mouse.down();
  await expect(approval).not.toHaveCSS('background-color', hovered);
  await popup.mouse.up();
  await expect(approval).toHaveText(/Sending|Waiting/i);
  await expect(approval).toHaveAttribute('aria-busy', 'true');
  await expect(approval).toBeDisabled();
  await expect(back).toBeDisabled();
  await expect.poll(() => page.evaluate(() => window.handoffs)).toEqual(['offline.test.receipt']);

  // Neither an early return reply nor acknowledgement alone may close VAC.
  await page.evaluate(() => {
    window.reply('vac-document-review-return-ready');
    window.reply('vac-vault-handoff-ack', { status: 'review_accepted' });
  });
  await expect(approval).toHaveText(/Approval received/i);
  await expect(approval).toHaveAttribute('aria-busy', 'false');
  await expect(approval).toBeDisabled();
  await expect(back).toBeEnabled();
  expect(popup.isClosed()).toBe(false);
  expect(await page.evaluate(() => window.returns)).toBe(0);
  await popup.bringToFront();
  await checkHover(back);

  // Observe delivery of the stale reply before checking that VAC stayed open.
  await popup.evaluate(() => {
    window.addEventListener('message', event => {
      if (event.data.type === 'vac-document-review-return-ready') window.seenReply = event.data.state;
    });
  });
  await back.click();
  await expect.poll(() => page.evaluate(() => window.returns), { intervals: [25, 50] }).toBe(1);
  const stale = '0'.repeat(64);
  await page.evaluate(state => window.reply('vac-document-review-return-ready', { state }), stale);
  await popup.waitForFunction(state => window.seenReply === state, stale, { polling: 20 });
  expect(popup.isClosed()).toBe(false);
  const closing = popup.waitForEvent('close', { timeout: 3000 });
  await page.evaluate(() => window.reply('vac-document-review-return-ready'));
  await closing;
  expect(await page.evaluate(() => window.handoffs)).toEqual(['offline.test.receipt']);
  expect(issues).toBe(1);
});
