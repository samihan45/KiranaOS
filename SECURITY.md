# Local demonstration only

Compose publishes only on loopback. Demo passwords are public. Use synthetic addresses, identities, amounts and positions. Do not expose the demo to a public network.

Before a real pilot, use a fresh database without fixtures, provision individual staff accounts, configure secrets outside source control, terminate TLS, restrict origins and isolate the ML and Redis networks. Turning off DEMO does not delete pre-existing demo accounts. Review authorization, token revocation, browser session storage, location retention, OTP attempt limits, payment verification, accounting controls and applicable invoice requirements with qualified reviewers. Add monitored backups, restore drills, dependency review, load tests and a migration rollback plan. Use an authenticated payment provider before accepting payments.

Report issues privately to the repository maintainer with sanitized reproduction steps. Exclude secrets and personal data.
