# Contracts between modules

APIs and types where modules meet (OpenAPI, `.d.ts`, Rust traits). Fixed in M0.
Changing a contract takes an ADR and a task for the owner of every affected module; both leads accept the ADR.
Until the other module is ready, work against a mock of its contract.
