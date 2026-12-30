// HTTPS GET for a host that drops many new connections without an answer. Waiting on a dropped connection
// does not help, while a fresh one often gets through at once, and fetch() can't be told to give up on
// connecting sooner than its 10 s. So the connection is opened in short attempts, and the request sent on it.

import { request } from "node:https";
import { connect, type TLSSocket } from "node:tls";

const HTTPS_PORT = 443;
const CONNECT_TIMEOUT_MS = 2_000;
const CONNECT_ATTEMPTS = 8;
const PAUSE_MS = 500;

/** TCP and TLS together: the host drops connections in the TLS handshake too. */
function connectOnce(host: string): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port: HTTPS_PORT, servername: host });
    const timer = setTimeout(() => {
      socket.destroy(new Error(`no answer within ${String(CONNECT_TIMEOUT_MS / 1000)} s`));
    }, CONNECT_TIMEOUT_MS);
    const onError = (error: Error) => {
      clearTimeout(timer);
      reject(error);
    };
    socket.once("error", onError);
    socket.once("secureConnect", () => {
      clearTimeout(timer);
      socket.off("error", onError);
      resolve(socket);
    });
  });
}

/** An open TLS connection to `host`, tried up to 8 times, 2 s each. */
async function connectQuickly(host: string): Promise<TLSSocket> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await connectOnce(host);
    } catch (error) {
      if (attempt === CONNECT_ATTEMPTS) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`no connection in ${String(CONNECT_ATTEMPTS)} attempts (${reason})`);
      }
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  }
}

/** GET an https URL. `timeoutMs` is for the answer, once connected. */
export async function quickConnectGet(
  url: string,
  options: { headers: Record<string, string>; timeoutMs: number },
): Promise<Response> {
  const { hostname } = new URL(url);
  const socket = await connectQuickly(hostname);
  return new Promise((resolve, reject) => {
    const outgoing = request(url, {
      headers: options.headers,
      signal: AbortSignal.timeout(options.timeoutMs),
      createConnection: () => socket,
    });
    outgoing.once("error", reject);
    outgoing.once("response", (incoming) => {
      const chunks: Buffer[] = [];
      incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
      incoming.once("error", reject);
      incoming.once("end", () => {
        const retryAfter = incoming.headers["retry-after"];
        resolve(
          new Response(Buffer.concat(chunks).toString("utf8"), {
            status: incoming.statusCode,
            headers: retryAfter ? { "retry-after": retryAfter } : {},
          }),
        );
      });
    });
    outgoing.end();
  });
}
