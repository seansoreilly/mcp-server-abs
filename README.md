# ABS MCP Server

An MCP (Model Context Protocol) server that lets an AI assistant look up data from the
Australian Bureau of Statistics (ABS) Data API. It is for developers who want to give an
MCP client (Claude Desktop, an agent framework) access to open Australian statistics. It
needs no API key.

What is technically interesting:

- It speaks MCP over stdio, so stdout is the protocol channel. Logs go to stderr and
  to files, never stdout, and a test spawns the built server to guard that.
- The ABS dataflow list comes back as namespaced SDMX-ML. The server parses it into plain
  JSON and caches it on disk with a configurable refresh interval.
- `describe_dataset` shows only filter values that have data, by matching the ABS code lists
  against the codes each dataset really uses.
- All three tools declare titles, read-only annotations and an `outputSchema`, and the
  integration tests check the advertised schema and tool results using the SDK's own client.
- It runs on the MCP TypeScript SDK v2 and has a Docker image.

Try it:

```bash
npm install
npm run build
npm run inspector   # opens the MCP inspector against build/index.js
```

Or run the container: `docker run -i --rm ghcr.io/seansoreilly/mcp-server-abs:latest`.
See [Integration with Claude Desktop](#integration-with-claude-desktop) to use it from an
assistant.

## Example session

This is real output from the built server, driven by the SDK's MCP client over stdio
against the live ABS API (run on 2026-12-22, output trimmed). Counts change as the ABS
publishes.

```text
tools/list      -> query_dataset, describe_dataset, list_dataflows

list_dataflows  {"search": "labour force", "limit": 3}
  count: 103
  dataflows: LF        "Labour Force"
             LF_AGES   "Labour Force: Age Groups"
             LF_EDU    "Labour Force Educational Attendance"

describe_dataset {"datasetId": "CPI", "limit": 4}
  Consumer Price Index (CPI), 369098 observations, 1948-07-01 to 2026-10-31
  keyFormat: MEASURE.INDEX.TSEST.REGION.FREQ
  MEASURE  7 values    3 = "Percentage change from previous year", ...
  INDEX    161 values  10001 = "All groups CPI", ...
  TSEST    2 values    10 = "Original", ...
  REGION   9 values    1 = "Sydney", 2 = "Melbourne", ...
  FREQ     2 values    M = "Monthly", Q = "Quarterly"

query_dataset   {"datasetId": "CPI", "key": "3.10001.10.2.M", "startPeriod": "2026-07"}
  Annual CPI change in Melbourne: July 3.2, August 3.5, September 4.0, October 4.4
  14 KB of text

query_dataset   {"datasetId": "CPI"}
  isError: true
  The result for CPI is too large to return. Narrow it with key, startPeriod or endPeriod; ...

query_dataset   {"datasetId": "NOPE"}
  isError: true
  ABS API Error: 404 - "Could not find Dataflow and/or DSD related with this data request"
```

An unknown dataset comes back as a tool error the model can read and act on, not a
protocol failure.

## Known limits

- A result over 9 MB comes back as an error asking for a filter, because MCP clients built on
  the official SDK disconnect at 10 MB. Smaller results can still be too long for a model to read.
- Each filter value listed has data, but not every combination does. The ABS answers an empty
  combination with `NoRecordsFound`.
- `list_dataflows` searches dataset IDs, names and descriptions only. Places and categories
  inside a dataset are not searched, so "population melbourne" finds nothing. Search those with
  `describe_dataset`.
- Only SDMX-JSON data is returned. `ABSApiClient` can also fetch CSV and XML, but the
  tools do not use it for data queries.
- The tests run against a local stub and a captured fixture, not the live API.

## Features

The server currently exposes **three tools**:

- **`list_dataflows`** — finds ABS dataflows (`id`, `agencyID`, `version`, `name`, shortened
  `description`), served through the dataflow cache (refreshed from the ABS API when stale). Use it to find a valid `datasetId`.
  - `search` (optional): words to look for in the ID, name and description. Every word must appear.
  - `limit` (optional, default 20): the most dataflows to return. `count` always covers every match.
- **`describe_dataset`** — shows how a dataset can be filtered: its dimensions, the values that have
  data, the period covered and the number of observations.
  - `search` (optional): only list values with this code, or whose name contains every word.
  - `limit` (optional, default 20): the most values to list for each dimension.
- **`query_dataset`** — fetches an ABS dataset by id (e.g. `C21_G01_LGA`), or part of one, and returns
  the SDMX-JSON payload as both text and `structuredContent`, with a `resource_link`
  to the upstream URL.
  - `key` (optional): one value per dimension, separated by dots, in the `keyFormat` order. Leave a
    position empty for any value and use `+` for several, e.g. `3.10001.10.1+2.M`.
  - `startPeriod`, `endPeriod` (optional): e.g. `2024`, `2024-Q1` or `2024-06`.

All three tools declare a `title`, read-only annotations, and an `outputSchema`.

Built on MCP protocol revision `2025-11-25` (SDK v2, legacy era) over stdio.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `ABS_API_BASE` | `https://data.api.abs.gov.au` | ABS API origin; override to point at a stub |
| `ABS_LOG_LEVEL` | `debug` | Winston log level |
| `ABS_LOG_DIR` | `<cwd>/logs` | Directory for log files |
| `ABS_CACHE_FILE` | `<build>/../cache/dataflows.json` | Where the dataflow cache is written |
| `ABS_CACHE_REFRESH_HOURS` | `24` | How long a cached dataflow list stays fresh |
| `ABS_REQUEST_TIMEOUT_MS` | `30000` | Request timeout for ABS API calls |

The ABS Data API is open — the server needs **no API key or credentials**.

All logging goes to **stderr**, never stdout — stdout carries the MCP JSON-RPC channel.

## Installation

```bash
npm install
```

## Docker

A container image is published to GitHub Container Registry on every push to
`main`, tagged `latest`, `main`, `sha-<commit>`, and — for `v*` tags — the
semver version.

```bash
docker pull ghcr.io/seansoreilly/mcp-server-abs:latest
docker run -i --rm ghcr.io/seansoreilly/mcp-server-abs:latest
```

`-i` is required: the server speaks MCP over stdio, so stdin and stdout are the
transport. There is no port to publish and no HTTP endpoint to health-check.

The image runs as the unprivileged `node` user and writes its logs and dataflow
cache to `/data`. Mount a volume there to keep the cache across restarts:

```bash
docker run -i --rm -v abs-mcp-data:/data ghcr.io/seansoreilly/mcp-server-abs:latest
```

Every variable in [Configuration](#configuration) can be passed with `-e`; the
image presets `ABS_CACHE_FILE=/data/dataflows.json` and `ABS_LOG_DIR=/data/logs`.

```bash
docker run -i --rm -e ABS_LOG_LEVEL=info -e ABS_CACHE_REFRESH_HOURS=6 \
  ghcr.io/seansoreilly/mcp-server-abs:latest
```

To build locally instead of pulling:

```bash
docker build -t abs-mcp-server .
./scripts/smoke-test.sh abs-mcp-server   # drives an MCP initialize over stdio
```

### As a sidecar

Because the transport is stdio rather than a socket, an agent framework runs
the container as a child process and speaks to it over the pipe — it is not a
network service. In Kubernetes or Compose, a true sidecar needs a supervising
process that owns the pipes; the common case is a host process spawning
`docker run -i --rm ...` per session.

## Development

### Prerequisites

- Node.js 20 or higher (required by the MCP SDK v2 packages)
- npm 8 or higher

### Building

```bash
npm run build
```

### Running

```bash
npm start
```

### Development Tools

- `npm run build`: Build the TypeScript code
- `npm start`: Run the server
- `npm test`: Build, then run the test suite (Vitest)
- `npm run typecheck`: Typecheck both `src/` and `tests/`
- `npm run lint` / `npm run lint:fix`: Biome lint + format check
- CI (`.github/workflows/ci.yml`) runs `npm ci`, lint, typecheck and tests on Node 22
- `npm run inspector`: Run the MCP inspector for testing

## Project Structure

```
src/
├── config.ts                  # Env-driven settings (API origin, cache, timeout)
├── index.ts                   # Process entry point: transport + main()
├── server.ts                  # buildServer(): tool registration and handlers
├── services/
│   └── abs/
│       ├── ABSApiClient.ts    # ABS API communication
│       ├── DataFlowService.ts # Dataflow caching (backs list_dataflows)
│       ├── describeDataset.ts # Dataset dimensions and values
│       └── searchDataFlows.ts # Dataflow search and summaries
├── types/
│   └── abs.ts                 # Type definitions, incl. the ABSError class
└── utils/
    └── logger.ts              # Winston config; all output to stderr
tests/                         # Vitest suite, incl. stdio integration tests
agent_docs/                    # Protocol research notes
```

## Implementation Details

### ABS API Client

The `ABSApiClient` class handles communication with the ABS Data API:
- Fetches the dataflow list as SDMX-ML and parses it with `fast-xml-parser`
- Can fetch data as JSON, CSV or XML (used by `DataFlowService`, not by the `query_dataset` tool,
  which calls the API directly and returns JSON)
- Wraps request failures in an `ABSError` and logs them
- Configurable timeout

### Data Flow Service

The `DataFlowService` class manages ABS data flows and backs `list_dataflows`:
- Fetches the list of available dataflows from the ABS API
- Caches it in memory and on disk, refreshed after `ABS_CACHE_REFRESH_HOURS`
- Treats a cache file with the wrong shape as absent and refetches; an unparseable one is an error
- Extracts `id`, `agencyID`, `version`, `name` and `description` from the SDMX-ML

### Logging

Winston, configured for an stdio MCP server:
- **Every level writes to stderr.** stdout is the JSON-RPC channel, so a single
  log line there would corrupt the protocol.
- Structured JSON to rotating files under `ABS_LOG_DIR`; human-readable to the console
- Level and directory set via `ABS_LOG_LEVEL` / `ABS_LOG_DIR`

## Integration with Claude Desktop

Claude Desktop spawns the server itself, so point it at either the built entry
point or the container. Add one of these to `claude_desktop_config.json`, then
restart Claude Desktop — the ABS tools appear in the "Available MCP Tools"
window.

Local build (run `npm run build` first):

```json
{
  "mcpServers": {
    "abs": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-server-abs/build/index.js"]
    }
  }
}
```

Container:

```json
{
  "mcpServers": {
    "abs": {
      "command": "docker",
      "args": [
        "run", "-i", "--rm",
        "-v", "abs-mcp-data:/data",
        "ghcr.io/seansoreilly/mcp-server-abs:latest"
      ]
    }
  }
}
```

## API Documentation

For more information about the ABS Data API:
- [SDMX-ML Documentation](https://data.gov.au/dataset/ds-dga-b1bc6077-dadd-4f61-9f8c-002ab2cdff10/details)
- [ABS API Documentation](https://api.gov.au/service/f8880c48-2927-4e48-9945-46d36c8c4e11)

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

## License

MIT License
