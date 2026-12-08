// ═══════════════════════════════════════════════════════════════
// Aircraft category derivation
// ═══════════════════════════════════════════════════════════════

/**
 * Derive aircraft category from a `get_aircraft_performance` result's
 * `engine_type` and (as fallback) `fuel_flow.fuel_type` fields.
 *
 * Returns one of `"piston"`, `"turboprop"`, `"turbojet"`. Defaults to
 * `"piston"` for unknown / missing inputs (most conservative for fuel
 * burn assumptions).
 */
export function deriveAircraftCategory(perfData: any): "piston" | "turboprop" | "turbojet" {
  const engineType = (perfData?.engine_type || "").toLowerCase();
  if (engineType.includes("piston")) return "piston";
  if (engineType.includes("turboprop")) return "turboprop";
  if (
    engineType.includes("turbojet") ||
    engineType.includes("turbofan") ||
    engineType.includes("jet")
  ) {
    return "turbojet";
  }
  // Fallback: check fuel type
  const fuelType = (perfData?.fuel_flow?.fuel_type || "").toLowerCase();
  if (fuelType.includes("100ll")) return "piston";
  if (fuelType.includes("jet")) return "turbojet";
  return "piston";
}
