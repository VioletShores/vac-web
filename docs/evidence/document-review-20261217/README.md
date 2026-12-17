# Document review handoff — source acceptance, 17 December 2026

## User outcome

An ordinary Athena document result can request its own exact independent review through the existing VAC ceremony. The owner sees the document, reviewer/model/vendor, approved exposure and expiry, then deliberately approves one review. The returned assertion uses the existing critic-review issuer audience and the immutable document-review proposal hash as its nonce. Athena separately verifies the actor, policy, permit, current task and one-use job.

This is the paired VAC Web change for VioletShores/athena PR #2319. It does not change the issuer, replace full verification, approve execution or merge, or claim a completed review when only its authorization has been accepted.

## Validation

The shipped JavaScript runs in the existing VM/DOM harness. The complete handoff suite passed 478 tests with zero failures and skips. The document-review cases cover explicit consent, exact source/prompt/system/proposal bytes, matching subject, independent vendor, one reviewer, no automatic retry, pinned opener origin/source, and the existing issuer audience and exact nonce.

A direct JSON export from Athena's real isolated PostgreSQL acceptance run is checked unchanged in tests/cross_repo/athena-document-review-20261217.json. The test sets its clock within that historical fixture's real expiry; no production expiry is extended. Its proposal_json is hashed byte-for-byte, never recreated with JavaScript serialization. After refreshing the fixture for the current execution-attempt binding, the targeted document-review set passed 11 tests and the complete handoff suite passed 478 tests, both with zero failures, errors or skips. The shipped JavaScript and test harness are unchanged from VAC commit 0d0f02ae100504027ec5295ef62e7f57ff860a04.

The external identity, issuer response and provider metadata in these tests are explicit fixtures. No real login, biometric capture, grant issuance, paid inference, deployment or customer message occurred.

## Current execution attempt

The refreshed fixture was exported by the actual PostgreSQL prepare_review acceptance case using ATHENA_REVIEW_PREVIEW_FIXTURE_PATH. Its input.binding.execute_attempt records the executor, worker instance and claim_token_sha256. The producer compares the current claim's complete execution routing receipt with the sealed EXECUTE receipt before preparing the proposal. The raw claim token is absent from the exported preview and its provider disclosure.

VAC accepts these additional nested binding fields without changing its JavaScript. They remain inside the complete server-authored proposal_json bytes whose SHA-256 is the consent nonce. The parsed proposal and disclosed input must still match, and the prompt, system and document bytes remain hash-bound. Full verification, the matching subject, the pinned opener origin and source, and a deliberate approval of one review remain required. Athena continues to enforce the current execution attempt and one-use permit when consuming that proof.

| Provenance | SHA-256 |
| --- | --- |
| Direct PostgreSQL preview JSON | 0648366d47849e0c0ad3c5c4d3e2e0c059963b18b4c6bb1eb7b1adfb6ad0ea34 |
| Exact proposal_json bytes and nonce | 0d0fd09499b4437deb44c642777a802b926774d93320f58588b6a3777321747e |
| Athena backend/post_execute_review.py used for the export | d2be8f26774e834bd7a877c702dbb45fdc854698defa2771043075a83864aa43 |
| Unchanged VAC vac-vault-handoff.js | 28bc7e33ff4b07fa046f0dbc9f9890a30f0819b99f91a24a4876316b11249e2d |

## Release boundary

Publish and review the paired Athena backend/migration and this VAC source together. Verify the actual issuer readiness and exact deployed versions before the first real owner request. The remaining production proof is a genuine owner request returning its verified result. Useful VERIFY readiness is distinct from DEPLOY/CONFIRM/ATTEST/FEEDBACK completion.

Local visual browser validation was attempted, but this runtime has a Chromium wrapper without its executable and no installed Playwright browser. No screenshot or visual pass is claimed. The real mobile ceremony and owner return must be inspected in the authenticated release journey.

## Operating rule

Start from the intended user result and identify the first broken live handoff. Fix that connection and return a useful artifact. Do not treat repository activity, a healthy API, free workers, a prepared approval or source test counts as evidence that the user can use production. Do not ask for broader repository access when the scoped source write already works.
