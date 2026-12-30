# MCP server

`ai-aero-tools` runs as a [Model Context Protocol](https://modelcontextprotocol.io) server that exposes the public tools to any MCP client. It speaks **stdio** by default (the client starts it) or **Streamable HTTP** with `--http` (you run it and clients connect by URL).

Ready-made client configs are in [examples/mcp/](../examples/mcp/). To run it as a service (Docker, a cloud platform, TLS, tokens), see [deployment.md](deployment.md).

## Local, over stdio

The client starts the server on demand with `npx`. Nothing runs between calls.

**Claude Desktop:** Settings → Developer → Edit Config, then add the server to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "aero": {
      "command": "npx",
      "args": ["-y", "ai-aero-tools"]
    }
  }
}
```

**Cursor:** the same block in `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (all projects).

**Claude Code:**

```bash
claude mcp add aero -- npx -y ai-aero-tools
```

**Any other client:** command `npx`, arguments `-y ai-aero-tools`, transport stdio.

**With Docker instead of Node:** command `docker`, arguments `run -i --rm ghcr.io/orad86/ai-aero-tools --stdio`. Pass keys with `-e NAME` in the arguments and the value in the client's `env` block.

Restart the client after editing its config. It should list 58 tools, or fewer with the filters below.

## Remote, over HTTP

Start the server with a token:

```bash
export AERO_MCP_AUTH_TOKEN=$(openssl rand -hex 32)
npx -y ai-aero-tools --http                 # http://127.0.0.1:3000/mcp
```

Then point the client at the URL with the token in an `Authorization` header:

```bash
claude mcp add --transport http aero http://localhost:3000/mcp \
  --header "Authorization: Bearer $AERO_MCP_AUTH_TOKEN"
```

For a client that takes JSON, see [examples/mcp/remote-http.json](../examples/mcp/remote-http.json). How each client expands environment variables in its config differs: if yours does not, paste the token.

The HTTP transport is stateless: every request gets a fresh server, so any number of clients can share one instance and it scales horizontally. `GET /health` answers without a token, for load balancers and container probes.

## Choosing the tools

Set these in the client's `env` block (stdio) or the server's environment (HTTP):

| Variable                       | Effect                                                                                                                | Example                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `AERO_TOOLS_DOMAINS`           | Only these domains                                                                                                    | `weather,navigation,airspace`           |
| `AERO_TOOLS_EXCLUDE`           | Leave out these tools                                                                                                 | `get_aviation_news,get_airport_traffic` |
| `AERO_TOOLS_HIDE_UNCONFIGURED` | `1` leaves out tools whose required key is not set (only `get_notams`: `SKYLINK_NOTAM_API_KEY` or `NOTAMIFY_API_KEY`) | `1`                                     |

Domains: `weather`, `navigation`, `airspace`, `aircraft`, `flight_planning`, `intelligence`, `utilities`, `visualization`. An unknown domain name stops the server with an error listing the valid ones.

Fewer tools means a shorter tool list in the model's context and fewer wrong picks. A weather briefing assistant might need only `weather,airspace`; a route planner `navigation,flight_planning,visualization`.

## Keys

None is needed. Pass any you have in the same `env` block:

```json
"env": {
  "SKYLINK_NOTAM_API_KEY": "...",
  "API_NINJAS_KEY": "..."
}
```

`get_notams` and the briefing's NOTAMs need `SKYLINK_NOTAM_API_KEY` ([SkyLink](https://skylinkapi.com)) or `NOTAMIFY_API_KEY` ([Notamify](https://notamify.com)); with both, the second is the fallback. Without either, `get_notams` fails with a message naming them, and the briefing leaves NOTAMs out with a note. `API_NINJAS_KEY` adds figures to `get_aircraft_performance`. All variables: [.env.example](../.env.example).

## Recipes as commands

The server offers six prompts, taken from the recipes of the [agent skill](../skills/aero-tools/SKILL.md). The user starts them; the model can't.

| Prompt              | What it does                                                                      |
| ------------------- | --------------------------------------------------------------------------------- |
| `plan-flight`       | Route, winds, fuel, NOTAMs and documents for a VFR or IFR flight                  |
| `quick-weather`     | Flight category, wind, trend and hazards at one or more airports                  |
| `brief-assumptions` | What has to stay true for the plan to work, and whether it does now               |
| `watch-flight`      | Checks again until departure and speaks up only when something changes            |
| `cross-check-ofp`   | Compares an operational flight plan with current weather, NOTAMs and its own sums |
| `challenge-plan`    | An interview that questions every weak point of the plan, in rounds               |

In Claude Code, with the server named `aero`, type `/aero:challenge-plan LLBG to LCLK tomorrow 0800Z, C172, VFR`. Other clients list prompts in their own menu. A client without prompt support still gets the tools and the instructions.

The optional `flight` argument is free text. Without it the model takes the flight from the conversation or asks.

A prompt is left out when the filters above remove a tool it can't do without. If they remove another tool it uses, its text says which one, so that the model reports what stays unchecked.

## The agent skill

The server delivers the [`aero-tools` skill](../skills/aero-tools/SKILL.md) to clients that support [Skills over MCP](https://claude.com/docs/connectors/building/skills.md), so nobody has to copy a folder. According to Anthropic's documentation, that is Claude Code 2.1.331 or later (2.1.347 for connectors added on claude.ai) and Claude chats on a paid plan. `claude -p` and the Agent SDK don't load skills from servers.

Other clients can read the files as resources: `skill://aero-tools/SKILL.md`, `skill://aero-tools/references/setup.md` and `skill://aero-tools/references/tool-catalog.md`.

If you copied the skill into `~/.claude/skills` before, delete that copy once your client lists the server's: the server's always matches its tools.

A server whose filters leave none of the recipes above delivers no skill.

## What the client receives

- **Instructions:** when it connects, about 3,000 characters on which tools to chain and how to report results. Claude Code puts them in the model's context at the start of the session. They name only tools the server offers.
- **Skill:** its name and description, from which the client decides when to load the rest.
- **Tool list:** each tool's name, description and JSON Schema (draft-07), as in [tools-reference.md](tools-reference.md).
- **A successful call:** one text block holding the tool's `data` as JSON. Chart tools (`get_weather_chart`, `analyze_sigwx_charts`) add one image block per chart (PNG or GIF), and their JSON lists each image by title instead of carrying its base64, so the model reads the chart itself.
- **A failed call:** one text block with the error and `isError: true`. Invalid arguments list every problem and include a valid example, so the model can correct the call itself.

Document tools (`generate_*`, `calculate_weight_balance`) put a complete HTML page in `formattedHtml`, and the `render_*` tools return `svg` and `html`. These can be long. A client that cannot render HTML still gets the figures in the other fields.

## Logs

The server writes JSON log lines to **stderr**, so stdout carries only the protocol. `AERO_LOG_LEVEL` (`debug`, `info`, `warn`, `error`; default `info`) sets how much. Claude Desktop keeps each server's stderr in its MCP log files.

## Testing it

```bash
npx @modelcontextprotocol/inspector npx -y ai-aero-tools
```

The inspector lists the tools and lets you call one by hand. Try `calculate_e6b` with its example arguments (in [tools-reference.md](tools-reference.md)), which needs no network.

## Troubleshooting

| Symptom                         | Cause                                                                                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No tools listed                 | The client did not start the server: check that `npx` is on the client's `PATH` (GUI apps often see a shorter `PATH` than your shell). Use the full path to `npx` if needed |
| HTTP server exits at start      | `--http` needs `AERO_MCP_AUTH_TOKEN` (16+ characters) or `AERO_MCP_TOKEN_HASHES_FILE`, or `--no-auth` for local testing                                                     |
| HTTP 401                        | Missing or wrong `Authorization: Bearer` header                                                                                                                             |
| HTTP 403 "Host not allowed"     | The server is reached under a name not in `AERO_MCP_ALLOWED_HOSTS`                                                                                                          |
| HTTP 429                        | Over the rate limit (`AERO_MCP_RATE_LIMIT`, default 60 a minute per client)                                                                                                 |
| A route or waypoint looks wrong | The navigation data is a frozen snapshot: see `metadata` and the staleness note in the result                                                                               |
