# Tool review checklist

A public tool may move to `REVIEWED_TOOLS` only when every box below is checked. Copy the table
into the domain review PR with one row per tool.

## Automated (CI must pass)

- [ ] Built with `defineTool`, with an `example` input
- [ ] In `REVIEWED_TOOLS`; its folder is in `review-scope.json`
- [ ] `npm run format:check`, `npm run lint` (strict rules in scope), `npm run typecheck:strict`
- [ ] `tests/tools/generic-contract.test.ts` and `tests/tools/isolation.test.ts` pass for it
- [ ] Its own tests cover: the happy path, a validation error, an upstream failure (mocked) and one
      domain edge case

## Reviewer

**Safe**

- [ ] zod bounds on every input (latitude ±90, longitude ±180, maximum radius, string lengths, ICAO
      pattern)
- [ ] Every network call goes through `safeFetch` or has a timeout; caller-supplied URLs only from an
      allowlist
- [ ] HTML output escaped (`escapeHtml` / `escapeXml`)
- [ ] No secrets in logs or errors
- [ ] Upstream failures give actionable errors

**Simple**

- [ ] One responsibility; no dead code, unused parameters or hidden state
- [ ] Named steps instead of clever one-liners

**Clear**

- [ ] Names follow [the conventions](conventions.md), with units in names
- [ ] Each aviation formula has JSDoc citing its source (e.g. FAA-H-8083-25, ICAO Doc 8168)
- [ ] The description follows the template: purpose, key inputs, output shape, optional "Pairs well
      with:"

**Maintainable by a junior developer**

- [ ] Within the size and complexity limits; no `any`
- [ ] Logic split from I/O and HTML
- [ ] Tests read as examples

**Renames**

- [ ] A renamed tool or parameter is listed as breaking in `CHANGELOG.md`

## Per-tool table

| Tool        | defineTool + example | Tests (4 kinds) | Safe | Simple | Clear | Maintainable | Alias |
| ----------- | -------------------- | --------------- | ---- | ------ | ----- | ------------ | ----- |
| `tool_name` | ☐                    | ☐               | ☐    | ☐      | ☐     | ☐            | ☐     |
