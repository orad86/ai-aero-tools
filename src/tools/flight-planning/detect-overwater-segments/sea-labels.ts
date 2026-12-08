/**
 * Rough sea areas, used only to name a stretch that the land mask already found to be over
 * water. Smaller seas come first so they win over oceans.
 */
const SEA_LABELS: readonly {
  name: string;
  west: number;
  south: number;
  east: number;
  north: number;
}[] = [
  { name: "Persian Gulf", west: 48, south: 24, east: 56, north: 30 },
  { name: "Red Sea", west: 32, south: 12, east: 44, north: 30 },
  { name: "Black Sea", west: 27, south: 40, east: 42, north: 47 },
  { name: "Baltic Sea", west: 10, south: 53, east: 30, north: 66 },
  { name: "North Sea", west: -4, south: 51, east: 9, north: 62 },
  { name: "Caribbean Sea", west: -88, south: 9, east: -60, north: 22 },
  { name: "Gulf of Mexico", west: -98, south: 18, east: -80, north: 31 },
  { name: "Mediterranean Sea", west: -6, south: 30, east: 36, north: 46 },
  { name: "Arabian Sea", west: 45, south: 5, east: 77, north: 25 },
  { name: "Bay of Bengal", west: 77, south: 5, east: 95, north: 23 },
  { name: "South China Sea", west: 100, south: 0, east: 121, north: 25 },
  { name: "North Atlantic Ocean", west: -80, south: 0, east: -5, north: 70 },
  { name: "South Atlantic Ocean", west: -70, south: -60, east: 20, north: 0 },
  { name: "Indian Ocean", west: 20, south: -60, east: 120, north: 25 },
];

export function seaLabel(latitude: number, longitude: number): string {
  const sea = SEA_LABELS.find(
    (box) =>
      longitude >= box.west &&
      longitude <= box.east &&
      latitude >= box.south &&
      latitude <= box.north,
  );
  if (sea) return sea.name;
  return longitude > 100 || longitude < -70 ? "Pacific Ocean" : "Open water";
}
