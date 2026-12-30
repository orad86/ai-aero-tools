# Security policy

## Reporting a vulnerability

Please report security problems privately, through GitHub's private vulnerability reporting: **[report a vulnerability](https://github.com/orad86/ai-aero-tools/security/advisories/new)** (you need a GitHub account). The form is also under the repository's **Security** tab. Do not open a public issue for a vulnerability.

Include what you found, how to reproduce it, and what an attacker could do with it. Reports are acknowledged as soon as possible. Once a fix is released, the advisory is published with credit to you, unless you prefer otherwise.

## Supported versions

Only the latest release gets security fixes.

## Verifying a release

The npm package and the Docker image are built by [release.yml](.github/workflows/release.yml) and carry signed provenance:

```bash
npm audit signatures   # in a project that has ai-aero-tools installed
gh attestation verify oci://ghcr.io/orad86/ai-aero-tools:<version> --owner orad86   # 3.1.33 and later
```

## Scope

In scope: the package code, the MCP server (stdio and HTTP), and the Docker image. Typical issues: server-side request forgery through a tool argument, script injection into generated HTML or SVG, the HTTP server's authentication, host checks, rate limit or body cap, and secrets leaking into logs or errors.

Out of scope: problems in the third-party services the tools call (report those to the service), and the accuracy of aeronautical data. The data is a planning aid, not for operational navigation; see [DATA-SOURCES.md](DATA-SOURCES.md).

## Running the HTTP server safely

See [docs/deployment.md](docs/deployment.md): set `AERO_MCP_AUTH_TOKEN`, keep TLS at a proxy in front of the server, and remember that keys you configure (`SKYLINK_NOTAM_API_KEY`, `NOTAMIFY_API_KEY`, `API_NINJAS_KEY`) pay for every caller's requests.
