// generate_general_declaration: an ICAO Annex 9 General Declaration for a flight.

import { defineTool } from "../../define-tool";
import { generalDeclarationHtml } from "./html";
import { buildGeneralDeclaration } from "./logic";
import { GENERATE_GENERAL_DECLARATION_EXAMPLE, generateGeneralDeclarationInput } from "./schema";

export const generateGeneralDeclarationTool = defineTool({
  name: "generate_general_declaration",
  description:
    "Generate an ICAO Annex 9 General Declaration (Gen Dec) for a flight given inline, with the " +
    "direction (outward or inward), operator name and address, crew (exactly one PIC), passenger counts " +
    "(checked against the direction), optional manifest, cargo and health declaration. Returns the " +
    "content as structured data, notes to check before signing (e.g. an estimated arrival time) and " +
    "formattedHtml (the printable form). Pairs well with: generate_flight_plan.",
  input: generateGeneralDeclarationInput,
  example: GENERATE_GENERAL_DECLARATION_EXAMPLE,
  run: (input) => {
    const result = buildGeneralDeclaration(input);
    return { ...result, formattedHtml: generalDeclarationHtml(result) };
  },
});

export { generateGeneralDeclarationInput, type GenerateGeneralDeclarationInput } from "./schema";
export type { GeneralDeclarationResult } from "./logic";
