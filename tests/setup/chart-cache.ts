// The chart image cache keeps charts for 10 minutes; each test starts with it empty, so a chart one
// test loaded never answers another test's (differently mocked) fetch. Imported inside the hook, after
// the test file's own vi.mock calls, so it never loads an unmocked safe-fetch first.

import { beforeEach } from "vitest";

beforeEach(async () => {
  const { clearChartImageCache } = await import("../../src/utils/weather/chart-image");
  clearChartImageCache();
});
