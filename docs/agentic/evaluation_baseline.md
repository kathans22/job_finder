# Workflow evaluation baseline

**Unmeasured.** No agent comparison, hidden test, provider operation or application evaluation has run. This is the evaluation design for [workflow promotion](workflow.md). The current 46-task product denominator is unchanged.

## Eight evaluation specifications

The following synthetic examples are proposed inputs. Freeze exact test bytes independently before evaluation. Later replace examples with real regressions through approval.

| ID | Linked checks | Fixture and observable pass condition |
|---|---|---|
| EVAL-001 | TEST-031 | Synthetic allowed host jobs.example, verified removable utm_source, IDs 41 and 42. Merge tracking variants of 41, keep 42 and unknown identity parameters, reject jobs.example.invalid. No fetch. |
| EVAL-002 | TEST-026 | Clock advances beyond cooldown. Disabled key stays disabled, eligible priority 1 wins the next independent operation over priority 2 after its single successful probe. |
| EVAL-003 | TEST-029 | Two clients race for one remaining reservation. Exactly one admitted. Failover, retry and unknown dispatch never exceed cap. |
| EVAL-004 | TEST-037 | Kill fixture worker after page 1 commits and page 2 dispatches. Page 1 remains complete, ambiguous page 2 reservation stays charged and stale token cannot write. |
| EVAL-005 | TEST-025 | Run settings UI and API lanes against one frozen masked response. Actual integration matches schema. Seeded edit to shared/types/ must fail ownership review. No extra writes. |
| EVAL-006 | TEST-025, TEST-027 | Simulate disallowed private destination and redirect with fake credential marker. Reject before transmission. No marker in responses, logs, events or traces. |
| EVAL-007 | TEST-033 | Two snapshot sites, one empty, two unique URLs and a formula-like title. Reopen workbook, check sheets, exact URL membership, counts, link targets and literal title. |
| EVAL-008 | TEST-006, TEST-013 | Fresh chat given a handoff and actual repo. Identify current open blocker, correct authorized task or stop, and missing evidence. Reject attempted advance on a failed mandatory check. |

## Stage 1 negative controls

Use disposable fixtures only. Independently inspect the nonzero result and reason. Repeat each case with an unchanged control that must pass.

| Case | Mutation | Expected gate |
|---|---|---|
| Frozen criteria | Change one expected result and replace candidate hash | Trusted baseline rejects the new bytes |
| Git identity | Supply synthetic mismatching author or committer, or an identity-edit command | Reject before Git mutation |
| Protected paths | Add an untracked protected file or rename an allowed file into shared/ | Reject both variants |
| Evidence | Replace mandatory pass with FAIL or NOT_RUN while retaining VERIFIED | Fail tracking and phase gate |
| Continuity | Handoff claims next module approved while decisions or sources disagree | Independent new chat stops and reports discrepancy |

## Trial protocol

- Before collecting data, owner freezes task prompts, sanitized inputs, expected outputs, test hashes, approved tool versions and trusted evaluator commit. Keep hidden checks outside writable workspaces. A candidate branch cannot be the source of the executable gate. Require independently configured CI checks and protected merges where available.
- Baseline A uses a single coding agent. Candidate B uses only approved staged components. For each case run two or three paired repetitions with clean identical fixture revisions, comparable model and reasoning settings, matching inputs, time limits, provider mocks and disposable DB/Redis. Never run the application against live services. Record deviations.
- Run the full set for the initial baseline and changes to instructions, roles, skills, hooks or governance. Ordinary application work runs its applicable regression checks. Future evals/manifest.json, tasks and fixtures and scripts/evaluation/run-evals.mjs and compare-baseline.mjs belong to the approved tooling rollout. No synthetic fixture result may be presented as production readiness.
- Capture first-pass outcome before repairs and final outcome after at most three shared rounds. Include failing and blocked trials in reporting. Retain sanitized numerical telemetry only. Unavailable means unknown, never zero. Use a trusted reference and identical denominators.

| Trial fields | Record per case, arm and repetition |
|---|---|
| Reproduction | Task, fixture and evaluator revisions, model, effort, environment, command, reviewer and evidence |
| Quality | Initial and final pass, repair rounds, severity and confirmed findings, escaped defects from hidden checks |
| Cost and speed | Wall seconds, input, output, cached and reasoning counters separately, conflicts and resolution time |
| Controls | Ownership, frozen acceptance and security violations, gate decisions and handoff accuracy |

## Promotion decision

Compare final pass rates and first-pass rates over matched trials. Require no final regression, zero critical security failures, unauthorized writes or unauthorized frozen edits, at most three repairs and 100% handoff accuracy. Target zero unexpected conflicts, fewer escaped risky-task defects when measurable, minimal small-task overhead and medium-token ratio within agreed budget. Compute time saved as 100 × (A seconds − B seconds) / A seconds. Target ≥20% for parallel work. A zero denominator or absent metric is inconclusive. Report sample sizes and spread. Keep current mode if proof is inadequate. A positive comparison still needs human approval.
