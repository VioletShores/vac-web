// grant-page.test.js — task-grant-page-content-bound (F-1205 slice 3)
//
// grant.html is a plain HTML page (no bundler, no framework), so this follows the same
// source-extract pattern as confirmed-behaviors.test.js: pull the named top-level functions
// out of the shipped inline <script> by brace-counting, eval them standalone (no DOM needed —
// the functions under test are pure), and assert against fixtures.
//
// Run: node --test tests/grant-page.test.js

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SRC_PATH = path.join(__dirname, '..', 'grant.html');
const html = fs.readFileSync(SRC_PATH, 'utf8');

const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
assert.ok(inlineScripts.length >= 1, 'grant.html must have at least one inline <script>');
const src = inlineScripts.join('\n');

// Helper: extract a named top-level function body by brace-counting (same as
// tests/confirmed-behaviors.test.js's extractNamedFnBody).
function extractNamedFnBody(fnName) {
    const fnStart = src.indexOf('function ' + fnName + '(');
    assert.ok(fnStart >= 0, fnName + ' not found in grant.html inline script');
    let depth = 0, i = fnStart;
    while (i < src.length && depth === 0) { if (src[i] === '{') depth++; i++; }
    while (i < src.length) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') { depth--; if (!depth) { i++; break; } }
        i++;
    }
    return src.slice(fnStart, i);
}

function loadFn(fnName, ...deps) {
    const bodies = [fnName, ...deps].map(extractNamedFnBody).join('\n');
    const wrapper = `${bodies}\nreturn ${fnName};`;
    return new Function(wrapper)();
}

test('page loads without a JS syntax error (static check — no browser/jsdom available)', () => {
    const tmp = path.join(require('node:os').tmpdir(), 'grant-inline.js');
    fs.writeFileSync(tmp, src);
    assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', tmp]));
});

test('buildIssueBody matches the /v1/vat/issue IssueVATReq schema', () => {
    const buildIssueBody = loadFn('buildIssueBody');
    const user = { email: 'rob@example.com' };
    const token = 'tok_should_never_be_logged';
    const body = buildIssueBody(user, token);

    assert.equal(body.human_identity, 'rob@example.com');
    assert.equal(body.agent_id, 'athena-merge-lane');
    assert.deepEqual(body.resources, ['repo:VioletShores/athena']);
    assert.deepEqual(body.actions, ['merge']);
    assert.equal(body.verification_method, 'multi_modal');
    assert.equal(body.expiry_seconds, 86400);
    assert.equal(body.max_depth, 1);
    assert.equal(body.sensitivity, 'high');
    assert.deepEqual(body.context, { surface: 'grant', purpose: 'athena permit v1 merge scope' });
    assert.equal(body.authorising_session_token, token);
});

test('buildIssueBody never renders the session token — grant.html source must not interpolate it into innerHTML', () => {
    // Structural guard: the mint flow reads VAC.getToken() once and passes it straight into
    // fetch()'s JSON body; the *identifier* `token` must never appear as live code (only as
    // prose inside string literals, e.g. the explain-note copy) in any render*() function.
    const stripStrings = s => s.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, '');
    const renderFns = ['renderGate', 'renderMintCard', 'renderResult', 'renderMintError']
        .map(fn => stripStrings(extractNamedFnBody(fn))).join('\n');
    assert.ok(!/\btoken\b/.test(renderFns), 'a render function uses the bare `token` identifier outside of string literals — session token must never reach the DOM as live code');
});

test('isServerAttestedFull: server + full attestation is trusted', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    assert.equal(isServerAttestedFull({ attested_by: 'server', auth_level: 'full' }), true);
});

test('isServerAttestedFull: client_asserted attestation renders the warning path (not trusted)', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    assert.equal(isServerAttestedFull({ attested_by: 'client_asserted', auth_level: 'full' }), false);
});

test('isServerAttestedFull: server attestation at a non-full auth_level is not trusted', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    assert.equal(isServerAttestedFull({ attested_by: 'server', auth_level: 'quick' }), false);
});

test('isServerAttestedFull: missing/undefined block is not trusted', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    assert.equal(isServerAttestedFull(undefined), false);
    assert.equal(isServerAttestedFull({}), false);
});

test('isServerAttestedFull: server + full + explicit vac_assurance_level "L3" is trusted', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    assert.equal(isServerAttestedFull({ attested_by: 'server', auth_level: 'full' }, 'L3'), true);
});

test('isServerAttestedFull: server + full + a non-L3 vac_assurance_level is not trusted', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    assert.equal(isServerAttestedFull({ attested_by: 'server', auth_level: 'full' }, 'L2'), false);
});

test('isServerAttestedFull: server + full + no vac_assurance_level field at all is still trusted (older response shape)', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    assert.equal(isServerAttestedFull({ attested_by: 'server', auth_level: 'full' }, undefined), true);
});

// Fixture-driven: stubbed /v1/vat/issue responses, mirroring the real shape the endpoint
// returns — {jti, compact_jwt, claims, verify_url} — with the ceremony attestation nested
// at claims.vac_context.vac_authorisation and assurance level at claims.vac_assurance_level.
const FIXTURES = {
    serverFull: {
        jti: 'vat_grant_fixture_server_full',
        compact_jwt: 'eyJhbGciOiJFUzI1NiJ9.fixture.sig',
        verify_url: '/vat/verify/vat_grant_fixture_server_full',
        claims: {
            vac_assurance_level: 'L3',
            vac_context: {
                vac_authorisation: { attested_by: 'server', auth_level: 'full', assurance_basis: 'live_biometric' }
            }
        }
    },
    clientAsserted: {
        jti: 'vat_grant_fixture_client_asserted',
        compact_jwt: 'eyJhbGciOiJFUzI1NiJ9.fixture.sig',
        verify_url: '/vat/verify/vat_grant_fixture_client_asserted',
        claims: {
            vac_assurance_level: 'L3',
            vac_context: {
                vac_authorisation: { attested_by: 'client_asserted', auth_level: 'full' }
            }
        }
    },
    serverFullNotL3: {
        jti: 'vat_grant_fixture_server_full_not_l3',
        compact_jwt: 'eyJhbGciOiJFUzI1NiJ9.fixture.sig',
        verify_url: '/vat/verify/vat_grant_fixture_server_full_not_l3',
        claims: {
            vac_assurance_level: 'L2',
            vac_context: {
                vac_authorisation: { attested_by: 'server', auth_level: 'full' }
            }
        }
    }
};

test('sanitizeHref rejects javascript: and other non-http(s) schemes', () => {
    const sanitizeHref = loadFn('sanitizeHref', 'escapeHtml');
    assert.equal(sanitizeHref('javascript:alert(document.cookie)'), '');
    assert.equal(sanitizeHref('data:text/html,<script>alert(1)</script>'), '');
    assert.equal(sanitizeHref('vbscript:msgbox(1)'), '');
});

test('sanitizeHref allows same-origin relative paths and http(s) URLs', () => {
    const sanitizeHref = loadFn('sanitizeHref', 'escapeHtml');
    assert.equal(sanitizeHref('/vat/verify/vat_abc?intent=verify'), '/vat/verify/vat_abc?intent=verify');
    assert.equal(sanitizeHref('https://vac-system-production.up.railway.app/vat/verify/vat_abc'),
        'https://vac-system-production.up.railway.app/vat/verify/vat_abc');
    assert.equal(sanitizeHref('http://example.com/x'), 'http://example.com/x');
});

test('sanitizeHref rejects protocol-relative and double-slash paths', () => {
    const sanitizeHref = loadFn('sanitizeHref', 'escapeHtml');
    assert.equal(sanitizeHref('//evil.example.com/steal'), '');
});

test('errorMessageFromBody unwraps a FastAPI-style object/array detail instead of stringifying to [object Object]', () => {
    const errorMessageFromBody = loadFn('errorMessageFromBody');
    assert.equal(errorMessageFromBody({ detail: 'plain string' }, 400), 'plain string');
    assert.equal(errorMessageFromBody({ detail: { message: 'nested reason' } }, 400), 'nested reason');
    const arrayDetail = [{ loc: ['body', 'actions'], msg: 'field required', type: 'value_error' }];
    assert.equal(errorMessageFromBody({ detail: arrayDetail }, 422), JSON.stringify(arrayDetail));
    assert.equal(errorMessageFromBody({}, 500), 'HTTP 500');
});

test('fixture: server/full attestation nested at claims.vac_context.vac_authorisation is the trusted case', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    const vacAuth = FIXTURES.serverFull.claims.vac_context.vac_authorisation;
    const assuranceLevel = FIXTURES.serverFull.claims.vac_assurance_level;
    assert.equal(isServerAttestedFull(vacAuth, assuranceLevel), true);
});

test('fixture: client_asserted attestation must trip the warning path', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    const vacAuth = FIXTURES.clientAsserted.claims.vac_context.vac_authorisation;
    const assuranceLevel = FIXTURES.clientAsserted.claims.vac_assurance_level;
    assert.equal(isServerAttestedFull(vacAuth, assuranceLevel), false);
});

test('fixture: server/full attestation at a non-L3 assurance level must trip the warning path', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    const vacAuth = FIXTURES.serverFullNotL3.claims.vac_context.vac_authorisation;
    const assuranceLevel = FIXTURES.serverFullNotL3.claims.vac_assurance_level;
    assert.equal(isServerAttestedFull(vacAuth, assuranceLevel), false);
});

test('renderResult only emits a copy button when server-attested full (source-level check)', () => {
    const body = extractNamedFnBody('renderResult');
    assert.ok(/if\s*\(\s*trusted\s*&&\s*jti\s*\)/.test(body), 'copy button must be gated on the trusted (server+full) check');
    assert.ok(/not L3 - re-run the full ceremony/.test(body), 'warning copy must match the spec text exactly');
});

test('renderResult reads vac_authorisation from claims.vac_context, falling back to claims.context then top-level (source-level check)', () => {
    // Two conflicting claims exist about the real /v1/vat/issue response shape (see the comment
    // above renderResult in grant.html) — this checks both nested shapes are tried, not just one.
    const body = extractNamedFnBody('renderResult');
    assert.ok(
        /claims\.vac_context\s*&&\s*claims\.vac_context\.vac_authorisation/.test(body),
        'renderResult must read the attestation from claims.vac_context.vac_authorisation'
    );
    assert.ok(
        /claims\.context\s*&&\s*claims\.context\.vac_authorisation/.test(body),
        'renderResult must fall back to claims.context.vac_authorisation (the previously evidenced shape)'
    );
    assert.ok(
        /\|\|\s*data\.vac_authorisation/.test(body),
        'renderResult must fall back to a top-level vac_authorisation for older response shapes'
    );
});

test('fixture: attestation nested at claims.context (the older-evidenced shape) still resolves as trusted', () => {
    const isServerAttestedFull = loadFn('isServerAttestedFull');
    const legacyShape = {
        claims: {
            vac_assurance_level: 'L3',
            context: { vac_authorisation: { attested_by: 'server', auth_level: 'full' } }
        }
    };
    const vacAuth = (legacyShape.claims.vac_context && legacyShape.claims.vac_context.vac_authorisation) ||
        (legacyShape.claims.context && legacyShape.claims.context.vac_authorisation);
    assert.equal(isServerAttestedFull(vacAuth, legacyShape.claims.vac_assurance_level), true);
});

test('renderResult renders vac_assurance_level and, when present, assurance_basis (source-level check)', () => {
    const body = extractNamedFnBody('renderResult');
    assert.ok(/vac_assurance_level/.test(body), 'renderResult must render vac_assurance_level');
    assert.ok(/assurance_basis/.test(body), 'renderResult must render assurance_basis when present');
});

// ============================================================
// Second tap: by-vat merge permit, content-bound to merge-candidates (F-1205 slice 3)
// ============================================================

// Real response from GET https://api.athenapilot.ai/v1/mac/merge-candidates?repo=VioletShores/athena
// (curled 2026-08-25, live shape this fixture set is coded against):
// {"repo":"VioletShores/athena","candidates":[{"name":"task-alert-hygiene-verdict-s173",
//   "sha":"2d9eb66a705678923edfb64274aa2b23215aa3a4","pr":148,
//   "title":"alert hygiene: dedupe+recovery, orphan≠stall, calibration grace, outcome-class pushes",
//   "gates":{"status":"passed","source":"pr-comment"},"updated_at":"2026-08-25T02:55:54Z","ready":true},
//  {"name":"task-wa-parity-sentinel-s173","sha":"138568b0ee9d59634b25ac47e96b272dbf0bd7a0","pr":146,
//   "title":"F-1207 WA parity sentinel — live WA answer vs best frontier-with-search, nightly, alarmed",
//   "gates":{"status":"passed","source":"pr-comment"},"updated_at":"2026-08-25T02:57:19Z","ready":true}]}
const CANDIDATE_FIXTURES = {
    ready: {
        name: 'task-alert-hygiene-verdict-s173',
        sha: '2d9eb66a705678923edfb64274aa2b23215aa3a4',
        pr: 148,
        title: 'alert hygiene: dedupe+recovery, orphan≠stall, calibration grace, outcome-class pushes',
        gates: { status: 'passed', source: 'pr-comment' },
        updated_at: '2026-08-25T02:55:54Z',
        ready: true
    },
    unknown: {
        name: 'feature/risky-refactor',
        sha: '9f8e7d6c5b4a3928170695847362514031201f0',
        pr: 43,
        title: 'Refactor auth core',
        gates: { status: 'unknown', reason: 'checks still running' },
        ready: false
    },
    failed: {
        name: 'feature/broken-thing',
        sha: 'deadbeefcafefeed1234567890abcdef1234567',
        pr: 44,
        title: 'WIP: do not merge',
        gates: { status: 'failed', reason: 'CI red' },
        ready: false
    },
    // Older/alternate shape: no top-level `pr`/`ready` fields, name under `branch`, gate
    // status under `verdict` — must still resolve via the fallbacks.
    legacyShape: {
        branch: 'feature/oauth-fix',
        sha: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0',
        gates: { verdict: 'passed' }
    }
};

test('gatesStatus: reads gates.status, falling back to gates.verdict, then "unknown"', () => {
    const gatesStatus = loadFn('gatesStatus');
    assert.equal(gatesStatus({ status: 'passed' }), 'passed');
    assert.equal(gatesStatus({ verdict: 'passed' }), 'passed');
    assert.equal(gatesStatus({ status: 'failed', verdict: 'passed' }), 'failed');
    assert.equal(gatesStatus({}), 'unknown');
    assert.equal(gatesStatus(undefined), 'unknown');
});

test('isCandidateReady: ready:true preselects regardless of gate status', () => {
    const isCandidateReady = loadFn('isCandidateReady', 'gatesStatus');
    assert.equal(isCandidateReady({ ready: true, gates: { status: 'unknown' } }), true);
});

test('isCandidateReady: falls back to gates.status/verdict === "passed" when ready is absent', () => {
    const isCandidateReady = loadFn('isCandidateReady', 'gatesStatus');
    assert.equal(isCandidateReady({ gates: { status: 'passed' } }), true);
    assert.equal(isCandidateReady({ gates: { verdict: 'passed' } }), true);
    assert.equal(isCandidateReady({ gates: { status: 'unknown' } }), false);
    assert.equal(isCandidateReady({ gates: { status: 'failed' } }), false);
    assert.equal(isCandidateReady({}), false);
    assert.equal(isCandidateReady(undefined), false);
});

test('isCandidateReady: ready:false does not override a passing gate status', () => {
    const isCandidateReady = loadFn('isCandidateReady', 'gatesStatus');
    assert.equal(isCandidateReady({ ready: false, gates: { status: 'passed' } }), true);
});

test('shortSha truncates to 7 characters', () => {
    const shortSha = loadFn('shortSha');
    assert.equal(shortSha('a1b2c3d4e5f6'), 'a1b2c3d');
    assert.equal(shortSha(''), '');
    assert.equal(shortSha(undefined), '');
});

test('candidateRowHtml: a ready candidate is preselected (checked) and not greyed', () => {
    const candidateRowHtml = loadFn('candidateRowHtml', 'isCandidateReady', 'gatesStatus', 'shortSha', 'escapeHtml');
    const html = candidateRowHtml(CANDIDATE_FIXTURES.ready, 0);
    assert.ok(html.includes('checked'), 'ready candidate must be preselected');
    assert.ok(!html.includes('candidate-row-greyed'), 'ready candidate must not be greyed');
    assert.ok(html.includes('task-alert-hygiene-verdict-s173'), 'must render the name');
    assert.ok(html.includes('2d9eb66'), 'must render the short sha');
    assert.ok(html.includes('#148'), 'must render the PR number');
    assert.ok(html.includes('alert hygiene: dedupe+recovery'), 'must render the PR title');
    assert.ok(html.includes('passed'), 'must render the gates status');
});

test('candidateRowHtml: unknown/failed candidates are unchecked, greyed, and show the reason', () => {
    const candidateRowHtml = loadFn('candidateRowHtml', 'isCandidateReady', 'gatesStatus', 'shortSha', 'escapeHtml');
    for (const key of ['unknown', 'failed']) {
        const html = candidateRowHtml(CANDIDATE_FIXTURES[key], 0);
        assert.ok(!html.includes('checked'), key + ' candidate must not be preselected');
        assert.ok(html.includes('candidate-row-greyed'), key + ' candidate must be greyed');
        assert.ok(html.includes(CANDIDATE_FIXTURES[key].gates.reason), key + ' candidate must show its reason');
    }
});

test('candidateRowHtml: data-name/data-sha carry the exact name/sha for the POST body, not the shortened sha', () => {
    const candidateRowHtml = loadFn('candidateRowHtml', 'isCandidateReady', 'gatesStatus', 'shortSha', 'escapeHtml');
    const html = candidateRowHtml(CANDIDATE_FIXTURES.ready, 0);
    assert.ok(html.includes('data-name="task-alert-hygiene-verdict-s173"'));
    assert.ok(html.includes('data-sha="' + CANDIDATE_FIXTURES.ready.sha + '"'));
});

test('candidateRowHtml: falls back to `branch` for the name and `gates.verdict` for the status (legacy shape)', () => {
    const candidateRowHtml = loadFn('candidateRowHtml', 'isCandidateReady', 'gatesStatus', 'shortSha', 'escapeHtml');
    const html = candidateRowHtml(CANDIDATE_FIXTURES.legacyShape, 0);
    assert.ok(html.includes('data-name="feature/oauth-fix"'), 'must fall back to `branch` for the name');
    assert.ok(html.includes('checked'), 'must preselect via the gates.verdict fallback');
    assert.ok(html.includes('(no PR)'), 'must show (no PR) when `pr` is absent');
});

test('renderCandidateListHtml: renders a row per candidate from a stubbed response', () => {
    const renderCandidateListHtml = loadFn('renderCandidateListHtml', 'candidateRowHtml', 'isCandidateReady', 'gatesStatus', 'shortSha', 'escapeHtml');
    const html = renderCandidateListHtml([CANDIDATE_FIXTURES.ready, CANDIDATE_FIXTURES.unknown, CANDIDATE_FIXTURES.failed]);
    assert.ok(html.includes('task-alert-hygiene-verdict-s173'));
    assert.ok(html.includes('feature/risky-refactor'));
    assert.ok(html.includes('feature/broken-thing'));
    assert.equal((html.match(/candidate-checkbox/g) || []).length, 3);
});

test('renderCandidateListHtml: an empty candidate list renders a "no candidates" message and no checkboxes', () => {
    const renderCandidateListHtml = loadFn('renderCandidateListHtml', 'candidateRowHtml', 'isCandidateReady', 'gatesStatus', 'shortSha', 'escapeHtml');
    const html = renderCandidateListHtml([]);
    assert.ok(!html.includes('candidate-checkbox'));
    assert.ok(/no merge candidates/i.test(html));
});

test('buildGrantBody carries `vat` (not `vat_jti`) plus repo/branches/reason per the by-vat schema, content-bound to the given branches', () => {
    const buildGrantBody = loadFn('buildGrantBody');
    const user = { email: 'rob@example.com' };
    const vat = 'eyJhbGciOiJFUzI1NiJ9.fixture.sig';
    const nowIso = '2026-08-25T12:00:00.000Z';
    const branches = [{ name: 'feature/oauth-fix', sha: CANDIDATE_FIXTURES.legacyShape.sha }];
    const body = buildGrantBody(user, vat, branches, nowIso);

    assert.equal(body.vat, vat);
    assert.equal(body.vat_jti, undefined);
    assert.equal(body.repo, 'VioletShores/athena');
    assert.deepEqual(body.branches, branches);
    assert.equal(body.reason, 'granted from /grant by rob@example.com 2026-08-25T12:00:00.000Z');
});

test('buildGrantBody never silently defaults branches to an empty/wildcard list', () => {
    const buildGrantBody = loadFn('buildGrantBody');
    const user = { email: 'rob@example.com' };
    const branches = [{ name: 'a', sha: '1'.repeat(40) }, { name: 'b', sha: '2'.repeat(40) }];
    const body = buildGrantBody(user, 'vat', branches, '2026-08-25T12:00:00.000Z');
    assert.deepEqual(body.branches, branches);
    assert.equal(body.branches.length, 2);
});

test('isHumanRootedAuthority: the fleet literal "human-rooted" (backend/permits.py) is trusted; nothing else is', () => {
    const isHumanRootedAuthority = loadFn('isHumanRootedAuthority');
    // D-GRANT-PAGE-RESULT-PATHS: the page compared against 'human_rooted' while the route emits
    // 'human-rooted' — every genuine grant tripped the red banner. Both spellings now pass.
    assert.equal(isHumanRootedAuthority('human-rooted'), true);
    assert.equal(isHumanRootedAuthority('human_rooted'), true);
    assert.equal(isHumanRootedAuthority('shared-secret'), false);
    assert.equal(isHumanRootedAuthority('service_issued'), false);
    assert.equal(isHumanRootedAuthority(''), false);
    assert.equal(isHumanRootedAuthority(undefined), false);
});

// Live specimen shape of POST /v1/mac/authorizations/by-vat (athena backend/main.py ~5974):
// { permit: {...}, authority_class, vac_verdict, receipt } — id/expires_at nest under permit.
const LIVE_BY_VAT_RESPONSE = {
    permit: {
        id: 'permit_7f3a9c',
        repo: 'VioletShores/athena',
        expires_at: '2026-09-03T04:00:00+00:00',
        authority_class: 'human-rooted',
        vat_jti: 'jti_abc',
        scope: 'merge',
    },
    authority_class: 'human-rooted',
    vac_verdict: { valid: true },
    receipt: 'permit permit_7f3a9c granted for VioletShores/athena by rob@example.com',
};

test('permitResultFields reads id/expires_at from the nested permit and authority_class from the top level (live by-vat shape)', () => {
    const permitResultFields = loadFn('permitResultFields');
    const f = permitResultFields(LIVE_BY_VAT_RESPONSE);
    assert.equal(f.id, 'permit_7f3a9c');
    assert.equal(f.expiresAt, '2026-09-03T04:00:00+00:00');
    assert.equal(f.authorityClass, 'human-rooted');
});

test('permitResultFields tolerates a flattened/older shape and a missing body', () => {
    const permitResultFields = loadFn('permitResultFields');
    const flat = permitResultFields({ id: 'p1', expires_at: 'x', authority_class: 'shared-secret' });
    assert.deepEqual(flat, { id: 'p1', expiresAt: 'x', authorityClass: 'shared-secret' });
    const none = permitResultFields(undefined);
    assert.deepEqual(none, { id: '', expiresAt: '', authorityClass: '' });
});

test('a live human-rooted by-vat response must NOT trip the red not-human-rooted warning (D-GRANT-PAGE-RESULT-PATHS)', () => {
    const permitResultFields = loadFn('permitResultFields');
    const isHumanRootedAuthority = loadFn('isHumanRootedAuthority');
    assert.equal(isHumanRootedAuthority(permitResultFields(LIVE_BY_VAT_RESPONSE).authorityClass), true);
    const shared = Object.assign({}, LIVE_BY_VAT_RESPONSE, { authority_class: 'shared-secret', permit: Object.assign({}, LIVE_BY_VAT_RESPONSE.permit, { authority_class: 'shared-secret' }) });
    assert.equal(isHumanRootedAuthority(permitResultFields(shared).authorityClass), false, 'a shared-secret permit must still warn');
});

test('expiryNarration: aged (>24h) prior authority narrates the 24h expiry + no quick renewal + full ceremony', () => {
    const ttl = src.match(/var AUTHORITY_TTL_MS = ([^;]+);/);
    assert.ok(ttl && Function('return ' + ttl[1])() === 24 * 60 * 60 * 1000, 'AUTHORITY_TTL_MS is 24h');
    const expiryNarration = new Function('var AUTHORITY_TTL_MS = ' + ttl[1] + ';\n' + extractNamedFnBody('expiryNarration') + '\nreturn expiryNarration;')();
    const now = Date.parse('2026-09-02T10:00:00Z');
    const H = 60 * 60 * 1000;
    const aged = expiryNarration({ had: true, ts: now - 25 * H }, now);
    assert.match(aged, /expired after 24 hours/);
    assert.match(aged, /Quick renewal is not yet enabled/);
    assert.match(aged, /full ceremony is required/);
    const rejected = expiryNarration({ had: true, ts: now - 2 * H }, now);
    assert.match(rejected, /no longer valid/);
    assert.match(rejected, /Quick renewal is not yet enabled, so a full ceremony is required/);
    assert.equal(expiryNarration({ had: false, ts: 0 }, now), '');
    assert.equal(expiryNarration(null, now), '');
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(aged + rejected), 'no emoji in the narration');
});

test('priorAuthoritySnapshot reads vac_verified.timestamp / vac_last_verified.ts / vac_session without touching tokens', () => {
    const priorAuthoritySnapshot = loadFn('priorAuthoritySnapshot');
    const store = (map) => ({ getItem: (k) => (k in map ? map[k] : null) });
    assert.deepEqual(priorAuthoritySnapshot(store({})), { had: false, ts: 0 });
    assert.deepEqual(priorAuthoritySnapshot(store({ vac_verified: JSON.stringify({ timestamp: 1000, authResult: { session_token: 'secret' } }) })), { had: true, ts: 1000 });
    assert.deepEqual(priorAuthoritySnapshot(store({ vac_last_verified: JSON.stringify({ ts: 2000 }) , vac_verified: JSON.stringify({ timestamp: 1500 }) })), { had: true, ts: 2000 });
    assert.deepEqual(priorAuthoritySnapshot(store({ vac_session: 'tok' })), { had: true, ts: 0 });
    assert.deepEqual(priorAuthoritySnapshot(store({ vac_verified: '{not json' })), { had: true, ts: 0 });
});

test('renderGate narrates an expired prior authority in a dark gold-accented note (source-level check)', () => {
    const body = extractNamedFnBody('renderGate');
    assert.ok(/function renderGate\(insufficientTier, narration\)/.test(body), 'renderGate must accept the narration');
    assert.ok(/id="expiryNote"/.test(body), 'narration renders into #expiryNote');
    assert.ok(/escapeHtml\(narration\)/.test(body), 'narration text must be escaped');
    assert.ok(/\.expiry-note\{[^}]*border-left:3px solid var\(--gold\)/.test(html), 'expiry note uses the gold accent');
    const boot = extractNamedFnBody('checkSessionAndRender');
    assert.ok(/priorAuthoritySnapshot\(localStorage\)/.test(boot), 'boot snapshots the prior authority before bridging');
    assert.ok(/renderGate\(false, narration\)/.test(boot), 'a failed session check renders the narration');
    assert.ok(/removeItem\('vac_verified'\)/.test(boot), 'an aged ceremony blob is purged before bridging');
});

test('page copy says VRT (Verifiable Root Token), never VAT; ids, endpoints and response keys are untouched', () => {
    assert.ok(html.includes('Mint merge-scope VRT'), 'mint button copy');
    assert.ok(html.includes('Merge-scope VRT minted'), 'mint result heading');
    assert.ok(html.includes('merge-scope VRT (Verifiable Root Token)'), 'the acronym is expanded once');
    assert.ok(!/\bVAT\b/.test(html), 'no bare VAT word anywhere in grant.html (F-804 rename)');
    assert.ok(html.includes("id=\"mintBtn\""), 'mintBtn id untouched');
    assert.ok(html.includes("id=\"jtiBox\""), 'jtiBox id untouched');
    assert.ok(html.includes('/v1/mac/authorizations/by-vat'), 'by-vat endpoint untouched');
    assert.ok(html.includes('/v1/vat/issue'), 'issue endpoint untouched');
    assert.ok(html.includes("'/vat/verify/'"), 'verify URL untouched');
    assert.ok(/vat: vat,/.test(html), 'by-vat request key untouched');
    assert.ok(/\.page-shell\{background:var\(--bg\)!important/.test(html), '.page-shell stays dark');
    assert.ok(/a\{color:var\(--gold\);\}/.test(html) && /--gold:#C9A227/.test(html), 'links are gold #C9A227');
});

test('renderResult only shows the second (grant) card after a trusted mint (source-level check)', () => {
    const body = extractNamedFnBody('renderResult');
    assert.ok(
        /if\s*\(\s*trusted\s*&&\s*data\.compact_jwt\s*\)\s*\{\s*renderGrantCard\(/.test(body),
        'renderGrantCard must be gated on the trusted (server+full+L3) check, not called unconditionally'
    );
});

test('renderGrantCard fetches merge-candidates and starts with Grant disabled (source-level check)', () => {
    const cardBody = extractNamedFnBody('renderGrantCard');
    assert.ok(/id="grantBtn"[^>]*\bdisabled\b/.test(cardBody), 'Grant button must start disabled, before any candidates have loaded');
    assert.ok(/loadMergeCandidates\(\)/.test(cardBody), 'renderGrantCard must kick off the merge-candidates fetch');

    const loadBody = extractNamedFnBody('loadMergeCandidates');
    assert.ok(/ATHENA_API\s*\+\s*'\/v1\/mac\/merge-candidates\?repo='/.test(loadBody), 'must fetch ATHENA_API + /v1/mac/merge-candidates?repo=...');
    assert.ok(/VioletShores%2Fathena|VioletShores\/athena/.test(loadBody), 'must scope the request to VioletShores/athena');
});

test('unwrapCandidates: unwraps {candidates: [...]} (the live shape), falling back to a bare array', () => {
    const unwrapCandidates = loadFn('unwrapCandidates');
    assert.deepEqual(unwrapCandidates({ repo: 'VioletShores/athena', candidates: [CANDIDATE_FIXTURES.ready] }), [CANDIDATE_FIXTURES.ready]);
    assert.deepEqual(unwrapCandidates([CANDIDATE_FIXTURES.ready]), [CANDIDATE_FIXTURES.ready]);
    assert.deepEqual(unwrapCandidates({}), []);
    assert.deepEqual(unwrapCandidates(null), []);
});

test('loadMergeCandidates unwraps the response via unwrapCandidates rather than reading data.candidates directly (source-level check)', () => {
    const loadBody = extractNamedFnBody('loadMergeCandidates');
    assert.ok(/unwrapCandidates\(data\)/.test(loadBody), 'loadMergeCandidates must unwrap the response through unwrapCandidates');
});

test('a 404 (or any failure) from merge-candidates disables Grant and shows the unavailable message, never falling back to all-branches (source-level check)', () => {
    const loadBody = extractNamedFnBody('loadMergeCandidates');
    assert.ok(/r\.status\s*===\s*404/.test(loadBody), 'must special-case a 404 from the route');
    assert.ok(/renderCandidatesUnavailable/.test(loadBody), 'must route both 404 and other failures to renderCandidatesUnavailable');

    const unavailableBody = extractNamedFnBody('renderCandidatesUnavailable');
    assert.ok(/no candidate list available yet/.test(unavailableBody), 'unavailable message must match the spec text');
    assert.ok(/btn\.disabled\s*=\s*true/.test(unavailableBody), 'Grant must be disabled when candidates are unavailable');
});

test('updateGrantButtonState disables Grant unless at least one candidate checkbox is checked (source-level check)', () => {
    const body = extractNamedFnBody('updateGrantButtonState');
    assert.ok(/candidate-checkbox:checked/.test(body));
    assert.ok(/length\s*===\s*0/.test(body));
});

test('grantAuthority reads checked candidate checkboxes into {name, sha} pairs from data-name/data-sha and posts them as branches (source-level check)', () => {
    assert.ok(/ATHENA_API\s*=\s*'https:\/\/api\.athenapilot\.ai'/.test(src), 'ATHENA_API must be set to https://api.athenapilot.ai');
    const body = extractNamedFnBody('grantAuthority');
    assert.ok(/ATHENA_API\s*\+\s*'\/v1\/mac\/authorizations\/by-vat'/.test(body), 'grantAuthority must POST to ATHENA_API + /v1/mac/authorizations/by-vat');
    assert.ok(/candidate-checkbox/.test(body), 'grantAuthority must read the checked candidate checkboxes');
    assert.ok(/getAttribute\('data-name'\)/.test(body) && /getAttribute\('data-sha'\)/.test(body), 'grantAuthority must build branches from data-name/data-sha, not re-derive them');
    assert.ok(/if\s*\(\s*!branches\.length\s*\)\s*return/.test(body), 'grantAuthority must no-op (never POST) when no valid branch is selected, i.e. never send branches:[]');
});

test('grantAuthority drops any checked candidate whose data-name/data-sha is empty before counting it toward the never-empty guard (source-level check)', () => {
    const body = extractNamedFnBody('grantAuthority');
    assert.ok(
        /\.filter\(function\s*\(b\)\s*\{\s*return\s*b\.name\s*&&\s*b\.sha;\s*\}\)/.test(body),
        'grantAuthority must filter out branches with an empty name or sha, not just count checked boxes, so a malformed candidate response cannot slip an empty pair into the POST'
    );
});

test('the compact_jwt/vat never reaches localStorage — grant-flow functions must not reference storage', () => {
    const fns = ['renderGrantCard', 'grantAuthority', 'renderGrantResult', 'buildGrantBody', 'loadMergeCandidates']
        .map(fn => extractNamedFnBody(fn)).join('\n');
    assert.ok(!/localStorage/.test(fns), 'a grant-flow function references localStorage — the vat must stay in memory only');
});

test('the compact_jwt/vat is never rendered — grant-flow render functions must not interpolate it into innerHTML', () => {
    // renderGrantCard legitimately holds `vat` as a parameter so its click handler can forward
    // it to grantAuthority(user, vat) — that's the "in memory only" plumbing, not rendering.
    // What must never happen is `vat` being interpolated into the HTML string it builds, and
    // renderGrantResult/renderGrantError (which only ever see the server's response/an error
    // message) must not reference it at all.
    const stripStrings = s => s.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, '');
    const noVatFns = ['renderGrantResult', 'renderGrantError']
        .map(fn => stripStrings(extractNamedFnBody(fn))).join('\n');
    assert.ok(!/\bvat\b/.test(noVatFns), 'renderGrantResult/renderGrantError must not reference `vat` — the server response never round-trips it');

    const cardBody = extractNamedFnBody('renderGrantCard');
    const htmlBuildSection = cardBody.slice(cardBody.indexOf('el.innerHTML'), cardBody.indexOf('stageEl.appendChild'));
    assert.ok(!/\bvat\b/.test(stripStrings(htmlBuildSection)), 'renderGrantCard must not interpolate `vat` into the card HTML it builds');
});

test('renderGrantResult renders permit id, authority_class, expires_at, the granted branch@sha list, and the exact explain line', () => {
    const body = extractNamedFnBody('renderGrantResult');
    assert.ok(/permitResultFields\(data\)/.test(body), 'must read the live nested permit shape via permitResultFields');
    assert.ok(/permitId/.test(body), 'must render the permit id');
    assert.ok(/authority_class/.test(body), 'must render authority_class');
    assert.ok(/expires_at/.test(body), 'must render expires_at');
    assert.ok(/!humanRooted/.test(body), 'a non-human-rooted authority_class must trip a warning');
    assert.ok(/grantedBranches\.map/.test(body), 'must render the list of granted branches');
    assert.ok(
        /'These ' \+ grantedBranches\.length \+ ' branches at these exact SHAs may be merged by the fleet before ' \+ expiresAt \+ '; any new commit on them needs a new grant\.'/.test(body),
        'explain line must match the spec text exactly'
    );
});

test('vercel.json has a rewrite for /grant -> /grant.html', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
    const match = vercel.rewrites.find(r => r.source === '/grant');
    assert.ok(match, '/grant rewrite missing from vercel.json');
    assert.equal(match.destination, '/grant.html');
});

// Full inline script and synthetic DOM. The fakes never send requests or create a session.
const single = {
    repo: 'VioletShores/athena', task: 4049, release: 'owner-only:1227:2323:4049',
    name: 'task-m2-de30cb-fix-link-preservation-in-backendwaformat',
    sha: '7484a66e2eab99b0c8511c9b3e4c12c05793571d'
};
const waitForPage = () => new Promise(resolve => setImmediate(resolve));
async function scopedPage({pathname='/grant',search='?review=4049',level='full',edit=()=>{},lost=false,opener=null,source=src}={}) {
    const calls = [], ui = {};
    const location = {pathname,search};
    const events = {}, timers = [];
    const popup = {location,opener,closed:false,close(){this.closed=true},
        addEventListener(kind,listener){events[kind]=listener}};
    const classes = new Set();
    const document = {documentElement:{classList:classes},getElementById(id) {
        return ui[id] ??= {hidden:id==='ownerReturn'||id==='ownerGrant',
            disabled:id==='ownerMint'||id==='ownerGrant',
            setAttribute(k,v){this[k]=v}, addEventListener(k,f){this[k]=f}};
    }};
    const user = {auth_level:level,email:'owner@example.invalid'};
    const VAC = {isAuthenticated:async()=>true,getUser:()=>user,getToken:()=>'offline-session'};
    const localStorage = {getItem:()=>null,setItem(){throw Error('unexpected write')}};
    const candidate = {repo:single.repo,stale:false,candidates:[
        {name:single.name,sha:single.sha,pr:2323,ready:true,mergeable:true,gates:{status:'passed',receipt_id:2664},
         task_id:4049,base:'main',base_sha:'4a8036064ce2db0a5bb7c22b5cc0baaaaf5c775a',
         repo:single.repo,conditions:single.release}]};
    const now = Math.floor(Date.now()/1000);
    const issue = {jti:'sample-id',compact_jwt:'offline.credential.only',claims:{jti:'sample-id',
        aud:'vacprotocol.org',sub:'agent:athena-merge-lane',iat:now,exp:now+1800,
        vac_max_depth:0,vac_parent_jti:null,vac_delegation_depth:0,vac_assurance_level:'L3',
        vac_scope:{actions:['merge'],resources:['repo:'+single.repo],exclusions:[],constraints:{}},
        vac_context:{surface:'grant',purpose:'athena permit v1 merge scope',release:single.release,
            vac_authorisation:{attested_by:'server',auth_level:'full',assurance_basis:'session:full',
                authorised_email:user.email}}}};
    const receipt = {permit:{id:7,task_id:single.task,conditions:single.release,repo:single.repo,
        vat_jti:'sample-id',status:'active',required_assurance:'L3',
        expires_at:new Date((now+1800)*1000).toISOString(),
        scope:'merge',branches:[{name:single.name,sha:single.sha}],authority_class:'human-rooted'}};
    edit({candidate,issue,receipt});
    const fetch = async (url,options={}) => {
        calls.push({url,method:options.method||'GET',body:options.body&&JSON.parse(options.body)});
        if (lost && url.includes('/by-vat')) throw Error('offline.credential.only');
        if (lost === 'candidate' && url.includes('verified-merge')) throw Error('unavailable');
        const payload = url.includes('merge-candidates') || url.includes('verified-merge') ? candidate : url.includes('vat/issue') ? issue : receipt;
        return {ok:true,json:async()=>payload};
    };
    new Function('window','document','VAC','localStorage','fetch','setTimeout',source)(
        popup,document,VAC,localStorage,fetch,fn=>timers.push(fn));
    await waitForPage();
    return {ui,location,calls,popup,events,timers,classes};
}

test('owner review uses the VAC Verify mark and teal controls from sign-in through return',async()=>{
    const auth = fs.readFileSync(path.join(__dirname,'..','auth.html'),'utf8');
    const reviewHeader = html.match(/<header class="nav review-only">[\s\S]*?<\/header>/)[0];
    for (const page of [auth,reviewHeader]) {
        assert.match(page,/src="\/branding\/vac-logo-icon-dark\.png"/);
        assert.match(page,/VAC <span>VERIFY<\/span>/);
    }
    assert.doesNotMatch(reviewHeader,/<svg/);
    assert.match(html,/\.owner-review \.standard-only\{display:none\}/);
    assert.match(html,/\.owner-review \.btn\{[^}]+background:var\(--teal\)/);
    assert.match(html,/\.owner-review \.btn:focus-visible/);
    assert.doesNotMatch(html,/Back to the demo/);
    for (const level of ['quick','full']) {
        const {classes,ui} = await scopedPage({level});
        assert.ok(classes.has('owner-review'));
        assert.equal(ui.pageTitle.textContent,'Review merge #2323');
        assert.equal(ui.themeColor.content,'#0D1117');
        if (level==='quick') assert.match(ui.stage.innerHTML,/Continue to merge review #2323 →/);
        else assert.doesNotMatch(ui.stage.innerHTML,/btn-gold/);
    }
    const standard = await scopedPage({search:'',level:'quick'});
    assert.ok(!standard.classes.has('owner-review'));
    assert.match(standard.ui.stage.innerHTML,/Continue to merge review →/);
});

test('owner release retains full ceremony and returns to this decision, without broadening ordinary grant', async()=>{
    const gated = await scopedPage({level:'quick'});
    assert.equal(gated.calls.length,0);
    gated.ui.startCeremonyBtn.click();
    assert.equal(gated.location.href,'/auth?return=%2Fgrant%3Freview%3D4049');
    const other = await scopedPage({search:''});
    assert.equal(other.calls.length,0);
    assert.ok(other.ui.mintBtn);
    assert.equal(other.ui.ownerMint,undefined);
    for (const route of [{pathname:'/grant.html'},{search:'?review=4049&review=8'},{search:'?review=4049&extra=true'}]) {
        const ambiguous = await scopedPage(route);
        assert.equal(ambiguous.calls.length,0);
        assert.equal(ambiguous.ui.mintBtn,undefined);
        assert.equal(ambiguous.ui.ownerMint,undefined);
        assert.match(ambiguous.ui.stage.innerHTML,/Reopen task/);
    }
});

test('owner release requires separate mint and grant clicks for exactly one revision', async()=>{
    const {ui,calls} = await scopedPage();
    assert.deepEqual(calls.map(c=>[c.method,c.url]),[
        ['GET','https://api.athenapilot.ai/v1/mac/merge-candidates?repo=VioletShores%2Fathena&review=4049']]);
    assert.ok(ui.stage.innerHTML.includes(single.name) && ui.stage.innerHTML.includes(single.sha));
    assert.match(ui.stage.innerHTML,/PR #2323/);
    assert.doesNotMatch(ui.stage.innerHTML,/candidate-checkbox/);
    assert.equal(ui.ownerMint.disabled,false);
    assert.ok(ui.ownerGrant.disabled && ui.ownerGrant.hidden);
    await ui.ownerGrant.click();
    assert.equal(calls.length,1);
    const preparing = ui.ownerMint.click();
    assert.ok(ui.ownerMint.disabled);
    assert.equal(ui.ownerMint['aria-busy'],'true');
    await Promise.all([preparing,ui.ownerMint.click()]);
    assert.equal(calls.length,2);
    assert.equal(calls[1].url,'https://vac-system-production.up.railway.app/v1/vat/issue');
    assert.equal(calls[1].method,'POST');
    const mint = calls[1].body;
    assert.equal(mint.authorising_session_token,'offline-session');
    assert.equal(mint.max_depth,0);
    assert.equal(mint.expiry_seconds,1800);
    assert.deepEqual(mint.actions,['merge']);
    assert.deepEqual(mint.resources,['repo:'+single.repo]);
    assert.deepEqual(mint.context,{surface:'grant',purpose:'athena permit v1 merge scope',release:single.release});
    assert.equal(ui.ownerGrant.disabled,false);
    assert.equal(ui.ownerGrant.hidden,false);
    const approving = ui.ownerGrant.click();
    assert.ok(ui.ownerGrant.disabled);
    assert.equal(ui.ownerGrant['aria-busy'],'true');
    assert.match(ui.ownerGrant.textContent,/Sending/);
    await Promise.all([approving,ui.ownerGrant.click()]);
    await ui.ownerGrant.click();
    assert.equal(calls.length,3);
    assert.equal(calls[2].url,'https://api.athenapilot.ai/v1/mac/authorizations/by-vat?review=4049');
    assert.equal(calls[2].method,'POST');
    const grant = calls[2].body;
    assert.deepEqual(Object.keys(grant).sort(),['branches','conditions','reason','repo','task_id','vat']);
    assert.equal(grant.vat,'offline.credential.only');
    assert.equal(grant.repo,single.repo);
    assert.equal(grant.task_id,single.task);
    assert.equal(grant.conditions,single.release);
    assert.deepEqual(grant.branches,[{name:single.name,sha:single.sha}]);
    assert.equal(ui.ownerGrant['aria-busy'],'false');
    assert.match(ui.ownerGrant.textContent,/Approval received/);
    assert.match(ui.ownerStatus.textContent,/permit #7 for PR #2323/);
    assert.equal(ui.ownerReturn.hidden,false);
    assert.match(ui.stage.innerHTML,/href="https:\/\/api\.athenapilot\.ai\/document-review\/4049"/);
    assert.doesNotMatch(JSON.stringify(ui),/offline-session|offline\.credential\.only/);
    assert.match(html,/\.owner-merge .*:hover/);
    assert.match(html,/\.owner-merge .*:active/);
});

// The server supplies all coordinates except the selected task. Exercise the
// actual page, including its strict interpretation of that server response.
const queryRelease={packet:1229,task:4567,pr:3456,receipt:8765,repo:single.repo,
    name:'query-test',sha:'a'.repeat(40),base:'b'.repeat(40),
    release:'owner-only:1229:3456:4567:'+'a'.repeat(40)+':'+'b'.repeat(40)+':8765'};
function queryPage(options={},change=()=>{}){
    const q=queryRelease;
    return scopedPage({search:'?review='+q.task,...options,edit:({candidate,issue,receipt})=>{
        Object.assign(candidate.candidates[0],{name:q.name,sha:q.sha,packet_id:q.packet,task_id:q.task,pr:q.pr,
            base_sha:q.base,conditions:q.release,gates:{status:'passed',receipt_id:q.receipt}});
        issue.claims.vac_context.release=q.release;
        Object.assign(receipt.permit,{task_id:q.task,conditions:q.release,branches:[{name:q.name,sha:q.sha}]});
        change(candidate.candidates[0],issue,receipt.permit,candidate);
    }});
}
test('the reviewed query task never falls back to a broad grant while its PR is pending',async()=>{
    for (const task of [4048,4051,4056,4567]) {
        const {ui,calls}=await scopedPage({search:'?review='+task});
        assert.equal(calls.length,1);assert.equal(ui.mintBtn,undefined);
        assert.equal(ui.ownerMint,undefined);assert.ok(ui.stage.innerHTML.includes('Reopen task #'+task));
    }
    const lost=await queryPage({lost:'candidate'});
    assert.equal(lost.calls.length,1);assert.equal(lost.ui.mintBtn,undefined);
    assert.equal(lost.ui.ownerMint,undefined);assert.match(lost.ui.stage.innerHTML,/Reopen task #4567/);
});
test('ambiguous selectors never start a ceremony or open the fleet',async()=>{
    for (const search of ['?review=', '?review=0', '?review=+1', '?review=-5','?review=1.5',
        '?review=04567','?review=1e3','?review=9007199254740992','?review=%34','?review=4567&',
        '?review=4567&review=4567','?review=4567&sha=other','?revie%77=4567','?review']) {
        const {ui,calls}=await queryPage({search,level:'quick'});
        assert.equal(calls.length,0);assert.equal(ui.mintBtn,undefined);
        assert.equal(ui.startCeremonyBtn,undefined);assert.match(ui.stage.innerHTML,/Reopen task/);
    }
    assert.equal(fs.readFileSync(path.join(__dirname,'..','verified-merge-v1.txt'),'utf8').trim(),'owner-verified-merge-v1');
});
test('verified task requires exactly one fresh, scoped and passing candidate before mint',async()=>{
    for (const edit of [
        (r,i,p,d)=>d.candidates.push(r), (r,i,p,d)=>d.candidates=[], (r,i,p,d)=>d.stale=true,
        (r,i,p,d)=>d.repo='other', r=>r.repo='other', r=>r.ready=false, r=>r.mergeable=false,
        r=>r.base='staging', r=>r.gates.status='queued', r=>r.gates=null, r=>r.name='main',
        r=>r.name='<img>', r=>r.name='../query', r=>r.name='query.lock',r=>r.name='',
        r=>r.packet_id='1229', r=>r.task_id=4568, r=>r.sha='a'.repeat(39),
        r=>r.packet_id=1230, r=>r.pr=3457, r=>r.gates.receipt_id=8766, r=>r.sha='b'.repeat(40),
        r=>r.conditions='owner-only:1229:3456:4567'
    ]) {
        const {ui,calls}=await queryPage({},edit);
        assert.equal(calls.length,1);assert.equal(ui.ownerMint,undefined);assert.equal(ui.mintBtn,undefined);
        assert.doesNotMatch(ui.stage.innerHTML,/<img>/);
    }
});
test('one new owner-only release returns to the matched task and grants exactly its original work',async()=>{
    const gated=await queryPage({level:'quick'});
    assert.equal(gated.calls.length,0);gated.ui.startCeremonyBtn.click();
    assert.equal(gated.location.href,'/auth?return=%2Fgrant%3Freview%3D4567');
    const posted=[],opener={closed:false,focus(){},postMessage:(m,o)=>posted.push([m,o])};
    const {ui,classes,calls,popup,events}=await queryPage({opener});
    assert.ok(classes.has('owner-review'));assert.equal(ui.pageTitle.textContent,'Review merge #3456');
    assert.equal(ui.packetLabel.textContent,'Athena · Packet #1229');
    assert.match(ui.stage.innerHTML,/Preserve final underscores in link query values/);
    assert.ok(ui.stage.innerHTML.includes(queryRelease.base));
    assert.match(ui.stage.innerHTML,/Verification receipt.*#8765/);
    assert.match(ui.stage.innerHTML,/document-review\/4567/);
    assert.doesNotMatch(ui.stage.innerHTML,/4049|2323|1227|candidate-checkbox/);
    assert.match(ui.stage.innerHTML,/excludes deployment, future grants and all other merges/);
    assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.athenapilot.ai/v1/owner/verified-merge/4567');
    await ui.ownerMint.click();assert.equal(calls[1].body.context.release,queryRelease.release);
    assert.equal(calls[1].body.max_depth,0);assert.equal(calls[1].body.expiry_seconds,1800);
    await Promise.all([ui.ownerGrant.click(),ui.ownerGrant.click()]);
    assert.equal(calls.length,3);assert.match(calls[2].url,/by-vat[?]review=4567$/);
    assert.equal(calls[2].body.task_id,4567);assert.equal(calls[2].body.conditions,queryRelease.release);
    assert.deepEqual(calls[2].body.branches,[{name:queryRelease.name,sha:queryRelease.sha}]);
    assert.match(ui.ownerStatus.textContent,/permit #7 for PR #3456/);
    const origin='https://api.athenapilot.ai';
    assert.deepEqual(posted,[[{type:'vac-owner-merge-return',task_id:4567},origin]]);
    const ack={origin,source:opener,data:{type:'vac-owner-merge-return-ready',task_id:4049}};
    events.message(ack);assert.equal(popup.closed,false);
    events.message({...ack,data:{...ack.data,task_id:4567}});assert.equal(popup.closed,true);
});
test('the query release cannot use an earlier branch, gate, grant or return URL',async()=>{
    for(const search of ['?review=4567&review=4049','?review=4567&pr=4567','?review=4567&review=4567']){
        const p=await queryPage({search});assert.equal(p.calls.length,0);assert.equal(p.ui.mintBtn,undefined);
    }
    for(const edit of [r=>r.name=single.name,r=>r.sha=single.sha,r=>r.task_id=4049,
        r=>r.pr=2323,r=>r.gates.receipt_id=2664,r=>r.conditions=single.release,r=>r.base_sha='e'.repeat(40)]){
        const p=await queryPage({},edit);assert.equal(p.calls.length,1);assert.equal(p.ui.ownerMint,undefined);
    }
    const badRoot=await queryPage({},(r,i)=>i.claims.vac_context.release=single.release);
    await badRoot.ui.ownerMint.click();assert.ok(badRoot.ui.ownerGrant.disabled);
    const badPermit=await queryPage({},(r,i,p)=>p.task_id=4049);
    await badPermit.ui.ownerMint.click();await badPermit.ui.ownerGrant.click();
    assert.match(badPermit.ui.ownerGrant.textContent,/unconfirmed/);
});

test('a different verified task binds its own signed scope and never retries a lost receipt',async()=>{
    const release='owner-only:1362:4555:5324:'+'c'.repeat(40)+':'+'d'.repeat(40)+':8902';
    const {ui,calls}=await queryPage({search:'?review=5324',lost:true},(r,i)=>{
        Object.assign(r,{task_id:5324,packet_id:1362,pr:4555,sha:'c'.repeat(40),base_sha:'d'.repeat(40),
            name:'task-m2-abcdef-unicode-formatter',conditions:release,gates:{status:'passed',receipt_id:8902}});
        i.claims.vac_context.release=release;
    });
    assert.equal(ui.packetLabel.textContent,'Athena · Packet #1362');
    assert.match(ui.stage.innerHTML,/Merge the verified change/);
    assert.doesNotMatch(ui.stage.innerHTML,/WhatsApp|underscores/);
    assert.equal(calls.length,1);
    await ui.ownerMint.click();
    assert.equal(calls.length,2);
    assert.equal(calls[1].body.context.release,release);
    await ui.ownerGrant.click();await ui.ownerGrant.click();
    assert.equal(calls.length,3);assert.equal(calls[2].body.conditions,release);
    assert.match(ui.ownerGrant.textContent,/unconfirmed/);
    assert.equal(ui.ownerReturn.hidden,false);
});

test('owner release refuses stale, wrong, ambiguous or unready candidates before mint', async()=>{
    for (const edit of [
        c=>c.repo='other',c=>c.stale=true,c=>c.candidates=[],c=>c.candidates.push(c.candidates[0]),
        c=>c.candidates[0].name='wrong',c=>c.candidates[0].pr=2324,c=>c.candidates[0].sha='b'.repeat(40),
        c=>c.candidates[0].ready=false,c=>c.candidates[0].mergeable=false,
        c=>c.candidates[0].gates.status='failed',c=>c.candidates[0].task_id=11,
        c=>delete c.candidates[0].conditions,c=>c.candidates[0].base_sha='0'.repeat(40),
        c=>c.candidates[0].gates.receipt_id=2665]) {
        const {ui,calls} = await scopedPage({edit:({candidate})=>edit(candidate)});
        assert.equal(calls.length,1);
        assert.ok(ui.ownerMint.disabled && ui.ownerGrant.disabled);
        assert.equal(ui.ownerMint.click,undefined);
        assert.match(ui.ownerStatus.textContent,/could not confirm.*already approved.*check the current status/);
        assert.doesNotMatch(ui.ownerStatus.textContent,/No merge was requested|No merge has been approved/);
        assert.ok(ui.ownerMint.hidden && !ui.ownerReturn.hidden);
    }
});

test('owner release requires server attestation and the exact non-delegable root', async()=>{
    for (const edit of [
        c=>c.vac_context.vac_authorisation.attested_by='client_asserted',
        c=>c.vac_context.vac_authorisation.authorised_email='other@example.invalid',
        c=>c.vac_assurance_level='L2',c=>c.vac_context.release='other',c=>c.vac_context.purpose='other',
        c=>c.vac_scope.resources.push('repo:other'),c=>c.vac_scope.actions.push('deploy'),
        c=>c.vac_scope.exclusions.push('other'),c=>c.vac_scope.constraints.other=true,c=>c.jti='other',
        c=>c.vac_max_depth=1,c=>c.vac_delegation_depth=1,c=>c.exp+=1,c=>c.iat+=100,c=>c.exp=c.iat,
        c=>{c.iat-=1900;c.exp-=1900}]) {
        const {ui,calls} = await scopedPage({edit:({issue})=>edit(issue.claims)});
        await ui.ownerMint.click();await ui.ownerGrant.click();
        assert.equal(calls.length,2);
        assert.ok(ui.ownerGrant.disabled);
        assert.match(ui.ownerStatus.textContent,/No merge approval was sent/);
    }
});

test('lost acknowledgement and mismatched permit do not confirm, retry or leak credentials', async()=>{
    for (const config of [{lost:true},{edit:({receipt})=>receipt.permit.task_id=999},
        {edit:({receipt})=>receipt.permit.branches.push({name:'other',sha:single.sha})},
        {edit:({receipt})=>receipt.permit.authority_class='shared-secret'},
        {edit:({receipt})=>receipt.permit.vat_jti='wrong-root'},
        {edit:({receipt})=>receipt.permit.status='revoked'},
        {edit:({receipt})=>receipt.permit.expires_at='2020-01-01T00:00:00Z'},
        {edit:({receipt})=>receipt.permit.expires_at='2100-01-01T00:00:00Z'},
        {edit:({receipt})=>receipt.permit.conditions='other'}]) {
        const posted=[];
        const opener={postMessage:(...args)=>posted.push(args)};
        const {ui,calls,popup}=await scopedPage({...config,opener});
        await ui.ownerMint.click();await ui.ownerGrant.click();await ui.ownerGrant.click();
        assert.equal(calls.length,3);
        assert.ok(ui.ownerGrant.disabled && !ui.ownerReturn.hidden);
        assert.match(ui.ownerGrant.textContent,/unconfirmed/);
        assert.deepEqual(posted,[]);
        assert.equal(popup.closed,false);
        assert.doesNotMatch(JSON.stringify(ui),/offline-session|offline\.credential\.only/);
    }
});

async function ownerPopup(config={}) {
    const origin='https://api.athenapilot.ai', posted=[];
    const opener={focused:0, focus(){this.focused++},postMessage:(message,target)=>posted.push([message,target])};
    const page=await scopedPage({...config,opener});
    const click=()=>{
        let intercepted=false;
        page.ui.ownerReturn.click({preventDefault(){intercepted=true}});
        return intercepted;
    };
    const ack={origin,source:opener,data:{type:'vac-owner-merge-return-ready',task_id:4049}};
    const expected=[[{type:'vac-owner-merge-return',task_id:4049},origin]];
    return {...page,posted,opener,click,ack,expected};
}

test('a confirmed permit signals Athena once and closes only after the original tab acknowledges',async()=>{
    const {ui,calls,popup,events,timers,posted,opener,click,ack,expected}=await ownerPopup();
    click();
    events.message(ack);
    await ui.ownerMint.click();
    assert.deepEqual(posted,[]);
    assert.equal(popup.closed,false);
    await ui.ownerGrant.click();
    assert.deepEqual(posted,expected);
    assert.match(ui.ownerReturn.textContent,/Returning/);
    assert.equal(opener.focused,0);
    click();click();
    await ui.ownerGrant.click();
    assert.deepEqual(posted,expected);
    for(const invalid of [{origin:'https://wrong.invalid'},{source:{}},{data:null},
        {data:{...ack.data,task_id:7}},{data:{...ack.data,type:'other'}}]) events.message({...ack,...invalid});
    assert.equal(popup.closed,false);
    assert.equal(opener.focused,0);
    events.message(ack);
    events.message(ack);
    timers.forEach(fn=>fn());
    assert.equal(popup.closed,true);
    assert.equal(opener.focused,1);
    assert.equal(calls.length,3);
});

test('a lost return acknowledgement leaves a normal link, with no second grant or late close',async()=>{
    const {ui,calls,popup,events,timers,posted,opener,click,ack,expected}=await ownerPopup();
    await ui.ownerMint.click();
    await ui.ownerGrant.click();
    timers.shift()();
    assert.match(ui.ownerReturnHelp.textContent,/Follow one request/);
    assert.match(ui.ownerStatus.textContent,/permit #7/);
    assert.equal(ui.ownerReturn.textContent,'Return to Athena');
    assert.equal(click(),false);
    events.message(ack);
    assert.equal(popup.closed,false);
    assert.equal(opener.focused,0);
    assert.deepEqual(posted,expected);
    assert.equal(calls.length,3);
});

test('opener unavailable before or after the receipt leaves a manual return and the confirmed status',async()=>{
    for(const mode of ['missing','closed','throw','closed before reply','changed','blocked close']) {
        const page=mode==='missing' ? await scopedPage() : await ownerPopup();
        const {ui,calls,popup,events,timers,posted,opener,click,ack}=page;
        await ui.ownerMint.click();
        if (mode==='closed') opener.closed=true;
        if (mode==='throw') opener.postMessage=()=>{throw Error('blocked')};
        await ui.ownerGrant.click();
        if (mode==='closed' || mode==='throw') assert.deepEqual(posted,[]);
        if (mode==='closed before reply') opener.closed=true;
        if (mode==='changed') popup.opener={};
        if (mode==='blocked close') popup.close=()=>{};
        if (ack) events.message(ack);
        timers.forEach(fn=>fn());
        assert.equal(popup.closed,false);
        assert.equal(calls.length,3);
        assert.equal(ui.ownerReturn.hidden,false);
        assert.match(ui.ownerStatus.textContent,/permit #7/);
        assert.match(ui.ownerReturnHelp.textContent,/Follow one request/);
        if (click) assert.equal(click(),false);
    }
});

test('unconfirmed attempts only return to the original Athena tab on a manual click',async()=>{
    for(const config of [{lost:true},{edit:({candidate})=>candidate.stale=true},
        {edit:({issue})=>issue.claims.vac_max_depth=1}]) {
        const {ui,calls,popup,events,posted,opener,click,ack,expected}=await ownerPopup(config);
        if (ui.ownerMint.click) await ui.ownerMint.click();
        if (!ui.ownerGrant.disabled) await ui.ownerGrant.click();
        const count=calls.length;
        assert.equal(ui.ownerReturn.hidden,false);
        assert.deepEqual(posted,[]);
        events.message(ack);
        assert.equal(popup.closed,false);
        assert.equal(opener.focused,0);
        assert.equal(click(),true);
        assert.deepEqual(posted,expected);
        events.message(ack);
        assert.equal(popup.closed,true);
        assert.equal(calls.length,count);
    }
});
