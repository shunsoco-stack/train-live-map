export interface Coordinates {
  lat: number;
  lng: number;
}

interface VenueEventSource {
  appId: string;
  tournament: string;
  tournamentYear: number;
  sourceUrl: string;
}

export interface VenueMatch extends VenueEventSource {
  matchId: string;
  matchNumber: number;
  round: string;
  kickoffAt: string;
  home: string | null;
  away: string | null;
}

interface VenueTournament extends VenueEventSource {
  startDate: string;
  note: string;
}

export type VenueEvent = VenueMatch | VenueTournament;

interface OfficialAccessStation {
  name: string;
  operator: string;
  line: string;
  walkText: string;
  origin: "official";
  sourceUrl: string;
}

export interface Venue {
  id: string;
  name: string;
  shortName: string;
  address: string;
  prefecture: string;
  location: Coordinates & { source: string; note: string };
  odptCoverage: "kanto" | "none";
  accessStations: readonly OfficialAccessStation[];
  links: { officialAccess: string; tournamentAccess?: string };
  sourceIds: Record<string, string | undefined>;
  events: readonly VenueEvent[];
  acquiredAt: string;
}

export type VenueServiceStatus = "normal" | "delayed" | "suspended" | "unknown";

export type VenueRouteTimetable =
  | { status: "unavailable"; reason: string }
  | {
      status: "available";
      asOf: string;
      calendar: string;
      calendarLabel: string;
      nextCalendarLabel?: string;
      isFallback: boolean;
      nextHourCount: number;
      directions: Array<{ id: string; label: string; nextHourCount: number; dailyCount: number }>;
      timeBands: Array<{ label: string; startHour: number; endHour: number; averagePerHour: number }>;
    };

export interface VenueAccessRoute {
  id: string;
  name: string;
  status: VenueServiceStatus;
  updatedAt?: string;
  timetable?: VenueRouteTimetable;
}

export interface VenueAccessStation {
  id: string;
  name: string;
  operatorId: string;
  operatorName: string;
  distanceMeters: number;
  walkingMinutes: number;
  routes: VenueAccessRoute[];
  annualPassengers?: number;
  passengerSurveyYear?: number;
}

export interface VenueAccessResponse {
  venue: Venue;
  source: "odpt" | "mock";
  notice?: string;
  warnings: string[];
  fetchedAt: string | null;
  stations: VenueAccessStation[];
}
