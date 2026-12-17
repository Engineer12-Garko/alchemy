# Alchemy Remediation Log

## Batch 1 - Production Reliability and Security

### ALC-010 - React Router dependency vulnerabilities

- **Original problem:** npm audit reported two high-severity React Router vulnerabilities.
- **Files changed:** `frontend/package-lock.json`
- **Fix implemented:** Ran `npm audit fix` and upgraded the transitive React Router package set.
- **Tests added:** No code test added; dependency verification performed through npm.
- **Test results:** `npm audit --omit=dev` now reports 0 vulnerabilities. Frontend build and lint pass (lint has one existing React set-state-in-effect warning).
- **Remaining limitations:** No live routing/browser regression test in this batch.

### ALC-006 / Upload validation

- **Original problem:** Upload endpoints trusted caller-provided MIME and filename information and could parse text or PDF content without signature validation.
- **Files changed:** `backend/app/api.py`, `test_auth.py`
- **Fix implemented:** Added PDF and image signature validation, UTF-8 and binary-NUL validation for text uploads, and generic redacted PDF parsing errors.
- **Tests added:** Expanded `test_auth.py` with spoofed PDF, binary text and spoofed image OCR cases.
- **Test results:** `python test_auth.py` passes. It also verifies cross-user material access returns 404.
- **Remaining limitations:** No malware scanning or MIME-mismatch matrix for every image/audio format; real PDF and provider integrations still require live tests.

### ALC-004 / Production configuration

- **Original problem:** Persistent PostgreSQL configuration required verification.
- **Files changed:** No source change required.
- **Fix implemented:** Confirmed existing Pydantic production validation rejects SQLite and accepts PostgreSQL URLs.
- **Tests added:** No persistent automated test yet; runtime configuration probes were executed.
- **Test results:** Production SQLite raised `DATABASE_URL must use a persistent PostgreSQL database in production`. A PostgreSQL-shaped URL loaded successfully.
- **Remaining limitations:** No live managed PostgreSQL, migration or redeploy persistence test has been performed.

### ALC-003 / Authentication and authorisation

- **Original problem:** Cross-account resource access and authentication behavior required verification.
- **Files changed:** `test_auth.py`
- **Fix implemented:** No authentication architecture change was needed; expanded regression coverage for a second account attempting to retrieve another account's material.
- **Tests added:** Second account registration/login and cross-user material lookup returning 404.
- **Test results:** Expanded smoke test passes.
- **Remaining limitations:** Cross-account tests still need to cover every learner-specific route and expired/malformed tokens.

### ALC-020 / Exception handling

- **Original problem:** PDF parsing exposed parser exception text and could leak implementation details.
- **Files changed:** `backend/app/api.py`
- **Fix implemented:** Replaced parser exception reflection with a generic 422 response for malformed PDF content.
- **Tests added:** Spoofed PDF signature test.
- **Test results:** Passes.

## Batch 1 Verification

| Check | Result |
|---|---|
| Python compileall | Pass |
| Expanded auth/ownership/upload smoke test | Pass |
| Frontend production build | Pass |
| Frontend lint | Pass, with one existing set-state-in-effect warning |
| npm production audit | 0 vulnerabilities |
| Production SQLite rejection | Pass |
| Production PostgreSQL-shaped URL acceptance | Pass |
| Live deployed database and restart/redeploy persistence | Not verified |

## Batch 2 - Core Learning Functionality

### ALC-001 - Placement diagnosis

- **Original problem:** `POST /api/diagnosis/placement` always returned 501 and no placement questions were configured.
- **Files changed:** `backend/app/api.py`, `frontend/src/features/assessment/DiagnosisAndGaps.tsx`
- **Fix implemented:** Added a server-owned deterministic three-question placement catalog, a placement-question GET endpoint, POST scoring, concept strengths/gaps and persisted `placement` learning events. Canonical answers are not returned by the placement API.
- **Tests added:** `test_auth.py` now submits all placement answers and verifies a 100% average and deterministic grading.
- **Test results:** Placement smoke test passes. Frontend production build passes.
- **Remaining limitations:** The MVP placement catalog contains only chain-rule concepts; multi-subject concept configuration remains future scope.

### ALC-002 - Unaided versus assisted mastery tracking

- **Original problem:** Quiz attempts did not record whether they were unaided, hint-assisted or AI-assisted.
- **Files changed:** `backend/app/api.py`, `backend/app/shared/review_event.py`, `frontend/src/features/assessment/AdaptiveQuiz.tsx`
- **Fix implemented:** Added a validated `assistance_condition` field, persisted it in learning-event details and exposed it in quiz results. The frontend provides an explicit attempt-condition selector.
- **Tests added:** The auth smoke test submits an explicit unaided quiz attempt.
- **Test results:** Passes.
- **Remaining limitations:** Assisted attempts are persisted but do not currently update the learner-model posterior. This is intentional to prevent AI/hint-assisted evidence from counting as independent mastery.

### ALC-003 - Learner-model and scheduler integration

- **Original problem:** BKT/FSRS learner-model code and canonical quiz/review scheduling used separate paths.
- **Files changed:** `backend/app/api.py`, `backend/app/shared/review_event.py`
- **Fix implemented:** Canonical quiz attempts now call `LearnerModelService.sync_review_event` for unaided attempts. Placement attempts also update the learner model. Review submissions now use the learner-model stability/difficulty result to update review intervals and due dates.
- **Tests added:** `test_auth.py` verifies placement scoring and a positive cognitive-mastery result from `/api/v1/progress/overview`.
- **Test results:** Passes.
- **Remaining limitations:** Algorithm validity still needs written specification and unit tests for boundary cases. AI-assisted quiz attempts should not update independent mastery until an explicit policy is approved.

### ALC-012 / ALC-014 - Learning transparency

- **Original problem:** Quiz results did not clearly identify deterministic versus AI grading or attempt assistance.
- **Files changed:** `backend/app/api.py`, `frontend/src/features/assessment/AdaptiveQuiz.tsx`
- **Fix implemented:** Quiz responses now include `grading_method` and `assistance_condition`; the UI displays both.
- **Tests added:** Smoke test verifies placement uses deterministic grading.
- **Test results:** Passes.
- **Remaining limitations:** Live AI provider response transparency still requires provider integration tests.

## Batch 2 Verification

| Check | Result |
|---|---|
| Backend Python compileall | Pass |
| Placement scoring smoke test | Pass |
| Unaided quiz attempt smoke test | Pass |
| Learner-model overview update | Pass |
| Cross-user ownership smoke test | Pass |
| Frontend production build | Pass |
| Frontend lint | Pass, with one existing set-state-in-effect warning |
| Algorithm boundary unit tests | Not yet added |
| Live AI grading | Not verified |

## Batch 3 - Connected Workflows

### ALC-007 - Selected course context

- **Original problem:** The selected course was maintained by the layout but was not passed to practice, diagnosis, materials, planner or progress workflows.
- **Files changed:** `frontend/src/layouts/AppLayout.tsx`, `AdaptiveQuiz.tsx`, `DiagnosisAndGaps.tsx`, `StudyPlannerPage.tsx`, `ProgressPageView.tsx`, `CourseMaterials.tsx`
- **Fix implemented:** Routed pages now receive `courseId` through the React Router outlet context. Quiz grades, placement submissions, planner tasks, progress requests, reviews and material uploads include or filter by the selected course where supported.
- **Tests added:** Existing smoke test covers course-owned task and material behavior at the API level.
- **Test results:** Frontend build and backend smoke test pass.
- **Remaining limitations:** Browser-level navigation between courses and all course-scoped API combinations still need end-to-end verification.

### ALC-004 - Legacy progress values

- **Original problem:** `/api/v1/progress/overview` returned fixed retention curves and placeholders.
- **Files changed:** `backend/app/modules_dev1/progress/router.py`
- **Fix implemented:** Memory-decay curve now derives from average learner-model stability; retention index derives from current mastery stability. No masteries return an empty curve instead of fabricated values.
- **Tests added:** Smoke test verifies `/api/v1/progress/overview` reports positive mastery after unaided evidence.
- **Test results:** Passes.
- **Remaining limitations:** Weekly focus remains zero because no validated study-duration events exist.

### ALC-015 - Course-scoped filtering

- **Original problem:** Several account-level list endpoints ignored course scope.
- **Files changed:** `backend/app/api.py`
- **Fix implemented:** Material, planner-task, review and progress list endpoints accept optional `course_id`, validate course ownership and filter the result set.
- **Tests added:** Existing ownership smoke test covers cross-account material access.
- **Test results:** Passes.
- **Remaining limitations:** Cross-account course-scoped list/update/delete combinations need dedicated matrix tests.

## Batch 3 Verification

| Check | Result |
|---|---|
| Backend Python compileall | Pass |
| Expanded auth/ownership/upload smoke test | Pass |
| Frontend production build | Pass |
| Frontend lint | Pass, with one existing set-state-in-effect warning |
| Course-context browser workflow | Not yet verified |
| Live AI and provider timeout behavior | Not yet verified |

## Batch 3.1 - Learning Evidence Integrity

### ALC-R1 / ALC-R8 - Placement and quiz idempotency

- **Original finding:** Placement and quiz retries could create duplicate evidence and repeated placement submissions could inflate mastery.
- **Files changed:** `backend/app/models.py`, `backend/app/api.py`, `frontend/src/features/assessment/DiagnosisAndGaps.tsx`, `frontend/src/features/assessment/AdaptiveQuiz.tsx`, `frontend/src/features/progress/ProgressPageView.tsx`, `test_auth.py`.
- **Database migration added:** `backend/alembic/versions/c31a7d8e4b12_learning_integrity.py`
- **Fix implemented:** Added `PlacementSession` lifecycle records and database-backed `AssessmentAttempt` replay records. Quiz, placement and review submissions now require client-generated attempt IDs. Replays return the original persisted result. Placement sessions are `in_progress`, `completed` or `expired`; completed sessions are immutable.
- **Tests added:** Placement replay, immutable replay mismatch, unknown/duplicate/missing answers, quiz replay, cross-course question grading, review replay and concurrent quiz replay coverage.
- **Actual test result:** Expanded smoke test passes. A fresh SQLite migration reaches `d7a2c9e1f314`.
- **Remaining limitations:** Real PostgreSQL migration and concurrent transaction behavior are not verified.

### ALC-R2 / ALC-R3 / ALC-R4 - Assistance and mastery integrity

- **Original finding:** Assistance could default to unaided, assisted events could inflate dashboard/diagnosis values, and the learner-model service did not enforce assistance itself.
- **Files changed:** `backend/app/api.py`, `backend/app/shared/review_event.py`, `backend/app/modules_dev1/learner_model/service.py`, `test_auth.py`.
- **Database migration added:** Assistance and attempt columns on `learning_events`; historical missing values default to `unknown`.
- **Fix implemented:** Quiz/review assistance is required and enum-validated. `LearnerModelService.sync_review_event` ignores every non-unaided or unknown event. Progress and diagnosis now expose observed, assisted and unaided evidence separately.
- **Tests added:** Missing/invalid assistance, assisted quiz, unaided replay and assisted analytics assertions.
- **Actual test result:** Smoke test passes and assisted quiz submissions do not change the legacy cognitive-mastery aggregate.
- **Remaining limitations:** AI/hint-assisted mastery policy is verified structurally, but browser-level assisted-workflows need end-to-end tests.

### ALC-R5 - Atomic attempts

- **Original finding:** Event creation and learner-model writes could commit independently.
- **Files changed:** `backend/app/api.py`, `backend/app/modules_dev1/learner_model/service.py`.
- **Fix implemented:** Learner-model service no longer commits or refreshes. Quiz, placement and review endpoints commit attempt/result, learning event and mastery state together.
- **Tests added:** Replay and concurrent quiz replay; rollback-on-failure test still missing.
- **Actual test result:** SQLite replay/concurrency smoke coverage passes.
- **Remaining limitations:** Forced mastery-update failure rollback is not yet tested.

### ALC-R6 / ALC-R7 - Course integrity

- **Original finding:** Generated quiz questions and learner mastery used inconsistent course keys.
- **Files changed:** `backend/app/models.py`, `backend/app/modules_dev1/learner_model/models.py`, `backend/app/api.py`.
- **Database migration added:** `backend/alembic/versions/d7a2c9e1f314_mastery_course_integrity.py`
- **Fix implemented:** Quiz questions now have nullable course FK with `SET NULL`. User mastery and misconception course keys are converted to nullable integers with course FK `SET NULL`. Unscoped/non-numeric legacy values are preserved as `NULL`. Learning events now preserve rows with owner/course `SET NULL`.
- **Tests added:** Cross-course question grading and legacy database upgrade preservation.
- **Actual test result:** Upgrade copy preserved all four existing learning-event rows and reached migration head. Foreign-key inspection confirms `SET NULL` for owner/course policy.
- **Remaining limitations:** Real PostgreSQL instance was unavailable, so PostgreSQL migration behavior is NOT VERIFIED.

### Rollback and migration policy

- `d7a2c9e1f314` normalizes numeric course IDs and maps unrecognized/legacy course values to `NULL`.
- Downgrade is available but restores course values as strings and does not delete historical evidence.
- Learning events and mastery/misconception records are retained on course/user removal through `SET NULL`.
- Account deletion policy still requires an explicit product/retention decision before an account deletion endpoint is enabled.
