#!/usr/bin/env sh
# Add ai-aero-tools to Claude Code. Uncomment the one you want; each adds a server named "aero".

# Local, over stdio (the server runs on demand through npx):
claude mcp add aero -- npx -y ai-aero-tools

# Local, with the SIGWX chart tool enabled:
# claude mcp add aero --env NOTAMIFY_API_KEY="$NOTAMIFY_API_KEY" -- npx -y ai-aero-tools

# A server you run with --http or Docker (see docs/deployment.md):
# claude mcp add --transport http aero https://aero.example.com/mcp \
#   --header "Authorization: Bearer $AERO_MCP_AUTH_TOKEN"
