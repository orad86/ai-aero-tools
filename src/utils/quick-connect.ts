// HTTPS GET for a host that drops many new connections without an answer. Waiting on a dropped connection
// does not help, while a fresh one often gets through at once, and fetch() can't be told to give up on
// connecting sooner than its 10 s. So the connection is opened in short attempts, and the request sent on it.

import { request } from "node:https";
import { connect as connectTcp, type Socket } from "node:net";
import { connect as connectTls } from "node:tls";

const HTTPS_PORT = 443;
const CONNECT_TIMEOUT_MS = 2_000;
const CONNECT_ATTEMPTS = 8;
const PAUSE_MS = 500;

function connectOnce(host: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connectTcp({ host, port: HTTPS_PORT });
    const timer = setTimeout(() => {
      socket.destroy(new Error(`no answer within ${String(CONNECT_TIMEOUT_MS / 1000)} s`));
    }, CONNECT_TIMEOUT_MS);
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.removeAllListeners("error");
      resolve(socket);
    });
  });
}

/** An open connection to `host`, tried up to 8 times, 2 s each. */
async function connectQuickly(host: string): Promise<Socket> {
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
      createConnection: () => connectTls({ socket, servername: hostname }),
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
