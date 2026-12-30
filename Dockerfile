# syntax=docker/dockerfile:1
# MCP server for the ai-aero-tools public tools. Streamable HTTP by default:
#   docker build -t ai-aero-tools .
#   docker run -e AERO_MCP_AUTH_TOKEN=$(openssl rand -hex 32) -p 127.0.0.1:3000:3000 ai-aero-tools
# Over stdio, as an MCP client launches it:
#   docker run -i --rm ai-aero-tools --stdio
# See docs/deployment.md.

FROM node:22-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
LABEL org.opencontainers.image.title="ai-aero-tools" \
      org.opencontainers.image.description="Aviation MCP server for pilots and dispatchers: flight planning, NOTAMs, weather, routes and briefings" \
      org.opencontainers.image.source="https://github.com/orad86/ai-aero-tools" \
      org.opencontainers.image.licenses="MIT" \
      io.modelcontextprotocol.server.name="io.github.orad86/aviation-flight-planning"
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY skills ./skills
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["node", "dist/mcp-server.js"]
CMD ["--http"]
