# Twiggy Genie

Phase 1 provides the TypeScript data layer for an MCP food ordering project.
Authentication, checkout logic, MCP, chat and agent evaluations are pending.

## Run locally

Use Node.js 24 and [the original v1 ZIP](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip).
From the repository root, replace the example path with your download.

```sh
npm ci
npm run seed -- "/path/to/1797832421911-twiggy_genie_v1.zip"
npm run verify
npm test
```

The first successful import caches the ZIP under .local. Later runs can use
`npm run seed` without a path. Run one local database command at a time.
No credentials are needed. The database, ZIP and environment files stay out of Git.

Expect 120 restaurants in six cities, nine closed, 120 menus of 25 dishes,
and 40 intent fixtures. Importing fixtures does not measure agent success.
The test uses its own in-memory database and the cached ZIP.

See [architecture and walkthrough](ARCHITECTURE.md).

## AI usage log

Phase 1 — OpenAI Codex inspected the archive, wrote the schema, importer,
verification, tests and documentation, ran local checks and adjusted the spice
constraint after the first import failed.
