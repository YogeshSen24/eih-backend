# Blockers

- GitHub App credentials not provided; integration will be code-complete with env placeholders and mock adapter for local dev.
- Kilo CLI integration requires installed CLI; adapter will shell out when available, otherwise mock.
- OAuth provider secrets required for production auth; local dev uses dev-login.
