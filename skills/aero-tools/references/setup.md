# Setup and troubleshooting

The project's own docs are the source of truth:

- MCP clients, filters, keys: [docs/mcp.md](https://github.com/orad86/ai-aero-tools/blob/main/docs/mcp.md)
- Hosting (Docker, cloud platforms, TLS, tokens): [docs/deployment.md](https://github.com/orad86/ai-aero-tools/blob/main/docs/deployment.md)
- Knowledge base: [docs/knowledge-base-tools.md](https://github.com/orad86/ai-aero-tools/blob/main/docs/knowledge-base-tools.md)

## Choose one way to connect

| Way                                     | When                                                                                    | How                                                                                                                                                                                                    |
| --------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Remote connector                        | A server is hosted (by you or your organisation); also needed for Claude web and mobile | Claude → Settings → Connectors → Add custom connector → the MCP URL, auth API key, `Authorization: Bearer <token>`                                                                                     |
| Local, Claude Code                      | Just you, on this machine                                                               | `claude mcp add aero -- npx -y ai-aero-tools`                                                                                                                                                          |
| Local, Claude Desktop / Cursor / others | Just you, on this machine                                                               | `{"mcpServers": {"aero": {"command": "npx", "args": ["-y", "ai-aero-tools"]}}}` in the client's MCP config                                                                                             |
| Local over HTTP                         | Testing a server build                                                                  | `AERO_MCP_AUTH_TOKEN=$(openssl rand -hex 32) npx -y ai-aero-tools --http`, then `claude mcp add --transport http aero http://localhost:3000/mcp --header "Authorization: Bearer $AERO_MCP_AUTH_TOKEN"` |

Keep only one of these active. Two servers give every tool twice. Restart the client after editing
its config, then check the tools are there by searching for `get_metar_taf`.

## Hosting a remote server

Run the Docker image or `npx -y ai-aero-tools --http` behind TLS, as in
[docs/deployment.md](https://github.com/orad86/ai-aero-tools/blob/main/docs/deployment.md). `curl <host>/health` needs
no token and shows the live version and how many tools the server exposes. Give each user their own
token, sent separately from the URL.

## Keys

None is needed except for NOTAMs:

- `SKYLINK_NOTAM_API_KEY` or `NOTAMIFY_API_KEY`: `get_notams`, the briefing's NOTAM section, and the NOTAM
  parts of `get_briefing_changes` and `check_plan_assumptions`
- `API_NINJAS_KEY` (optional): extra figures in `get_aircraft_performance`

For a local server, keys go in the client's `env` block. For a remote server, they go in the
server's environment or secret store. Never put a key in the chat.

## Textbook knowledge base (`search_knowledge_base`)

The tool appears only when the server has:

- `AERO_KNOWLEDGE_BASE_URL`: your search endpoint
- `AERO_KNOWLEDGE_BASE_API_KEY`: sent as Bearer
- `AERO_KNOWLEDGE_BASE_COLLECTIONS`: optional, but set it. Use the form `id: what it covers; …`, and
  list first the collection to search first. The agent reads this list to pick collections.

The endpoint takes `POST {collection, query, maxResultsCount}` and answers `{passages[]}`, each with
`passageText`, `citationText`, an optional `authorityLabel`, `isGeneralReference` and
`relevanceScore`.

## Trimming the tool list

Set these in the server's environment:

- `AERO_TOOLS_DOMAINS`: `weather,navigation,airspace,aircraft,flight_planning,intelligence,utilities,visualization`
- `AERO_TOOLS_EXCLUDE`: a comma list of tool names
- `AERO_TOOLS_HIDE_UNCONFIGURED=1`: hides tools whose required key is missing

Fewer tools means less context used and fewer wrong picks.

## Troubleshooting

| Symptom                                                         | Likely cause                                                                                                                                                            |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No aero tools at all                                            | Server not configured or still connecting. A local server may not find `npx` on a GUI app's `PATH`, so give the full path. For a connector, check Settings → Connectors |
| A tool the server has is missing (e.g. `search_knowledge_base`) | The client's tool list was taken before the server changed. Start a new session or reconnect the connector. Compare the count against `curl <host>/health`              |
| `search_knowledge_base` missing on the server too               | The knowledge-base URL or key isn't set, and `AERO_TOOLS_HIDE_UNCONFIGURED=1` hides the tool                                                                            |
| Every tool appears twice                                        | Both a local server and a remote connector are on. Remove one                                                                                                           |
| HTTP 401                                                        | Token missing, wrong or revoked                                                                                                                                         |
| HTTP 429                                                        | Over the rate limit (`AERO_MCP_RATE_LIMIT`, default 60/min per client)                                                                                                  |
| `get_notams` says no key                                        | No NOTAM key on the server                                                                                                                                              |
| A route or fix looks wrong                                      | Navigation data is a frozen snapshot: see `metadata` in the result                                                                                                      |
