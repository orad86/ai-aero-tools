// Builds the README demo (docs/images/demo.gif) and the social preview image
// (docs/images/social-preview.png) from a real run of the tools.
//
// Run: npx tsx scripts/build-demo.ts   (needs Google Chrome and ImageMagick 7)
//   CHROME_PATH  Chrome or Chromium binary, when it is not in the macOS default place
//
// Every figure in the images comes from the tool results of this run. The request on the first
// frame is written from the same constants the tools receive, so the two can't drift apart.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { handlers, setLogLevel, tools } from "../src";
import { PROMPTS } from "../src/server/prompts";
import { escapeHtml } from "../src/utils/escape-xml";

setLogLevel("warn");

const OUT = join(__dirname, "..", "docs", "images");
const CHROME =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const WIDTH = 1200;
const HEIGHT = 750;

// Departure two to three hours from now, so that today's TAFs cover the flight.
const offBlock = new Date(Math.ceil(Date.now() / 3_600_000 + 1) * 3_600_000);
const flightDate = offBlock.toISOString().slice(0, 10);
const offBlockTime = `${offBlock.toISOString().slice(11, 13)}00`;

// A northbound flight, so an even level. Speeds and fuel flow are the pilot's own figures.
const F = {
  from: "LGAV",
  to: "LGTS",
  alternate: "LGKV",
  levelFt: 8000,
  tasKt: 115,
  fuelFlowPph: 54,
  climbTasKt: 80,
  climbFpm: 500,
  seatsLbs: 340,
  fuelGal: 50,
  contingencyPercent: 5,
  reserveMin: 45,
};
const LEVEL = String(F.levelFt / 100).padStart(3, "0");
const REQUEST =
  `Plan ${F.from} to ${F.to} today at ${offBlockTime}Z in a Cessna 172S, IFR at FL${LEVEL}, alternate ${F.alternate}. ` +
  `Cruise ${F.tasKt} kt and ${F.fuelFlowPph} lb/h, climb ${F.climbTasKt} kt at ${F.climbFpm} ft/min. ` +
  `Two in front, ${F.seatsLbs} lb, and ${F.fuelGal} gal of fuel. ` +
  `${F.contingencyPercent}% contingency, ${F.reserveMin} min reserve.`;

interface Point {
  identifier: string;
  latitude: number;
  longitude: number;
}

async function call(name: string, args: Record<string, unknown>) {
  const result = await handlers[name]?.(args);
  if (!result?.success) throw new Error(`${name}: ${String(result?.error ?? "unknown tool")}`);
  return result.data;
}

async function fly() {
  const route = await call("find_enroute_route", {
    waypoints: [F.from, F.to],
    cruiseAltitudeFt: F.levelFt,
  });
  const routePoints = (route.waypoints as Point[]).map(({ identifier, latitude, longitude }) => ({
    identifier,
    latitude,
    longitude,
  }));
  const [weather, map, briefing] = await Promise.all([
    call("get_metar_taf", { icao: F.to }),
    call("render_route_map", { title: `${F.from} to ${F.to}`, routePoints }),
    call("generate_flight_briefing", {
      flight: {
        aircraftId: "DEMO1",
        flightRules: "I",
        flightType: "G",
        aircraftType: "C172",
        wakeTurbulence: "L",
        departureIcao: F.from,
        destinationIcao: F.to,
        alternateIcao: F.alternate,
        flightDate,
        offBlockTime,
        cruiseTasKt: F.tasKt,
        cruiseLevel: `F${LEVEL}`,
        routeString: route.routeString,
      },
      performance: {
        cruise: { tasKt: F.tasKt, fuelFlowPph: F.fuelFlowPph },
        climb: { tasKt: F.climbTasKt, rateFpm: F.climbFpm },
      },
      loading: {
        aircraftModel: "C172S",
        stationLoads: [{ station: "frontSeats", weightLbs: F.seatsLbs }],
        fuelGal: F.fuelGal,
      },
      fuelPlan: { contingencyPercent: F.contingencyPercent, finalReserveMin: F.reserveMin },
    }),
  ]);
  return { route, weather, map, briefing };
}

const CSS = `
*{box-sizing:border-box;margin:0}
body{width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;background:#0f1b2d;color:#e8eef6;font:20px/1.45 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
code,.mono{font-family:ui-monospace,Menlo,Consolas,monospace}
#left{position:absolute;left:36px;top:32px;width:480px}
#right{position:absolute;left:552px;top:32px;width:612px;height:660px}
.label{font-size:15px;color:#8fa6c2;margin-bottom:8px}
.ask{background:#1c2f4a;border-radius:12px;padding:16px 18px;min-height:192px}
.step{margin-top:14px}.step code{font-size:18px;color:#8fd0ff}
.step p{font-size:17px;color:#c3d0e0;padding-left:26px;overflow-wrap:anywhere}
.mark{display:inline-block;width:26px;color:#5fd39a}.busy .mark{color:#f0c36a}
#right svg{width:612px;height:442px;border-radius:12px;display:block}
.metar{margin-top:16px;font-size:16px;background:#1c2f4a;border-radius:12px;padding:14px 16px}
#foot{position:absolute;left:36px;bottom:16px;font-size:14px;color:#8fa6c2}
#doc{position:absolute;inset:0;background:#fff;overflow:hidden}
#doc iframe{border:0;width:1240px;height:9000px;transform:scale(${WIDTH / 1240});transform-origin:0 0}
.card h2{font-size:30px;line-height:1.2;margin-bottom:18px}
.card dl{display:grid;grid-template-columns:200px 1fr;gap:5px 0;font-size:20px}
.card dt{color:#8fa6c2}.card dd{font-weight:600}
.card h3{font-size:18px;color:#f0c36a;margin:18px 0 6px}
.cmd{font-size:16px;line-height:1.35;margin-bottom:8px;color:#c3d0e0}.cmd code{font-size:18px;color:#8fd0ff}
.card li{font-size:18px;margin:0 0 5px 20px;color:#dbe4ef}
[hidden]{display:none!important}`;

function hhmm(minutes: number): string {
  const total = Math.round(minutes);
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")} min`;
}

/** The map without its margin: the 720 x 520 area inside the 800 x 600 image, or its right part. */
function cropMap(svg: string, width = 720): string {
  return svg.replace('viewBox="0 0 800 600"', `viewBox="${760 - width} 40 ${width} 520"`);
}

/** Three of the skill's commands, with the server's own descriptions. */
function skillCommands(): string {
  return ["challenge-plan", "watch-flight", "brief-assumptions"]
    .map((name) => {
      const prompt = PROMPTS.find((p) => p.name === name);
      if (!prompt) throw new Error(`The server has no prompt ${name}.`);
      return `<p class="cmd"><code>/aero:${name}</code><br>${escapeHtml(prompt.summary)}</p>`;
    })
    .join("");
}

function demoPage({ route, weather, map, briefing }: Awaited<ReturnType<typeof fly>>): string {
  const { navLog, fuel, weightBalance, airports } = briefing;
  const age = /Data is [^.]*?old/.exec((route.notes as string[]).join(" "))?.[0] ?? "";
  const cycles = /\d+ AIRAC cycles/.exec(age)?.[0];
  const checks = [
    cycles && `Airway data is ${cycles} old: check the route on current charts`,
    (airports as { notams: unknown }[]).some((a) => a.notams === null) &&
      "NOTAMs not included: no API key was set",
    (briefing.notes as string[]).some((n) => n.includes("is a typical value")) &&
      "Empty weight is a typical value: use the aircraft's own",
    (briefing.notes as string[]).some((n) => n.startsWith("Defaults used")) &&
      "Descent speed and climb fuel are defaults",
  ].filter(Boolean) as string[];
  const steps = [
    ["find_enroute_route", route.routeString],
    ["render_route_map", `${(map.legs as unknown[]).length} legs, ${map.totalDistanceNm} NM`],
    ["get_metar_taf", `${F.to} weather, from aviationweather.gov`],
    ["generate_flight_briefing", "Nav log, fuel, weight and balance, weather, forms"],
  ] as const;
  const facts = [
    ["Distance", `${navLog.totals.distanceNm} NM`],
    ["Time en route", hhmm(navLog.totals.eteMin)],
    ["Ground speed", `${navLog.totals.averageGroundSpeedKt} kt`],
    ["Trip fuel", `${fuel.tripLbs} lb`],
    ["Fuel required", `${fuel.requiredLbs} lb, ${fuel.onboardLbs} lb on board`],
    [
      "Takeoff weight",
      `${weightBalance.takeoffWeightLbs} lb, ${weightBalance.isWithinLimits ? "within" : "OUTSIDE"} limits`,
    ],
  ];
  return `<!DOCTYPE html><meta charset="utf-8"><style>${CSS}</style>
<div id="left"><div class="label">You ask your AI assistant</div><div class="ask" id="ask"></div>
${steps
  .map(
    ([name, text], i) =>
      `<div class="step" id="s${i}"><span class="mark"></span><code>${name}</code><p>${escapeHtml(String(text))}</p></div>`,
  )
  .join("")}</div>
<div id="right"><div id="map">${cropMap(map.svg)}
<div class="metar mono" id="metar">${escapeHtml(weather.metar.raw)}<br>${escapeHtml(weather.taf?.raw ?? "")}</div></div>
<div class="card" id="card"><h2>${F.from} to ${F.to}, ready to check</h2>
<dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(String(v))}</dd>`).join("")}</dl>
<h3>The tools also say what to verify</h3><ul>${checks.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
<h3>Go further with the built-in skill</h3>${skillCommands()}</div></div>
<div id="foot">Replay of real tool output, ${flightDate}. For planning and study, not operational navigation.</div>
<div id="doc"><iframe srcdoc="${escapeHtml(briefing.formattedHtml)}"></iframe></div>
<script>
const request=${JSON.stringify(REQUEST)};
const $=(id)=>document.getElementById(id);
function show(f){
  $("ask").textContent=request.slice(0,Math.ceil(request.length*(f.typed??1)));
  for(let i=0;i<4;i++){const s=$("s"+i),busy=i===f.done;
    s.hidden=i>f.done||(busy&&!f.busy);s.className=busy?"step busy":"step";
    s.querySelector(".mark").textContent=busy?"•":"✓";s.querySelector("p").hidden=busy;}
  $("map").hidden=f.done<2||!!f.card;$("metar").hidden=f.done<3;$("card").hidden=!f.card;
  $("doc").hidden=f.scroll===undefined;
  $("doc").firstChild.style.marginTop=-(f.scroll??0)+"px";
}
</script>`;
}

function socialPage(svg: string): string {
  return `<!DOCTYPE html><meta charset="utf-8"><style>${CSS}
body{width:1280px;height:640px}
h1{font-size:76px;line-height:1.05;letter-spacing:-1px}p{font-size:34px;line-height:1.3;margin-top:26px;color:#dbe4ef}
.t{position:absolute;left:64px;top:128px;width:560px}.t .s{font-size:24px;color:#8fa6c2}
.m{position:absolute;right:0;top:0;width:600px;height:640px;overflow:hidden}
.m svg{position:absolute;right:0;top:0;height:640px;width:600px}</style>
<div class="t"><h1>ai-aero-tools</h1><p>Let an AI assistant plan a flight, with figures you can check.</p>
<p class="s">${tools.length} open-source aviation tools, and a skill<br>that plans, watches and challenges a flight</p></div><div class="m">${cropMap(svg, 487)}</div>`;
}

interface Frame {
  ms: number;
  state: Record<string, unknown>;
}

function storyboard(): Frame[] {
  const frames: Frame[] = [];
  const add = (ms: number, state: Record<string, unknown>) => frames.push({ ms, state });
  for (let i = 1; i <= 8; i++) add(150, { typed: i / 8, done: 0 });
  add(2600, { done: 0 });
  for (let i = 0; i < 4; i++) {
    add(700, { done: i, busy: true });
    add(i === 3 ? 700 : 1900, { done: i + 1 });
  }
  add(1800, { done: 4, scroll: 0 });
  // Scroll to the nav log, stop to read it, then on to weight and balance.
  const scrollTo = (from: number, to: number) => {
    for (let i = 1; i <= 8; i++)
      add(80, { done: 4, scroll: Math.round(from + ((to - from) * i) / 8) });
  };
  scrollTo(0, NAV_LOG);
  add(2600, { done: 4, scroll: NAV_LOG });
  scrollTo(NAV_LOG, BALANCE);
  add(2400, { done: 4, scroll: BALANCE });
  add(8000, { done: 4, card: true });
  return frames;
}
let NAV_LOG = 0;
let BALANCE = 0;

/** A minimal DevTools client: enough to open pages, run a script and take screenshots. */
async function openChrome(dir: string) {
  const chrome = spawn(
    CHROME,
    ["--headless=new", "--no-first-run", "--hide-scrollbars", "--remote-debugging-port=0"].concat(
      `--user-data-dir=${join(dir, "chrome")}`,
      "about:blank",
    ),
    { stdio: "ignore" },
  );
  const portFile = join(dir, "chrome", "DevToolsActivePort");
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const target = targets.find((t) => t.type === "page");
  if (!target) throw new Error("Chrome opened no page.");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  let id = 0;
  const waiting = new Map<number, (message: any) => void>();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    const settle = waiting.get(message.id);
    if (typeof settle === "function") settle(message);
    waiting.delete(message.id);
  });
  const send = (method: string, params: object = {}): Promise<any> =>
    new Promise((resolve, reject) => {
      waiting.set(++id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  const run = async (expression: string) => {
    const r = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  return {
    run,
    async open(html: string, width: number, height: number) {
      const file = join(dir, "page.html");
      writeFileSync(file, html);
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send("Page.navigate", { url: `file://${file}` });
      await sleep(300);
      // The load event waits for the map tiles too.
      await run(
        `new Promise(r=>document.readyState==="complete"?r():addEventListener("load",()=>r()))`,
      );
    },
    async screenshot(file: string) {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(file, Buffer.from(data, "base64"));
    },
    async close() {
      // Asked to close, Chrome also ends its helper processes, which write to the profile folder.
      const exited = new Promise((resolve) => chrome.once("exit", resolve));
      await send("Browser.close");
      await exited;
    },
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<void> {
  const flight = await fly();
  const dir = mkdtempSync(join(tmpdir(), "aero-demo-"));
  const chrome = await openChrome(dir);
  try {
    await chrome.open(demoPage(flight), WIDTH, HEIGHT);
    // Layout only: on screen the nav log table scrolls sideways, so give it room to show whole.
    await chrome.run(`(()=>{const d=document.querySelector("iframe").contentDocument;
      const s=d.createElement("style");s.textContent="*{max-width:none!important}body{width:1200px!important;margin:0 auto!important}";
      d.head.append(s)})()`);
    const headingTop = (text: string) =>
      chrome.run(`(()=>{const d=document.querySelector("iframe").contentDocument;
        const h=[...d.querySelectorAll("*")].find(e=>!e.children.length&&e.textContent.trim()===${JSON.stringify(text)});
        return Math.round(h.getBoundingClientRect().top*${WIDTH / 1240})-24})()`);
    NAV_LOG = await headingTop("3. Navigation log");
    BALANCE = await headingTop("4. Weight and balance");

    const gif: string[] = [];
    for (const [i, { ms, state }] of storyboard().entries()) {
      await chrome.run(`show(${JSON.stringify(state)})`);
      const file = join(dir, `f${String(i).padStart(3, "0")}.png`);
      await chrome.screenshot(file);
      gif.push("-delay", String(ms / 10), file);
    }
    execFileSync("magick", [
      ...["-loop", "0", ...gif, "+dither", "-colors", "128", "-layers", "Optimize"],
      join(OUT, "demo.gif"),
    ]);
    await chrome.open(socialPage(flight.map.svg), 1280, 640);
    await chrome.screenshot(join(OUT, "social-preview.png"));
  } finally {
    await chrome.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(`Wrote demo.gif and social-preview.png to ${OUT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
