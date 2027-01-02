// The guard that keeps the suite offline. Each test takes the attempts it made, or the guard would
// fail it, which is what happens to any other test that reaches the network.

import { createServer, get as httpGet } from "node:http";
import { get } from "node:https";
import type { AddressInfo } from "node:net";

import { describe, expect, it } from "vitest";

import { callTool } from "../bench/check";
import { takeNetworkAttempts } from "./helpers/network-guard";

describe("network guard", () => {
  it("refuses and records fetch()", async () => {
    await expect(fetch("https://aviationweather.gov/api/data/metar")).rejects.toThrow(TypeError);
    expect(takeNetworkAttempts()).toEqual(["https://aviationweather.gov/api/data/metar"]);
  });

  it("refuses and records a socket opened without fetch()", async () => {
    const error = await new Promise<Error>((resolve) => {
      get("https://api.open-meteo.com/v1/gfs").once("error", resolve);
    });
    expect(error.message).toContain("refused to connect to api.open-meteo.com");
    expect(takeNetworkAttempts()).toEqual(["api.open-meteo.com"]);
  });

  it("refuses plain HTTP and an IP address too", async () => {
    // 203.0.113.0/24 is TEST-NET-3: documentation addresses that lead nowhere.
    const error = await new Promise<Error>((resolve) => {
      httpGet("http://203.0.113.10/").once("error", resolve);
    });
    expect(error.message).toContain("refused to connect to 203.0.113.10");
    expect(takeNetworkAttempts()).toEqual(["203.0.113.10"]);
  });

  it("records a request that the tool handled without failing", async () => {
    const airport = await callTool("get_airport", { icao: "KCPR" });
    expect(airport.elevationFt).toBeNull();
    expect(takeNetworkAttempts()).not.toEqual([]);
  });

  it("lets a test talk to its own server", async () => {
    const server = createServer((_, response) => response.end("ok"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${String(port)}/`);
    expect(await response.text()).toBe("ok");
    server.close();
    expect(takeNetworkAttempts()).toEqual([]);
  });
});
