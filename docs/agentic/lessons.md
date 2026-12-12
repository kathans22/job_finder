# Workflow lessons

Use this file for evidence-backed improvement proposals. [Decisions](../tracking/decision.md) own approvals. [Progress](../tracking/progress.md) owns status. No automated policy edits.

## LESSON-001 • Verify the installed Windows entry point

- **State** PROPOSED, SESSION-004, TASK-006, EVAL-008.
- **Observation** PowerShell selected codex.ps1 and blocked it under the current execution policy. codex.cmd --version returned codex-cli 0.174.0. The CLI also warned that PATH aliases could not be created in this sandbox.
- **Cause** An invocation failure can be misreported as a missing installation. The version result alone cannot prove hook support or account access.
- **Candidate** On Windows inspect Get-Command codex -All and use the installed .cmd entry for read-only preflight where permitted. Preserve execution policy. Report version, warnings and remaining capability gaps separately.
- **Regression** Compare an unavailable CLI, a blocked shim with working launcher and a working default command. Each must distinguish unavailable, limited and available evidence without changing permissions.
- **Promotion** Pending controlled comparison and owner approval. No permanent permission, model or hook change.

## Future records

Allocate the next LESSON number. Link SESSION and TASK, record the observed failure or correction, isolated cause, smallest candidate change, expected behavior and regression eval. Compare with the trusted baseline. Record approve, reject or revise in the decision log. Only after owner approval version and promote a candidate, preserving the previous baseline and rollback path. Never add every lesson to AGENTS.md.
