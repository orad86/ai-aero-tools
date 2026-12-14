# The knowledge-base tool

A deployment often has its own material — a training library, an ops manual, a company's
procedures — that a caller should be able to search alongside the aviation tools. That material,
its retrieval logic and its credentials do not belong in this package ([conventions.md](conventions.md):
"no deployment code," "no app-specific defaults"). So `search_knowledge_base` is a plain HTTP
client: it forwards the caller's query to an endpoint the deployment runs itself, and returns what
that endpoint answers.

## Configuring it

| Environment variable              | Required | Use                                                                                                                                                                                                                |
| --------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AERO_KNOWLEDGE_BASE_URL`         | yes      | The deployment's own search endpoint.                                                                                                                                                                              |
| `AERO_KNOWLEDGE_BASE_API_KEY`     | yes      | Sent as `Authorization: Bearer <key>`.                                                                                                                                                                             |
| `AERO_KNOWLEDGE_BASE_COLLECTIONS` | no       | The deployment's collections as `id: what it covers; …`, added to the tool description so an agent knows which to call. List one first, and say so, to have it searched first. Read once, when the tool is loaded. |

Without both, the tool answers `{ success: false, error }` naming the two variables, and
`createTools({ hideUnconfigured: true })` leaves it out, as for any tool with `requiresEnv`.

## The endpoint's contract

- **Request:** `POST <AERO_KNOWLEDGE_BASE_URL>`, `Authorization: Bearer <AERO_KNOWLEDGE_BASE_API_KEY>`,
  `Content-Type: application/json`, body:

  | Field             | Type   | Required | Description                                                                                                  |
  | ----------------- | ------ | -------- | ------------------------------------------------------------------------------------------------------------ |
  | `collection`      | string | yes      | Which part of the deployment's material to search (its own vocabulary — a course, a manual, a product area). |
  | `query`           | string | yes      | Free-text search query.                                                                                      |
  | `maxResultsCount` | number |          | How many passages to return (1–50). Default and cap are the endpoint's choice.                               |

- **Response:** HTTP 200 with `{ passages: KnowledgePassage[] }`, where

  ```ts
  type KnowledgePassage = {
    passageText: string;
    /** What to cite, e.g. "Pilot's Handbook of Aeronautical Knowledge, 5-22 — Stalls". */
    citationText: string;
    /** Who the passage's rule binds, when one in particular (a country's authority, a standards body). */
    authorityLabel?: string;
    /** True for a cross-collection reference tier the endpoint adds as a fallback. */
    isGeneralReference: boolean;
    /** Only the order within one answer means anything. */
    relevanceScore: number;
  };
  ```

  Any other status, or a body of another shape, becomes a tool error. On an error status, a JSON
  body's `message` is passed to the caller — e.g. for an unknown collection, the valid ones — and
  only a 5xx asks to try again. The tool waits 20 s.

The tool is standalone ([conventions.md](conventions.md), "no instance-bound inputs"): no history,
no session, just `collection` and `query` per call.

## A minimal endpoint

```ts
import { createServer } from "node:http";

const KEY = process.env.KNOWLEDGE_BASE_KEY; // the same value as AERO_KNOWLEDGE_BASE_API_KEY

createServer(async (req, res) => {
  if (req.method !== "POST" || req.headers.authorization !== `Bearer ${KEY}`) {
    res.writeHead(req.method === "POST" ? 401 : 405).end();
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  const { collection, query, maxResultsCount = 10 } = JSON.parse(body);
  const passages = await mySearch(collection, query, maxResultsCount); // your retrieval
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ passages }));
}).listen(4000);
```
