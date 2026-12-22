# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An MCP server (stdio transport) that exposes the Australian Bureau of Statistics (ABS) Data API to AI assistants. It has three tools: `list_dataflows` searches the available datasets, `describe_dataset` shows how one can be filtered, and `query_dataset` fetches data. The ABS API needs no key.

## Commands

```bash
npm run build      # tsc -> build/, then marks build/index.js executable
npm test           # vitest run (pretest builds first; the integration tests need build/)
npm run typecheck  # both tsconfigs: src and tests
npm run lint       # Biome lint and format check
npm run lint:fix   # apply Biome fixes
npm run inspector  # MCP inspector against build/index.js
```

`build/` is gitignored, so build before `start` or `inspector`. CI (`.github/workflows/ci.yml`) runs lint, typecheck and tests. `.github/workflows/docker.yml` builds the container, smoke-tests it and publishes it from `main`.

## Architecture

- `src/index.ts` is the process entry point: it connects the server to stdio and nothing else.
- `src/server.ts` defines the tools and their schemas in `buildServer()`, which has no import side effects.
- `src/config.ts` holds every ABS API and cache setting. Keep the API origin there only; it once lived in two modules and drifted.
- `list_dataflows` goes through `src/services/abs/DataFlowService.ts` (memory and disk cache), then `src/services/abs/searchDataFlows.ts` (ranking and shortened descriptions).
- `describe_dataset` calls `availableconstraint/{id}?references=all`, and `src/services/abs/describeDataset.ts` turns the response into dimensions and values.
- `query_dataset` calls the API directly with axios. It does not use `DataFlowService.getFlowData`, which no tool calls.

## stdio constraint

stdout is the JSON-RPC channel, so one stray line breaks the protocol. Log through `src/utils/logger.ts`, which sends every level to stderr, or use `console.error`. Never use `console.log`.

## ABS API facts

- The origin is `https://data.api.abs.gov.au` and the `/rest/` prefix is required. Without it the API returns 403.
- Dataflow lists are namespaced SDMX-ML. The parser strips prefixes, and the path is `Structure.Structures.Dataflows.Dataflow`, with `Structures` as its own level.
- `dataflows.xml` is a real captured response with 1208 dataflows, used only as a test fixture.

## Error handling

- Bad arguments and upstream failures return a result with `isError: true`, so the model can read the message and retry.
- A result over 9 MB is an error, because the SDK's stdio client disconnects at 10 MB.
- An unknown tool name throws a `ProtocolError`.
- A cache file with the wrong shape is refetched. One that is not valid JSON is an error, and a test pins that choice.

## Tests

- `tests/server.integration.test.ts` spawns `build/index.js` and drives it with the SDK's client against a local stub. It also guards the stdio constraint.
- `tests/dataflow-extraction.test.ts` runs the real parser on the fixture and mocks only axios. Don't mock `ABSApiClient` there, or it stops protecting anything.
- `tests/describeDataset.test.ts` uses `tests/fixtures/cpi-availability.json`, a trimmed real response.
- `tests/DataFlowService.test.ts` mocks `ABSApiClient`, so it covers caching, not parsing.
- Nothing in the suite calls the live API.

## Conventions

- Biome enforces style: 4 spaces, single quotes, no `any`, no non-null assertions.
- ESM with `Node16` resolution, so relative imports need the `.js` extension.
- The MCP SDK packages are pinned to exact versions. Upgrade `server` and `client` together. Background is in `agent_docs/mcp-protocol-changes.md`.
