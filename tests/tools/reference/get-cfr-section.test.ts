// get_cfr_section: eCFR versioner XML → text, the issue date, and failures. fetch is stubbed.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearVersionerCache, getCfrSectionTool } from "../../../src/tools/reference";

const TITLES = {
  titles: [
    { number: 1, up_to_date_as_of: "2026-12-01", latest_issue_date: "2026-11-01" },
    { number: 14, up_to_date_as_of: "2026-12-03", latest_issue_date: "2026-11-23" },
  ],
};

const SECTION_91_155 = `<?xml version="1.0" encoding="UTF-8"?>
<DIV8 N="91.155" TYPE="SECTION" hierarchy_metadata="{&quot;citation&quot;:&quot;14 CFR 91.155&quot;}">
<HEAD>§ 91.155 Basic VFR weather minimums.</HEAD>
<P>(a) Except as provided in paragraph (b) of this section, no person may operate an aircraft under VFR <I>when</I> the flight visibility is less than that prescribed &#8212; see the table:</P>
<TABLE border="1">
<THEAD>
<TR>
<TH class="c">Airspace</TH>
<TH>Flight visibility</TH>
<TH>Distance from clouds</TH>
</TR>
</THEAD>
<TBODY>
<TR>
<TD>Class B</TD>
<TD>3 statute
miles</TD>
<TD>Clear of Clouds.</TD>
</TR>
<TR>
<TD> </TD>
<TD></TD>
<TD>1,000 feet above.</TD>
</TR>
</TBODY>
</TABLE>
<P>(b) A helicopter may be operated within <FR>1/2</FR> mile of the runway.</P>
<CITA TYPE="N">[Docket 24458, 56 FR 65660, Dec. 17, 1991]</CITA>
</DIV8>`;

type Reply = { body: string; status?: number };

function stubFetch(...replies: Reply[]) {
  const fetchMock = vi.fn();
  for (const { body, status = 200 } of replies)
    fetchMock.mockResolvedValueOnce(new Response(body, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const titles = (): Reply => ({ body: JSON.stringify(TITLES) });
const get = (args: Record<string, unknown>) => getCfrSectionTool.execute(args);

beforeEach(() => {
  clearVersionerCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("get_cfr_section", () => {
  it("returns the heading, one line per paragraph or table row, and the amendment citations", async () => {
    const fetchMock = stubFetch(titles(), { body: SECTION_91_155 });
    const response = await get({ section: "91.155" });
    if (!response.success) throw new Error(response.error);
    expect(response.data).toMatchObject({
      citation: "14 CFR 91.155",
      part: "91",
      section: "91.155",
      appendix: null,
      heading: "§ 91.155 Basic VFR weather minimums.",
      isTruncated: false,
      source: "[Docket 24458, 56 FR 65660, Dec. 17, 1991]",
      upToDateAsOf: "2026-12-03",
    });
    expect(response.data.text.split("\n")).toEqual([
      "(a) Except as provided in paragraph (b) of this section, no person may operate an aircraft under VFR when the flight visibility is less than that prescribed — see the table:",
      "Airspace | Flight visibility | Distance from clouds",
      "Class B | 3 statute miles | Clear of Clouds.",
      "| | 1,000 feet above.",
      "(b) A helicopter may be operated within 1/2 mile of the runway.",
    ]);
    const url = new URL(String(fetchMock.mock.calls[1]?.[0]));
    expect(url.pathname).toBe("/api/versioner/v1/full/2026-12-03/title-14.xml");
    expect(url.searchParams.get("section")).toBe("91.155");
  });

  it("asks for an appendix by part and name, and reuses the issue date for an hour", async () => {
    const appendix = `<DIV9 N="Appendix D to Part 91" TYPE="APPENDIX"><HEAD>Appendix D to Part 91—Airports/Locations</HEAD><P>Section 1. Locations.</P></DIV9>`;
    const fetchMock = stubFetch(titles(), { body: appendix }, { body: SECTION_91_155 });
    const first = await get({ part: 91, appendix: "Appendix D to Part 91" });
    if (!first.success) throw new Error(first.error);
    expect(first.data.citation).toBe("14 CFR Part 91, Appendix D");
    expect(first.data.source).toBeNull();
    const url = new URL(String(fetchMock.mock.calls[1]?.[0]));
    expect(url.searchParams.get("part")).toBe("91");
    expect(url.searchParams.get("appendix")).toBe("Appendix D to Part 91");
    const second = await get({ section: "91.155" });
    expect(second.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("cuts long text at maxChars and says so", async () => {
    const long = `<DIV8><HEAD>§ 1.1 General definitions.</HEAD><P>${"x".repeat(1500)}</P></DIV8>`;
    stubFetch(titles(), { body: long });
    const response = await get({ section: "1.1", maxChars: 1000 });
    if (!response.success) throw new Error(response.error);
    expect(response.data.text).toHaveLength(1000);
    expect(response.data.isTruncated).toBe(true);
    expect(response.data.notes.join(" ")).toContain("cut at 1000 of 1500");
  });

  it("names the missing section and points to search_cfr_regulations", async () => {
    stubFetch(titles(), { body: '{"error":"No matching content found."}', status: 404 });
    const response = await get({ section: "91.9999" });
    expect(response.success).toBe(false);
    if (!response.success) {
      expect(response.error).toContain("No section 91.9999");
      expect(response.error).toContain("search_cfr_regulations");
    }
  });

  it("fails with the reason on an eCFR error, a bot-check page or an odd titles list", async () => {
    stubFetch(titles(), { body: "<html>502 Bad Gateway</html>", status: 502 });
    const busy = await get({ section: "91.151" });
    if (busy.success) throw new Error("expected a failure");
    expect(busy.error).toContain("HTTP 502");
    stubFetch({ body: "<html>blocked</html>" });
    const blocked = await get({ section: "91.151" });
    if (blocked.success) throw new Error("expected a failure");
    expect(blocked.error).toContain("unexpected format");
    stubFetch(titles(), { body: "<html>blocked</html>" });
    const page = await get({ section: "91.151" });
    if (page.success) throw new Error("expected a failure");
    expect(page.error).toContain("unexpected format");
  });

  it("says eCFR did not answer when the request times out", async () => {
    const timeout = Object.assign(new Error("The operation was aborted due to timeout"), {
      name: "TimeoutError",
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));
    const response = await get({ section: "91.151" });
    if (response.success) throw new Error("expected a failure");
    expect(response.error).toBe("eCFR did not answer within 30 s. Try again shortly.");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const offline = await get({ section: "91.151" });
    if (offline.success) throw new Error("expected a failure");
    expect(offline.error).toContain("could not be reached (fetch failed)");
  });

  it("needs a section, or part with appendix, and a section number without §", async () => {
    for (const args of [
      {},
      { section: "91.151", appendix: "Appendix D to Part 91", part: 91 },
      { appendix: "Appendix D to Part 91" },
      { section: "§91.151" },
      { section: "91.151", maxChars: 10 },
    ]) {
      const response = await get(args);
      expect(response.success, JSON.stringify(args)).toBe(false);
    }
  });
});
