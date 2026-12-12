import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyVenueServiceStatus,
  distanceMetersBetween,
  estimateWalkingMinutes,
  getCrowdWindows,
  getVenueMatchSchedule,
  selectDispersalStations,
  selectNearestStations,
} from "./access.ts";
import { initialVenueAccessState, reduceVenueAccessState } from "./accessState.ts";
import venueCatalog from "../../data/venues/venues.json" with { type: "json" };
import type {
  VenueAccessResponse,
  VenueAccessStation,
  VenueMatch,
  VenueServiceStatus,
} from "../../types/venue.ts";

test("直線距離をメートルで計算し、経度差に緯度を反映する", () => {
  const a = { lat: 60, lng: 0 };
  const b = { lat: 60, lng: 0.01 };

  assert.equal(distanceMetersBetween(a, a), 0);
  assert.ok(Math.abs(distanceMetersBetween(a, b) - 556) < 1);
  assert.equal(distanceMetersBetween(a, b), distanceMetersBetween(b, a));
});

test("徒歩概算は直線距離の1.3倍を分速80メートルで割り、分単位で切り上げる", () => {
  assert.equal(estimateWalkingMinutes(0), 0);
  assert.equal(estimateWalkingMinutes(800), 13);
  assert.equal(estimateWalkingMinutes(801), 14);
});

test("半径2km以内の駅だけを距離の近い順に抽出する", () => {
  const stations = [
    { id: "outside", lat: 0, lng: 0.018 },
    { id: "edge", lat: 0, lng: 0.0179 },
    { id: "near", lat: 0, lng: -0.001 },
  ];
  const candidates = selectNearestStations({ lat: 0, lng: 0 }, stations);

  assert.deepEqual(candidates.map(({ station }) => station.id), ["near", "edge"]);
  assert.equal(candidates[0].walkingMinutes, 2);
  assert.equal(candidates[1].walkingMinutes, 33);
});

test("半径内に7駅以上あっても最寄り6駅を返す", () => {
  const stations = [7, 5, 1, 6, 3, 4, 2].map((id) => ({
    id,
    lat: id / 1_000,
    lng: 0,
  }));

  assert.deepEqual(
    selectNearestStations({ lat: 0, lng: 0 }, stations).map(({ station }) => station.id),
    [1, 2, 3, 4, 5, 6],
  );
});

test("入場と退場の集中目安をキックオフ時刻から求める", () => {
  const { arrival, departure } = getCrowdWindows("2026-12-29T22:30:00+09:00");

  assert.deepEqual(arrival, {
    start: new Date("2026-12-29T21:00:00+09:00"),
    end: new Date("2026-12-29T22:00:00+09:00"),
  });
  assert.deepEqual(departure, {
    start: new Date("2026-12-30T00:30:00+09:00"),
    end: new Date("2026-12-30T01:00:00+09:00"),
  });
});

function match(matchId: string, kickoffAt: string): VenueMatch {
  return {
    matchId,
    kickoffAt,
    appId: "soccer",
    tournament: "選手権",
    tournamentYear: 2026,
    sourceUrl: "https://example.com/schedule",
    matchNumber: 1,
    round: "1回戦",
    home: null,
    away: null,
  };
}

test("次の試合を現在時刻以降から選び、日本時間の同じ日の全試合を時刻順で返す", () => {
  const earlierToday = match("earlier", "2026-12-28T15:00:00Z");
  const laterToday = match("later", "2026-12-29T14:00:00+09:00");
  const next = match("next", "2026-12-29T12:00:00+09:00");
  const events = [
    match("tomorrow", "2026-12-30T00:00:00+09:00"),
    laterToday,
    match("yesterday", "2026-12-28T14:59:00Z"),
    next,
    earlierToday,
  ];

  assert.deepEqual(getVenueMatchSchedule(events, Date.parse(next.kickoffAt)), {
    nextMatch: next,
    dayMatches: [earlierToday, next, laterToday],
  });
  assert.deepEqual(getVenueMatchSchedule(events, Date.parse("2026-12-31")), {
    nextMatch: null,
    dayMatches: [],
  });
});

function station(
  distanceMeters: number,
  walkingMinutes: number,
  statuses: VenueServiceStatus[],
): VenueAccessStation {
  const id = String(distanceMeters);
  return {
    id,
    name: id,
    operatorId: "operator",
    operatorName: "事業者",
    distanceMeters,
    walkingMinutes,
    routes: statuses.map((status, index) => ({
      id: String(index),
      name: "路線",
      status,
    })),
  };
}

test("最寄り駅を除き、徒歩が15分増までで平常の路線がある駅を選ぶ", () => {
  const mixed = station(300, 5, ["suspended", "normal"]);
  const atLimit = station(1100, 18, ["normal"]);

  assert.deepEqual(
    selectDispersalStations([
      atLimit,
      station(1130, 19, ["normal"]),
      station(600, 10, ["delayed", "suspended"]),
      station(500, 9, ["unknown"]),
      mixed,
      station(180, 3, ["suspended"]),
    ]),
    [mixed, atLimit],
  );
  assert.deepEqual(selectDispersalStations([]), []);
});

test("初回の取得失敗後は再試行できる", () => {
  const failed = reduceVenueAccessState(initialVenueAccessState, { type: "failure" });
  assert.deepEqual(failed, { kind: "error" });
  assert.equal(reduceVenueAccessState(failed, { type: "retry" }), initialVenueAccessState);
});

test("更新失敗時は取得時刻と分散候補を保持し、更新成功時に差し替える", () => {
  const access: VenueAccessResponse = {
    venue: { ...venueCatalog.venues[0], odptCoverage: "kanto", accessStations: [] },
    source: "odpt",
    warnings: [],
    fetchedAt: "2026-12-29T03:00:00Z",
    stations: [station(180, 3, ["normal"]), station(300, 5, ["normal"])],
  };
  const ready = reduceVenueAccessState(initialVenueAccessState, { type: "success", access });
  const failed = reduceVenueAccessState(ready, { type: "failure" });
  assert.deepEqual(failed, { kind: "ready", access, refreshFailed: true });

  const refreshed = reduceVenueAccessState(failed, {
    type: "success",
    access: {
      ...access,
      fetchedAt: "2026-12-29T03:01:00Z",
      stations: [access.stations[0], station(300, 5, ["delayed"])],
    },
  });
  assert.equal(refreshed.kind, "ready");
  assert.equal(refreshed.refreshFailed, false);
  assert.equal(refreshed.access.fetchedAt, "2026-12-29T03:01:00Z");
  assert.deepEqual(selectDispersalStations(refreshed.access.stations), []);
});

test("運行情報を平常・遅延・見合わせ・情報なしに分類する", () => {
  assert.equal(classifyVenueServiceStatus("平常どおり運転しています"), "normal");
  assert.equal(classifyVenueServiceStatus("遅延"), "delayed");
  assert.equal(classifyVenueServiceStatus("見合わせ"), "suspended");
  assert.equal(classifyVenueServiceStatus("見合わせ中です"), "suspended");
  assert.equal(classifyVenueServiceStatus("一部列車が運休しています"), "suspended");
  assert.equal(
    classifyVenueServiceStatus("遅れの影響で、上下線の運転を見合わせています"),
    "suspended",
  );
  assert.equal(classifyVenueServiceStatus("点検を行いました"), "unknown");
  assert.equal(classifyVenueServiceStatus("  "), "unknown");
  assert.equal(classifyVenueServiceStatus(undefined), "unknown");
});

test("見合わせ後に運転を再開して遅れている路線は遅延とする", () => {
  assert.equal(
    classifyVenueServiceStatus(
      "運転を見合わせていましたが、運転を再開し、一部列車に遅れがでています。",
    ),
    "delayed",
  );
});
