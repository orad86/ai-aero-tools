# Examples

Each script imports the package by name (`ai-aero-tools`). From a clone, `examples/tsconfig.json` points that name at the sources, so run them with `--tsconfig examples/tsconfig.json`. After `npm install ai-aero-tools` in your own project, plain `npx tsx file.ts` works.

## No key, no network

These three run in CI (`npm run examples`).

| Script                                         | What it shows                                                                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| [pure-calculators.ts](pure-calculators.ts)     | `calculate_e6b`, `calculate_fuel_profile`, `calculate_pnr`, `get_sunrise_sunset`: calculators that work only on their arguments |
| [ifr-route-pipeline.ts](ifr-route-pipeline.ts) | Four tools chained: airway exit and entry fixes, `find_enroute_route` at FL380, then `render_route_map` written to an HTML file |
| [cvfr-route.ts](cvfr-route.ts)                 | Israeli domestic VFR: `find_cvfr_route` along the CVFR reporting points, then `generate_nav_log` written to an HTML file        |

```bash
npx tsx --tsconfig examples/tsconfig.json examples/ifr-route-pipeline.ts
```

## Agent loops

The model picks the tools. Each needs its provider's key.

| Script                                                                                                                                                                                 | Key                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| [anthropic-tool-use.ts](anthropic-tool-use.ts): Claude through the Messages API, using `toAnthropicTools` and `toAnthropicToolResult`, with server-side fallback on a declined request | `ANTHROPIC_API_KEY` |
| [openai-function-calling.ts](openai-function-calling.ts): GPT through Chat Completions; `tools` is already in OpenAI's format                                                          | `OPENAI_API_KEY`    |

```bash
ANTHROPIC_API_KEY=... npx tsx --tsconfig examples/tsconfig.json examples/anthropic-tool-use.ts \
  "Plan an airway route from LCLK to LGAV at FL380 and tell me the distance."
```

Both loops answer every tool call, pass errors back to the model as tool results, and stop after 20 turns.

## Python MCP client

[python/client.py](python/client.py) connects to the stdio server with the official
[MCP Python SDK](https://py.sdk.modelcontextprotocol.io/), lists the tools, and calls
`calculate_e6b` for a wind-correction calculation. It needs Python 3.11+, Node.js 22+
and `npx`; no model or API key is used.

From the repository root, create an isolated environment and run it:

```bash
python -m venv .venv
. .venv/bin/activate                 # Windows PowerShell: .\.venv\Scripts\Activate.ps1
python -m pip install -r examples/python/requirements.txt
python -m unittest discover -s examples/python -p 'test_*.py'
python examples/python/client.py
```

The client starts `npx -y ai-aero-tools` as a child process and closes it when the
connection ends. The Python dependency is pinned so the example uses the tested
MCP SDK API.

## MCP client configs

| File                                               | Client                                                                            |
| -------------------------------------------------- | --------------------------------------------------------------------------------- |
| [mcp/claude-desktop.json](mcp/claude-desktop.json) | Claude Desktop (`claude_desktop_config.json`), hiding tools whose key is not set  |
| [mcp/cursor.json](mcp/cursor.json)                 | Cursor (`.cursor/mcp.json`), limited to four domains                              |
| [mcp/claude-code.sh](mcp/claude-code.sh)           | Claude Code: stdio, with a key, or a remote server                                |
| [mcp/remote-http.json](mcp/remote-http.json)       | Any client that takes a URL and headers, for a server run with `--http` or Docker |

More in [docs/mcp.md](../docs/mcp.md).
