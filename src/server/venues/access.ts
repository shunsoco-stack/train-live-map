import { findRailwayCatalogLine } from "@/data/railwayCatalog";
import { mockVenueAccess } from "@/data/venues/mockAccess";
import { trainInformationRailwayIds } from "@/lib/jrEast/serviceStatus";
import {
  fetchOdptPassengerSurveys,
  fetchOdptRailways,
  fetchOdptStations,
  fetchOdptStationTimetablesForStation,
  fetchOdptTrainInformationForOperator,
  OdptApiError,
} from "@/lib/odpt/api";
import { isOdptConfigured, JR_EAST_TRAIN_INFORMATION_OPERATOR } from "@/lib/odpt/config";
import type {
  OdptPassengerSurvey,
  OdptRailway,
  OdptStation,
  OdptStationTimetable,
  OdptTrainInformation,
} from "@/lib/odpt/types";
import {
  classifyVenueServiceStatus,
  distanceMetersBetween,
  selectNearestStations,
  STATION_RADIUS_METERS,
} from "@/lib/venues/access";
import { routeTimetables, summarizeVenueTimetable } from "@/lib/venues/timetable";
import { cachedResponse } from "@/server/responseCache";
import type { Venue, VenueAccessResponse, VenueAccessRoute, VenueServiceStatus } from "@/types/venue";

const DAY_MS = 24 * 60 * 60 * 1000;
const STATUS_CACHE_MS = 60 * 1000;
const JR_EAST = "odpt.Operator:JR-East";

const OPERATORS = Object.entries({
  "JR-East": "JR東日本",
  TokyoMetro: "東京メトロ",
  Toei: "都営地下鉄",
  Tokyu: "東急電鉄",
  Keikyu: "京急電鉄",
  Keio: "京王電鉄",
  Odakyu: "小田急電鉄",
  Seibu: "西武鉄道",
  Tobu: "東武鉄道",
  Sotetsu: "相模鉄道",
  YokohamaMunicipal: "横浜市営地下鉄",
  MIR: "首都圏新都市鉄道（つくばエクスプレス）",
  TWR: "東京臨海高速鉄道（りんかい線）",
  Yurikamome: "ゆりかもめ",
  TamaMonorail: "多摩都市モノレール",
}).map(([id, name]) => ({ id: `odpt.Operator:${id}`, name }));

type Operator = (typeof OPERATORS)[number];

interface StationLocation {
  id: string;
  name: string;
  operator: Operator;
  lat: number;
  lng: number;
  stationIds: Set<string>;
  stationIdsByRailway: Map<string, Set<string>>;
}

function localizedText(value: string | { ja?: string; en?: string } | undefined): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value?.ja === "string" && value.ja.trim()) return value.ja.trim();
  if (typeof value?.en === "string") return value.en.trim() || undefined;
}

function stationLocations(venue: Venue, operator: Operator, data: OdptStation[]): StationLocation[] {
  const locations = new Map<string, StationLocation>();
  for (const station of data) {
    if (!station) continue;
    const id = station["owl:sameAs"] ?? station["@id"];
    const lat = station["geo:lat"];
    const lng = station["geo:long"];
    if (
      typeof id !== "string" || !id || typeof lat !== "number" || typeof lng !== "number" ||
      !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
    ) {
      continue;
    }
    const distance = distanceMetersBetween(venue.location, { lat, lng });
    if (distance > STATION_RADIUS_METERS) continue;

    const name = localizedText(station["odpt:stationTitle"]) ?? localizedText(station["dc:title"]) ?? id;
    const existing = locations.get(name);
    const location: StationLocation = existing ?? {
      id, name, operator, lat, lng, stationIds: new Set(), stationIdsByRailway: new Map(),
    };
    location.stationIds.add(id);
    const railwayId = station["odpt:railway"];
    if (typeof railwayId === "string" && railwayId) {
      const ids = location.stationIdsByRailway.get(railwayId) ?? new Set<string>();
      ids.add(id);
      location.stationIdsByRailway.set(railwayId, ids);
    }

    // 同じ事業者の同名駅は路線別のレコードをまとめ、会場に近い座標を採用する。
    if (existing && distance < distanceMetersBetween(venue.location, existing)) {
      location.id = id;
      location.lat = lat;
      location.lng = lng;
    }
    locations.set(name, location);
  }
  return [...locations.values()];
}

async function cachedOdptList<T>(
  resource: string,
  operatorId: string,
  ttl: number,
  loader: (operator: string) => Promise<{ data: T[] }>,
  emptyOnNotFound = false,
) {
  return cachedResponse(`venues:${resource}:${operatorId}`, ttl, async () => {
    try {
      const { data } = await loader(operatorId);
      if (!Array.isArray(data)) throw new Error("ODPTの応答が配列ではありません");
      return { data, fetchedAt: new Date().toISOString() };
    } catch (error) {
      if (emptyOnNotFound && error instanceof OdptApiError && error.status === 404) {
        return { data: [], fetchedAt: new Date().toISOString() };
      }
      throw error;
    }
  });
}

function railwayNames(railways: OdptRailway[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const railway of railways) {
    const id = railway?.["owl:sameAs"] ?? railway?.["@id"];
    const name = localizedText(railway?.["odpt:railwayTitle"]) ?? localizedText(railway?.["dc:title"]);
    if (typeof id === "string" && id && name) names.set(id, name);
  }
  return names;
}

const STATUS_PRIORITY: Record<VenueServiceStatus, number> = { unknown: 0, normal: 1, delayed: 2, suspended: 3 };

function statusesByRailway(information: OdptTrainInformation[]): Map<string, Omit<VenueAccessRoute, "id" | "name">> {
  const now = Date.now();
  const statuses = new Map<string, Omit<VenueAccessRoute, "id" | "name">>();
  for (const entry of information) {
    if (!entry || Date.parse(entry["dct:valid"] ?? "") < now) continue;
    const type = localizedText(entry["odpt:trainInformationStatus"]);
    const detail = localizedText(entry["odpt:trainInformationText"]);
    const status = classifyVenueServiceStatus([type, detail].filter(Boolean).join(" "));
    const timestamp = entry["dc:date"];
    const timestampMs = typeof timestamp === "string" ? Date.parse(timestamp) : NaN;
    const updatedAt = Number.isFinite(timestampMs) ? timestamp : undefined;
    for (const railwayId of trainInformationRailwayIds(entry)) {
      if (typeof railwayId !== "string") continue;
      const existing = statuses.get(railwayId);
      const previous = existing?.updatedAt ? Date.parse(existing.updatedAt) : -Infinity;
      const current = updatedAt ? timestampMs : -Infinity;
      if (
        !existing || current > previous ||
        (current === previous && STATUS_PRIORITY[status] > STATUS_PRIORITY[existing.status])
      ) {
        statuses.set(railwayId, { status, updatedAt });
      }
    }
  }
  return statuses;
}

interface PassengerCount {
  annualPassengers: number;
  passengerSurveyYear: number;
}

function latestPassengerCounts(surveys: OdptPassengerSurvey[]): Map<string, PassengerCount> {
  const counts = new Map<string, PassengerCount>();
  for (const survey of surveys) {
    const stationIds = survey?.["odpt:station"];
    const samples = survey?.["odpt:passengerSurveyObject"];
    if (survey?.["odpt:includeAlighting"] !== true || !Array.isArray(stationIds) || !Array.isArray(samples)) continue;
    for (const sample of samples) {
      const year = sample?.["odpt:surveyYear"];
      const dailyCount = sample?.["odpt:passengerJourneys"];
      if (
        typeof year !== "number" || !Number.isInteger(year) || typeof dailyCount !== "number" ||
        !Number.isFinite(dailyCount) || dailyCount < 0
      ) {
        continue;
      }
      for (const stationId of stationIds) {
        if (typeof stationId !== "string") continue;
        const existing = counts.get(stationId);
        if (!existing || year > existing.passengerSurveyYear) {
          counts.set(stationId, { annualPassengers: Math.round(dailyCount * 365), passengerSurveyYear: year });
        }
      }
    }
  }
  return counts;
}

async function fetchOperatorDetails(operator: Operator) {
  const trainInformationOperator = operator.id === JR_EAST ? JR_EAST_TRAIN_INFORMATION_OPERATOR : operator.id;
  const [information, railways, passengers] = await Promise.allSettled([
    cachedOdptList("status", trainInformationOperator, STATUS_CACHE_MS, fetchOdptTrainInformationForOperator, true),
    cachedOdptList("railways", operator.id, DAY_MS, fetchOdptRailways, true),
    cachedOdptList("passengers", operator.id, DAY_MS, fetchOdptPassengerSurveys, true),
  ]);

  return {
    operator,
    fetchedAt: information.status === "fulfilled" ? information.value.fetchedAt : null,
    statuses: statusesByRailway(information.status === "fulfilled" ? information.value.data : []),
    names: railwayNames(railways.status === "fulfilled" ? railways.value.data : []),
    counts: latestPassengerCounts(passengers.status === "fulfilled" ? passengers.value.data : []),
  };
}

async function fetchStationTimetables(stationIds: string[]) {
  const results = await Promise.allSettled(stationIds.map((stationId) =>
    cachedOdptList("timetables", stationId, DAY_MS, fetchOdptStationTimetablesForStation, true),
  ));
  const byStation = new Map<string, OdptStationTimetable[]>();
  results.forEach((result, index) => {
    if (result.status === "fulfilled") byStation.set(stationIds[index], result.value.data);
  });
  return byStation;
}

export async function getVenueAccess(venue: Venue): Promise<VenueAccessResponse> {
  const emptyResponse: VenueAccessResponse = { venue, source: "odpt", warnings: [], fetchedAt: null, stations: [] };
  if (venue.odptCoverage === "none") return emptyResponse;
  if (!isOdptConfigured()) return mockVenueAccess(venue);

  const stationResults = await Promise.allSettled(OPERATORS.map((operator) =>
    cachedOdptList("stations", operator.id, DAY_MS, fetchOdptStations),
  ));
  const warnings: string[] = [];
  const locations = stationResults.flatMap((result, index) => {
    const operator = OPERATORS[index];
    if (result.status === "fulfilled") return stationLocations(venue, operator, result.value.data);
    warnings.push(`${operator.name}の駅情報を取得できませんでした。`);
    return [];
  });

  const nearestStations = selectNearestStations(venue.location, locations);
  if (nearestStations.length === 0) {
    return warnings.length > 0 ? mockVenueAccess(venue, warnings) : emptyResponse;
  }

  const nearbyOperators = new Set(nearestStations.map(({ station }) => station.operator));
  const stationIds = new Set(nearestStations.flatMap(({ station }) => [...station.stationIds]));
  const [details, timetables] = await Promise.all([
    Promise.all([...nearbyOperators].map(fetchOperatorDetails)),
    fetchStationTimetables([...stationIds]),
  ]);
  const detailsByOperator = new Map(details.map((item) => [item.operator.id, item]));
  let fetchedAt: string | null = null;
  for (const item of details) {
    if (item.fetchedAt === null) {
      warnings.push(`${item.operator.name}の運行情報を取得できませんでした。`);
    } else if (fetchedAt === null || item.fetchedAt < fetchedAt) {
      fetchedAt = item.fetchedAt;
    }
  }
  if (fetchedAt === null) return mockVenueAccess(venue, warnings);

  const now = new Date();
  const stations = nearestStations.map(({ station, distanceMeters, walkingMinutes }) => {
    const operatorDetails = detailsByOperator.get(station.operator.id);
    const routes: VenueAccessRoute[] = [...station.stationIdsByRailway].map(([id, routeStationIds]) => {
      const name = operatorDetails?.names.get(id)
        ?? (station.operator.id === JR_EAST ? findRailwayCatalogLine(id, "")?.name : undefined)
        ?? id.split(".").at(-1)
        ?? id;
      const tables = routeTimetables(timetables, routeStationIds, id);
      return {
        id, name, status: "unknown", ...operatorDetails?.statuses.get(id),
        timetable: summarizeVenueTimetable(tables, now),
      };
    });
    // 路線別 ID に同じ調査値が付くため、駅ごとに最新年度の値を一度だけ表示する。
    let passengers: PassengerCount | undefined;
    for (const id of station.stationIds) {
      const count = operatorDetails?.counts.get(id);
      if (count && (!passengers || count.passengerSurveyYear > passengers.passengerSurveyYear)) {
        passengers = count;
      }
    }
    return {
      id: station.id,
      name: station.name,
      operatorId: station.operator.id,
      operatorName: station.operator.name,
      distanceMeters,
      walkingMinutes,
      routes,
      ...passengers,
    };
  });

  return { venue, source: "odpt", warnings, fetchedAt, stations };
}
