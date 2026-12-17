# Document review handoff — source acceptance, 17 December 2026

## User outcome

An ordinary Athena document result can request its own exact independent review through the existing VAC ceremony. The owner sees the document, reviewer/model/vendor, approved exposure and expiry, then deliberately approves one review. The returned assertion uses the existing critic-review issuer audience and the immutable document-review proposal hash as its nonce. Athena separately verifies the actor, policy, permit, current task and one-use job.

This is the paired VAC Web change for VioletShores/athena PR #2319. It does not change the issuer, replace full verification, approve execution or merge, or claim a completed review when only its authorization has been accepted.

## Validation

The shipped JavaScript runs in the existing VM/DOM harness. The complete handoff suite passed 478 tests with zero failures and skips. The document-review cases cover explicit consent, exact source/prompt/system/proposal bytes, matching subject, independent vendor, one reviewer, no automatic retry, pinned opener origin/source, and the existing issuer audience and exact nonce.

A direct JSON export from Athena's real isolated PostgreSQL acceptance run is checked unchanged in tests/cross_repo/athena-document-review-20261217.json. The test sets its clock within that historical fixture's real expiry; no production expiry is extended. Its proposal_json is hashed byte-for-byte, never recreated with JavaScript serialization. The targeted document-review set passed after refreshing that fixture for the final configured-cost-cap path.

The external identity, issuer response and provider metadata in these tests are explicit fixtures. No real login, biometric capture, grant issuance, paid inference, deployment or customer message occurred.

## Release boundary

Publish and review the paired Athena backend/migration and this VAC source together. Verify the actual issuer readiness and exact deployed versions before the first real owner request. The remaining production proof is a genuine owner request returning its verified result. Useful VERIFY readiness is distinct from DEPLOY/CONFIRM/ATTEST/FEEDBACK completion.

Local visual browser validation was attempted, but this runtime has a Chromium wrapper without its executable and no installed Playwright browser. No screenshot or visual pass is claimed. The real mobile ceremony and owner return must be inspected in the authenticated release journey.

## Operating rule

Start from the intended user result and identify the first broken live handoff. Fix that connection and return a useful artifact. Do not treat repository activity, a healthy API, free workers, a prepared approval or source test counts as evidence that the user can use production. Do not ask for broader repository access when the scoped source write already works.
