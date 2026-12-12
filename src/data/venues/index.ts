import type { Venue } from "@/types/venue";
import catalog from "./venues.json";

export const venues: readonly Venue[] = catalog.venues.map((venue) => {
  const { odptCoverage, accessStations } = venue;
  if (odptCoverage !== "kanto" && odptCoverage !== "none") {
    throw new Error(`Invalid ODPT coverage for venue ${venue.id}`);
  }

  return {
    ...venue,
    odptCoverage,
    accessStations: accessStations.map((station) => {
      if (station.origin !== "official") {
        throw new Error(`Invalid access station origin for venue ${venue.id}`);
      }
      return { ...station, origin: station.origin };
    }),
  };
});

export function getVenue(id: string): Venue | undefined {
  return venues.find((venue) => venue.id === id);
}
