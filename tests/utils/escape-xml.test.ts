import { describe, it, expect } from "vitest";
import { escapeHtml, escapeXml } from "../../src/utils/escape-xml";

describe("escapeXml", () => {
  it("escapes ampersand", () => {
    expect(escapeXml("Tom & Jerry")).toBe("Tom &amp; Jerry");
  });

  it("escapes less-than", () => {
    expect(escapeXml("a < b")).toBe("a &lt; b");
  });

  it("escapes greater-than", () => {
    expect(escapeXml("a > b")).toBe("a &gt; b");
  });

  it("escapes double quotes", () => {
    expect(escapeXml('say "hello"')).toBe("say &quot;hello&quot;");
  });

  it("escapes single quotes (apostrophes)", () => {
    expect(escapeXml("it's")).toBe("it&#39;s");
  });

  it("escapes all 5 characters in one string", () => {
    expect(escapeXml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });

  it("returns empty string for empty input", () => {
    expect(escapeXml("")).toBe("");
  });

  it("returns empty string for null/undefined input", () => {
    expect(escapeXml(null)).toBe("");
    expect(escapeXml(undefined)).toBe("");
  });

  it("returns unchanged string with no special characters", () => {
    expect(escapeXml("Hello World 123")).toBe("Hello World 123");
  });

  it("handles mixed content correctly", () => {
    expect(escapeXml('<div class="test">A & B\'s</div>')).toBe(
      "&lt;div class=&quot;test&quot;&gt;A &amp; B&#39;s&lt;/div&gt;",
    );
  });

  it("converts numbers and booleans, keeping zero", () => {
    expect(escapeXml(0)).toBe("0");
    expect(escapeXml(12.5)).toBe("12.5");
    expect(escapeXml(false)).toBe("false");
  });
});

describe("escapeHtml", () => {
  it("is the same function as escapeXml", () => {
    expect(escapeHtml).toBe(escapeXml);
  });

  it("neutralises a script tag", () => {
    expect(escapeHtml("<script>alert(1)</script>")).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});
