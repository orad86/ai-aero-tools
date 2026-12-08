// One honest User-Agent for every outbound request this package makes, so
// data providers can see who is calling and how to reach the project.

const PACKAGE_VERSION: string =
  (require("../../package.json") as { version?: string }).version ?? "0.0.0";

export const PROJECT_URL = "https://github.com/orad86/ai-aero-tools";

/** e.g. "ai-aero-tools/2.6.4 (+https://github.com/orad86/ai-aero-tools)" */
export const USER_AGENT = `ai-aero-tools/${PACKAGE_VERSION} (+${PROJECT_URL})`;
