# Mission Core tests

Run the deterministic mission-engine tests from the repository root:

```bash
npm run test:core
```

These tests cover request validation, the allowlisted arithmetic tool, plan shape, refusal of unregistered tools, and independent result verification. They do not replace D1 integration tests or browser/API end-to-end tests.
