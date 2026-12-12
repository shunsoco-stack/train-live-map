import { haversineMeters } from "../geo.ts";
import { classifyServiceStatusSeverity } from "../serviceStatus.ts";
import type {
  Coordinates,
  VenueAccessStation,
  VenueEvent,
  VenueMatch,
  VenueServiceStatus,
} from "../../types/venue.ts";

export const STATION_RADIUS_METERS = 2_000;
const STATION_LIMIT = 6;
const ADDITIONAL_WALKING_MINUTES = 15;
const MINUTE_MS = 60_000;

const tokyoDay = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function distanceMetersBetween(a: Coordinates, b: Coordinates): number {
  return haversineMeters([a.lng, a.lat], [b.lng, b.lat]);
}

export function estimateWalkingMinutes(distanceMeters: number): number {
  return Math.ceil((distanceMeters * 1.3) / 80);
}

export function selectNearestStations<T extends Coordinates>(
  venue: Coordinates,
  stations: readonly T[],
) {
  return stations
    .map((station) => ({
      station,
      distanceMeters: distanceMetersBetween(venue, station),
    }))
    .filter(({ distanceMeters }) => distanceMeters <= STATION_RADIUS_METERS)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, STATION_LIMIT)
    .map((candidate) => ({
      ...candidate,
      walkingMinutes: estimateWalkingMinutes(candidate.distanceMeters),
    }));
}

export function classifyVenueServiceStatus(
  text?: string | null,
): VenueServiceStatus {
  const message = text?.trim();
  if (!message) return "unknown";

  const severity = classifyServiceStatusSeverity(message);
  if (severity === "major" || /運休|見合わ?せ(?:中|ます|です|$)/.test(message)) {
    return "suspended";
  }
  if (severity === "minor") return "delayed";
  return /平常|通常/.test(message) ? "normal" : "unknown";
}

export function getVenueMatchSchedule(
  events: readonly VenueEvent[],
  nowMs: number,
): { nextMatch: VenueMatch | null; dayMatches: VenueMatch[] } {
  const matches = events
    .filter((event): event is VenueMatch => "kickoffAt" in event)
    .map((match) => ({ match, kickoffMs: Date.parse(match.kickoffAt) }))
    .filter(({ kickoffMs }) => Number.isFinite(kickoffMs))
    .sort((a, b) => a.kickoffMs - b.kickoffMs);

  const next = matches.find(({ kickoffMs }) => kickoffMs >= nowMs);
  if (!next) return { nextMatch: null, dayMatches: [] };

  const day = tokyoDay.format(next.kickoffMs);
  return {
    nextMatch: next.match,
    dayMatches: matches
      .filter(({ kickoffMs }) => tokyoDay.format(kickoffMs) === day)
      .map(({ match }) => match),
  };
}

export function getCrowdWindows(kickoffAt: string) {
  const kickoff = Date.parse(kickoffAt);
  return {
    arrival: {
      start: new Date(kickoff - 90 * MINUTE_MS),
      end: new Date(kickoff - 30 * MINUTE_MS),
    },
    departure: {
      start: new Date(kickoff + 120 * MINUTE_MS),
      end: new Date(kickoff + 150 * MINUTE_MS),
    },
  };
}

export function selectDispersalStations(stations: readonly VenueAccessStation[]) {
  const [nearest, ...alternatives] = [...stations].sort(
    (a, b) => a.distanceMeters - b.distanceMeters,
  );
  if (!nearest) return [];

  return alternatives.filter(
    (station) =>
      station.walkingMinutes <=
        nearest.walkingMinutes + ADDITIONAL_WALKING_MINUTES &&
      station.routes.some(({ status }) => status === "normal"),
  );
}
