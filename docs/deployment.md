# Running the MCP server

One server exposes the public tools over the Model Context Protocol. Run it locally over stdio for
a desktop client, or self-host it over Streamable HTTP for remote clients and teams.

## Local: stdio

```bash
npx -y ai-aero-tools
```

Point your MCP client at that command (see the README for Claude Desktop, Claude Code and Cursor
configs). No token or port is involved: the client starts the process and talks over stdin/stdout.

## Self-hosted: HTTP

```bash
export AERO_MCP_AUTH_TOKEN=$(openssl rand -hex 32)
npx -y ai-aero-tools --http            # http://127.0.0.1:3000/mcp
```

- `POST /mcp`: the MCP endpoint (Streamable HTTP, stateless, JSON responses).
- `GET /health`: `{ status, name, version, tools }`, no token needed.

Clients send `Authorization: Bearer <token>`:

```bash
claude mcp add --transport http aero http://localhost:3000/mcp --header "Authorization: Bearer $AERO_MCP_AUTH_TOKEN"
```

### Docker

Released images are on GitHub Container Registry for `linux/amd64` and `linux/arm64`, tagged by
version (`3.0.0`, `3.0`, `3`, `latest`; prereleases only by their full version):

```bash
docker run -d -e AERO_MCP_AUTH_TOKEN=$AERO_MCP_AUTH_TOKEN -p 127.0.0.1:3000:3000 ghcr.io/orad86/ai-aero-tools
```

Or build it from a clone with `docker build -t ai-aero-tools .`.

The image serves HTTP by default. `--stdio` makes it a stdio server, for an MCP client that starts
it with Docker:

```json
{ "command": "docker", "args": ["run", "-i", "--rm", "ghcr.io/orad86/ai-aero-tools", "--stdio"] }
```

The image runs as a non-root user, listens on `0.0.0.0:3000` inside the container, and has a
`HEALTHCHECK` on `/health`. It needs no writable filesystem: `docker-compose.yml` runs it with
`read_only`, all capabilities dropped and `no-new-privileges`:

```bash
AERO_MCP_AUTH_TOKEN=$(openssl rand -hex 32) docker compose up -d
```

## Options

| Flag / variable                | Default                                                   | Meaning                                                                                    |
| ------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `--http`                       | off (stdio)                                               | Serve over HTTP                                                                            |
| `--port`, `PORT`               | `3000`                                                    | HTTP port                                                                                  |
| `--host`, `HOST`               | `127.0.0.1` (`0.0.0.0` in the image)                      | Bind address                                                                               |
| `AERO_MCP_AUTH_TOKEN`          | this or the next is required                              | Bearer token, 16+ characters, logged as caller `default`                                   |
| `AERO_MCP_TOKEN_HASHES_FILE`   | none                                                      | JSON `{"<label>": "<sha256 of token>"}`, one per caller; re-read when it changes           |
| `--no-auth`                    | off                                                       | Run without a token. For local testing only; warns when not bound to loopback              |
| `AERO_MCP_ALLOWED_HOSTS`       | loopback names when bound to loopback; any host otherwise | Host header names the server answers (DNS-rebinding protection)                            |
| `AERO_MCP_RATE_LIMIT`          | `60`                                                      | Requests per client IP per minute on `/mcp`, before the token check; `0` turns it off      |
| `AERO_MCP_TOKEN_RATE_LIMIT`    | `0` (off)                                                 | Requests per token label per minute, after the token check                                 |
| `AERO_MCP_TRUST_PROXY`         | off                                                       | `1`: rate-limit by the first `X-Forwarded-For` hop. Set it only behind a proxy you control |
| `AERO_MCP_CORS_ORIGINS`        | CORS off                                                  | Browser origins allowed to call the server, comma-separated, or `*`                        |
| `AERO_TOOLS_DOMAINS`           | all                                                       | Serve only these domains, e.g. `weather,navigation`                                        |
| `AERO_TOOLS_EXCLUDE`           | none                                                      | Leave out these tools                                                                      |
| `AERO_TOOLS_HIDE_UNCONFIGURED` | off                                                       | `1`: leave out tools whose API key is not set                                              |

Request bodies over 1 MB get `413`. Only `POST` is accepted on `/mcp` (`405` otherwise): the server is
stateless and opens no SSE stream.

`npx -y ai-aero-tools --help` prints the full list.

## Security notes

- **The host's API keys pay for every caller.** `SKYLINK_NOTAM_API_KEY`, `NOTAMIFY_API_KEY`, `API_NINJAS_KEY` and any other
  vendor keys set on the server are used for every client's calls. Share the token only with people
  you would lend those keys to, or leave the keys unset (every tool works without them; the two
  above then use their free source or leave out the extra figures).
- **Chart images are large.** `get_weather_chart` and `analyze_sigwx_charts` return 0.2-0.6 MB per
  chart (at most 3.5 MB per response), which counts against platform response limits and egress.
- **Terminate TLS in front of the server** (a reverse proxy, a platform load balancer). The server
  speaks plain HTTP, and the bearer token must not cross a network in clear text.
- **One token per caller.** Put `{"<label>": "<sha256 of the token>"}` entries in the file named by
  `AERO_MCP_TOKEN_HASHES_FILE`. Only hashes are stored, each request logs its caller's label, and
  editing the file adds or revokes a caller without a restart (a broken edit keeps the last good
  list and logs an error). `AERO_MCP_TOKEN_RATE_LIMIT` then limits each caller on its own.
- **Rotate the single token** by restarting with a new `AERO_MCP_AUTH_TOKEN`.
- **Pin the host names** with `AERO_MCP_ALLOWED_HOSTS` when the server is reachable under a public
  name.
- **Behind a proxy**, all requests come from the proxy's IP, so the per-IP rate limit becomes a
  global one. Set `AERO_MCP_TRUST_PROXY=1` so the limit applies per real client.
- The tools are **not for operational navigation**. Navigation data is a frozen snapshot, and tools
  report its age in `metadata.staleData`.

## Hosting platforms

Any platform that runs a container works. Set `AERO_MCP_AUTH_TOKEN` as a secret, and let the platform
provide `PORT` and TLS.

- **Fly.io:** `fly launch --no-deploy`, `fly secrets set AERO_MCP_AUTH_TOKEN=...`, `fly deploy`. Use
  internal port 3000 and an HTTP health check on `/health`.
- **Render:** a Web Service from the repository using the Dockerfile; health check path `/health`;
  add `AERO_MCP_AUTH_TOKEN` as a secret environment variable.
- **Google Cloud Run:** `gcloud run deploy ai-aero-tools --source . --port 3000 --set-secrets AERO_MCP_AUTH_TOKEN=aero-token:latest`.
