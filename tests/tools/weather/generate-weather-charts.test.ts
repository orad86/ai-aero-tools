import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { safeFetchBuffer } = vi.hoisted(() => ({ safeFetchBuffer: vi.fn() }));
vi.mock("../../../src/utils/safe-fetch", () => ({ safeFetchBuffer }));

import { generateWeatherChartsTool } from "../../../src/tools/weather";
import { sniffImageType } from "../../../src/utils/weather/chart-image";

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const SIGWX = "https://en.vedur.is/photos/flugkort/PGDE14_EGRR_1200.png";
const WINDS = "https://www.ippc.no/ippc/displaytif?chartName=PWBE25&slotUtc=12";

beforeEach(() => safeFetchBuffer.mockReset());
afterEach(() => vi.restoreAllMocks());

async function ok(args: Record<string, unknown>) {
  const result = await generateWeatherChartsTool.execute(args);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe("generate_weather_charts", () => {
  it("embeds each chart as a data URL typed from its bytes, not its Content-Type", async () => {
    safeFetchBuffer.mockResolvedValue({
      buffer: PNG_BYTES,
      contentType: "image/tiff",
      lastModified: "Mon, 07 Dec 2026 11:36:04 GMT",
    });
    const data = await ok({
      charts: [
        { title: "Winds FL340", url: WINDS, validTime: "12 UTC 08 DEC", source: "WAFC London" },
      ],
    });
    expect(safeFetchBuffer).toHaveBeenCalledWith(
      WINDS,
      expect.objectContaining({ allowedDomains: ["ippc.no", "vedur.is", "aviationweather.gov"] }),
    );
    expect(data.formattedHtml).toContain(
      `src="data:image/png;base64,${PNG_BYTES.toString("base64")}"`,
    );
    expect(data.formattedHtml).toContain("Valid: 12 UTC 08 DEC");
    expect(data.charts).toEqual([
      {
        title: "Winds FL340",
        url: WINDS,
        validTime: "12 UTC 08 DEC",
        isEmbedded: true,
        lastModifiedUtc: "2026-12-07T11:36:04.000Z",
        note: null,
      },
    ]);
  });

  it("links a chart it cannot embed and says why", async () => {
    safeFetchBuffer.mockResolvedValueOnce({
      buffer: Buffer.from("<html>error</html>"),
      contentType: "text/html",
    });
    safeFetchBuffer.mockRejectedValueOnce(new Error("Request timed out after 30000ms"));
    const data = await ok({
      charts: [
        { title: "SIGWX", url: SIGWX },
        { title: "Winds", url: WINDS },
      ],
    });
    expect(data.charts.map((chart) => chart.isEmbedded)).toEqual([false, false]);
    expect(data.charts[0]?.note).toContain("did not return a PNG");
    expect(data.charts[1]?.note).toContain("timed out");
    expect(data.formattedHtml).toContain(`<a href="${SIGWX}">Open the chart</a>`);
  });

  it("never fetches a URL off the allowlist", async () => {
    const data = await ok({
      charts: [
        { title: "Metadata", url: "http://169.254.169.254/latest" },
        { title: "Lookalike", url: "https://vedur.is.example.com/x.png" },
      ],
    });
    expect(safeFetchBuffer).not.toHaveBeenCalled();
    expect(data.skippedCharts.map((chart) => chart.title)).toEqual(["Metadata", "Lookalike"]);
    expect(data.formattedHtml).toBe("");
  });

  it("recognises PNG, GIF, JPEG and WebP signatures only", () => {
    expect(sniffImageType(PNG_BYTES)).toBe("image/png");
    expect(sniffImageType(Buffer.from("GIF89a"))).toBe("image/gif");
    expect(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(Buffer.from("RIFF0000WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(Buffer.from([0x49, 0x49, 0x2a, 0x00]))).toBeNull(); // TIFF
  });

  it("rejects an empty chart list and non-URLs", async () => {
    expect((await generateWeatherChartsTool.execute({ charts: [] })).success).toBe(false);
    const bad = await generateWeatherChartsTool.execute({
      charts: [{ title: "x", url: "not a url" }],
    });
    expect(bad.success).toBe(false);
  });
});
