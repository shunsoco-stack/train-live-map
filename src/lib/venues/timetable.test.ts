import assert from "node:assert/strict";
import test from "node:test";
import type { OdptStationTimetable } from "../odpt/types.ts";
import { routeTimetables, summarizeVenueTimetable } from "./timetable.ts";

// 日付境界・時刻境界のテスト専用。実在の駅や路線には紐づけない。
function table(calendar: string, times: string[], direction = "Inbound"): OdptStationTimetable {
  return {
    "odpt:calendar": `odpt.Calendar:${calendar}`,
    "odpt:railDirection": `odpt.RailDirection:Test.${direction}`,
    "odpt:stationTimetableObject": times.map((time) => ({ "odpt:departureTime": time })),
  };
}

function summary(tables: OdptStationTimetable[], instant: string) {
  const result = summarizeVenueTimetable(tables, new Date(instant));
  assert.equal(result.status, "available");
  return result;
}

test("路線と駅IDが一致する応答だけを採用し、取得失敗や空配列のある路線は部分集計しない", () => {
  const one = { "odpt:railway": "A", "odpt:station": "one" };
  const two = { "odpt:railway": "A", "odpt:station": "two" };
  const other = { "odpt:railway": "B", "odpt:station": "one" };
  const responses = new Map([["one", [one, two, other]]]);
  const ids = new Set(["one", "two"]);
  assert.deepEqual(routeTimetables(responses, new Set(["one"]), "B"), [other]);
  assert.equal(routeTimetables(responses, ids, "A"), null);
  responses.set("two", []);
  assert.deepEqual(routeTimetables(responses, ids, "A"), []);
  responses.set("two", [two]);
  assert.deepEqual(routeTimetables(responses, ids, "A"), [one, two]);
});

test("JSTの曜日と祝日・振替休日に応じてダイヤを選び、別ダイヤを合算しない", () => {
  const tables = ["Weekday", "Saturday", "Holiday", "SaturdayHoliday"].map((calendar) =>
    table(calendar, ["07:00"]),
  );
  for (const [instant, expected] of [
    ["2026-12-17T22:00:00Z", "平日ダイヤ"],
    ["2026-12-18T22:00:00Z", "土曜ダイヤ"],
    ["2026-12-19T22:00:00Z", "休日ダイヤ"],
    ["2026-09-22T07:00:00+09:00", "休日ダイヤ"],
    ["2027-03-22T07:00:00+09:00", "休日ダイヤ"],
  ]) {
    const result = summary(tables, instant);
    assert.equal(result.calendarLabel, expected);
    assert.equal(result.isFallback, false);
    assert.equal(result.nextHourCount, 1);
  }
});

test("土休日共通のダイヤを両日で利用し、対象外の曜日は採用したダイヤを明示する", () => {
  const tables = [table("SaturdayHoliday", ["12:00"]), table("Weekday", ["不明"])];
  for (const day of [19, 20]) {
    const result = summary(tables, `2026-12-${day}T12:00:00+09:00`);
    assert.equal(result.calendarLabel, "土休日ダイヤ");
    assert.equal(result.isFallback, false);
  }
  const fallback = summary(tables, "2026-12-21T12:00:00+09:00");
  assert.equal(fallback.calendar, "SaturdayHoliday");
  assert.equal(fallback.isFallback, true);
  const other = summary([table("Special", ["12:00"])], "2026-12-21T12:00:00+09:00");
  assert.equal(other.calendarLabel, "Specialダイヤ");
  assert.equal(other.isFallback, true);
});

test("現在時刻を含み60分後を除く発車本数を同一方面で集約し、時間帯別は上下計を時間数で割る", () => {
  const result = summary([
    table("Weekday", ["06:59", "07:00", "07:59", "08:00", "09:00", "11:00", "14:00"]),
    table("Weekday", ["16:00", "18:59", "19:00"]),
    table("Weekday", ["07:59", "08:30", "20:00", "21:59", "22:00"], "Outbound"),
  ], "2026-12-18T07:00:00+09:00");
  assert.equal(result.nextHourCount, 3);
  assert.deepEqual(result.directions.map(({ label, dailyCount, nextHourCount }) => [label, dailyCount, nextHourCount]), [
    ["上り", 10, 2], ["下り", 5, 1],
  ]);
  assert.deepEqual(result.timeBands.map(({ label, averagePerHour }) => [label, averagePerHour]), [
    ["朝", 2.5], ["昼", 0.3], ["夕", 0.7], ["夜", 1],
  ]);
});

test("方向ID末尾を日本語化し、変換対象外の方面名は残す", () => {
  const directions = ["InnerLoop", "OuterLoop", "Northbound", "Southbound", "Eastbound", "Westbound", "Shinjuku"];
  const result = summary(directions.map((id) => table("Weekday", ["12:00"], id)), "2026-12-18T12:00:01+09:00");
  assert.equal(result.nextHourCount, 0);
  assert.deepEqual(result.directions.map(({ label }) => label), [
    "内回り", "外回り", "北行", "南行", "東行", "西行", "Shinjuku",
  ]);
});

test("日付が変わっても4時までは前日ダイヤの0〜3時台・24〜27時台を扱う", () => {
  const tables = [
    table("Weekday", ["23:50", "00:05", "24:20", "00:30", "25:00", "27:55", "04:10"]),
    table("Saturday", ["00:00", "04:05", "04:20"]),
  ];
  assert.equal(summary(tables, "2026-12-18T23:30:00+09:00").nextHourCount, 3);
  const afterMidnight = summary(tables, "2026-12-19T00:05:00+09:00");
  assert.equal(afterMidnight.calendar, "Weekday");
  assert.equal(afterMidnight.nextHourCount, 4);
  const beforeRollover = summary(tables, "2026-12-19T03:20:00+09:00");
  assert.equal(beforeRollover.calendar, "Weekday");
  assert.equal(beforeRollover.nextCalendarLabel, "土曜ダイヤ");
  assert.equal(beforeRollover.nextHourCount, 2);
  assert.equal(beforeRollover.directions[0].dailyCount, 7);
  const afterRollover = summary(tables, "2026-12-19T04:00:00+09:00");
  assert.equal(afterRollover.calendar, "Saturday");
  assert.equal(afterRollover.nextHourCount, 2);
});

test("空・取得失敗・時刻不正・ダイヤ不明は本数を持たず、理由だけを返す", () => {
  const at = new Date("2026-12-18T12:00:00+09:00");
  for (const unavailable of [
    [], undefined, null, [{}], [table("Weekday", [])],
    [table("Weekday", ["28:00", "12:60", "-1:23", "12:00:00"])],
    [{ "odpt:stationTimetableObject": [{ "odpt:departureTime": "12:00" }] }],
  ]) {
    const result = summarizeVenueTimetable(unavailable, at);
    assert.equal(result.status, "unavailable");
    assert.ok(result.reason);
    assert.deepEqual(Object.keys(result).sort(), ["reason", "status"]);
  }
});
