// Refuses connections that leave this computer and remembers them, so that a test which tried to reach a
// live service fails even when the tool under test handled the refusal. tests/setup/offline-network.ts
// installs it for every test file.
//
// Covers this process only: fetch(), and every TCP or TLS socket (node:http, node:https, node:tls,
// node:net). Not covered: child processes, and DNS queries on their own.

import net from "node:net";

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|::1|\[::1\])$/;

interface Guard {
  attempts: string[];
}

// On globalThis, so that the setup file and a test that imports this module share one record.
const store = globalThis as typeof globalThis & { networkGuard?: Guard };

function refuse(target: string): Error {
  store.networkGuard?.attempts.push(target);
  return new Error(`The tests run offline: refused to connect to ${target}`);
}

function guardFetch(): void {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.protocol === "data:" || LOOPBACK.test(url.hostname)) return realFetch(input, init);
    // A TypeError, as fetch() throws when a connection fails.
    refuse(url.href);
    throw new TypeError(`fetch failed: the tests run offline (${url.href})`);
  };
}

/** The host a Socket.connect() call is for; null for a local pipe. */
function hostOf(args: unknown[]): string | null {
  // net.connect() passes its arguments on as one array.
  const [first, second] = (Array.isArray(args[0]) ? args[0] : args) as unknown[];
  // A port, as a number or as digits, with an optional host.
  if (typeof first === "number" || (typeof first === "string" && /^\d+$/.test(first)))
    return typeof second === "string" ? second : "localhost";
  if (typeof first !== "object" || first === null) return null;
  const { path, host } = first as { path?: string; host?: string };
  return path ? null : (host ?? "localhost");
}

function guardSockets(): void {
  const realConnect = net.Socket.prototype.connect as (...args: unknown[]) => net.Socket;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]): net.Socket {
    const host = hostOf(args);
    if (host === null || LOOPBACK.test(host)) return realConnect.apply(this, args);
    // On the next tick, as a real failure arrives: node:tls still needs the socket when connect() returns.
    const error = refuse(host);
    process.nextTick(() => this.destroy(error));
    return this;
  } as typeof net.Socket.prototype.connect;
}

export function installNetworkGuard(): void {
  if (store.networkGuard) return;
  store.networkGuard = { attempts: [] };
  guardFetch();
  guardSockets();
}

/** The refused connections since the last call. */
export function takeNetworkAttempts(): string[] {
  return store.networkGuard?.attempts.splice(0) ?? [];
}
