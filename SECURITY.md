# Security policy

## Supported scope

Job Finder is pre-release software. There is no stable release or supported production deployment. Reports about the current development code and the [verified foundation](https://github.com/kathans22/job_finder/tree/feature/ph03-queue-foundation) are welcome. Older branches and commits have no guaranteed maintenance or backports.

## Report a vulnerability privately

1. On the [repository security page](https://github.com/kathans22/job_finder/security), use **Report a vulnerability** if it is available. See [GitHub's private reporting guide](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability).
2. If private reporting is unavailable, open an issue asking only for a private security contact. Wait for a confidential channel before sending technical details. Do not describe the vulnerability in a public issue, discussion or pull request.
3. In the private report, include the affected branch and commit, component, prerequisites, expected and observed behavior, potential impact and a minimal synthetic reproduction. Mention mitigations if known.

Remove passcodes, cookies, API keys, account identifiers, connection strings, resumes and other private data. Avoid raw logs, environment dumps and database exports. If a real credential was exposed, revoke or rotate it immediately and privately identify where it appeared. Editing a current file alone does not remove an earlier disclosure.

## Safe testing and disclosure

Use an isolated local checkout and disposable fixtures you control. Do not test third-party services, send real emails, spend provider credits, access other people's data or stress shared infrastructure. Stop if testing reveals unexpected access, data or network activity.

Coordinate disclosure with the maintainer so a fix and remediation guidance can be prepared. This project does not promise a response deadline, release date or bounty.

## Local precautions

- Bind the API, development server, PostgreSQL and Redis to loopback. Redis in the development stack has no authentication.
- Use separate database roles for administration and runtime. Keep the owner passcode out of the browser build, Git, logs and shell history.
- If sign-out fails, restart the API to revoke the session. Keep local storage, generated reports and backups private.

See [security design and verification](https://github.com/kathans22/job_finder/blob/2fddecda7ef9305dd214c0493ad79845f19288cf/docs/security.md) for the threat model, known limitations and incomplete checks.
