import type { OdptStationTimetable } from "../odpt/types.ts";
import type { VenueRouteTimetable } from "../../types/venue.ts";

const calendarLabels = new Map([
  ["Weekday", "平日ダイヤ"],
  ["SaturdayHoliday", "土休日ダイヤ"],
  ["Saturday", "土曜ダイヤ"],
  ["Holiday", "休日ダイヤ"],
]);
const directionLabels = new Map([
  ["Inbound", "上り"], ["Outbound", "下り"],
  ["InnerLoop", "内回り"], ["OuterLoop", "外回り"],
  ["Northbound", "北行"], ["Southbound", "南行"],
  ["Eastbound", "東行"], ["Westbound", "西行"],
]);
const bands = [
  { label: "朝", startHour: 7, endHour: 9 },
  { label: "昼", startHour: 11, endHour: 14 },
  { label: "夕", startHour: 16, endHour: 19 },
  { label: "夜", startHour: 20, endHour: 22 },
];

// 内閣府「国民の祝日について」の祝日・休日（振替休日等を含む）。掲載年外は曜日で判定。
// https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
const holidays = new Set([
  "2026-01-01", "2026-01-12", "2026-02-11", "2026-02-23", "2026-03-20", "2026-04-29",
  "2026-05-03", "2026-05-04", "2026-05-05", "2026-05-06", "2026-07-20", "2026-08-11",
  "2026-09-21", "2026-09-22", "2026-09-23", "2026-10-12", "2026-11-03", "2026-11-23",
  "2027-01-01", "2027-01-11", "2027-02-11", "2027-02-23", "2027-03-21", "2027-03-22",
  "2027-04-29", "2027-05-03", "2027-05-04", "2027-05-05", "2027-07-19", "2027-08-11",
  "2027-09-20", "2027-09-23", "2027-10-11", "2027-11-03", "2027-11-23",
]);

const tokyoClock = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo", hourCycle: "h23",
  year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
});
const dayMinutes = 24 * 60;
const firstHour = 4;

// 午前4時始まりの営業日。0〜3時台は同じ営業日の24〜27時台と同じ扱い。
function serviceMinute(hour: number, minute: number) {
  return (hour < firstHour ? hour + 24 : hour) * 60 + minute;
}

function serviceTime(at: Date) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    tokyoClock.formatToParts(at).map(({ type, value }) => [type, Number(value)]),
  );
  return {
    date: new Date(Date.UTC(year, month - 1, day - (hour < firstHour ? 1 : 0))),
    minute: serviceMinute(hour, minute) + (at.getUTCSeconds() * 1000 + at.getUTCMilliseconds()) / 60_000,
  };
}

interface Departure {
  minute: number;
  direction: string;
}

function groupDepartures(timetables: readonly OdptStationTimetable[]) {
  const groups = new Map<string, Departure[]>();
  for (const table of timetables) {
    const calendarId = table?.["odpt:calendar"];
    const entries = table?.["odpt:stationTimetableObject"];
    if (typeof calendarId !== "string" || !Array.isArray(entries)) continue;
    const calendar = calendarId.trim().replace(/^odpt\.Calendar:/, "");
    if (!calendar) continue;
    const direction = table["odpt:railDirection"];
    const departures = groups.get(calendar) ?? [];
    for (const entry of entries) {
      const time = entry?.["odpt:departureTime"];
      if (typeof time !== "string" || !/^([01]\d|2[0-7]):[0-5]\d$/.test(time)) continue;
      const [hour, minute] = time.split(":").map(Number);
      departures.push({
        minute: serviceMinute(hour, minute),
        direction: typeof direction === "string" ? direction.trim() : "",
      });
    }
    if (departures.length) groups.set(calendar, departures);
  }
  return groups;
}

function selectCalendar(groups: Map<string, Departure[]>, date: Date) {
  const day = date.getUTCDay();
  const holiday = day === 0 || holidays.has(date.toISOString().slice(0, 10));
  const matching = holiday ? ["Holiday", "SaturdayHoliday"]
    : day === 6 ? ["Saturday", "SaturdayHoliday"] : ["Weekday"];
  const order = [...matching, "SaturdayHoliday", "Holiday", "Saturday", "Weekday", ...groups.keys()];
  const calendar = order.find((key) => groups.has(key))!;
  return {
    calendar,
    calendarLabel: calendarLabels.get(calendar) ?? `${calendar}ダイヤ`,
    isFallback: !matching.includes(calendar),
    departures: groups.get(calendar)!,
  };
}

// 同名駅の別路線の失敗は切り離し、当該路線の一部しか取得できなければ合計を出さない。
export function routeTimetables(
  byStation: ReadonlyMap<string, OdptStationTimetable[]>,
  stationIds: ReadonlySet<string>,
  railwayId: string,
): OdptStationTimetable[] | null {
  const tables: OdptStationTimetable[] = [];
  for (const id of stationIds) {
    const stationTables = byStation.get(id);
    if (!stationTables) return null;
    const matching = stationTables.filter((table) =>
      table?.["odpt:railway"] === railwayId && (!table["odpt:station"] || table["odpt:station"] === id),
    );
    if (!matching.length) return [];
    tables.push(...matching);
  }
  return tables;
}

/** 同じ駅・路線の発車時刻を集計。時刻表が無い状態と、対象時間内に発車がない状態を区別する。 */
export function summarizeVenueTimetable(
  timetables: readonly OdptStationTimetable[] | null | undefined,
  at: Date,
): VenueRouteTimetable {
  if (!timetables) return { status: "unavailable", reason: "駅時刻表を取得できませんでした。" };
  const groups = groupDepartures(timetables);
  if (!groups.size) return { status: "unavailable", reason: "この路線の有効な駅時刻表が提供されていません。" };
  const { date, minute } = serviceTime(at);
  const current = selectCalendar(groups, date);
  const until = minute + 60;
  const next = until > dayMinutes + firstHour * 60
    ? selectCalendar(groups, new Date(date.getTime() + 86_400_000))
    : undefined;

  const directions = new Map<string, { id: string; label: string; nextHourCount: number; dailyCount: number }>();
  function count(departure: Departure, followingDay: boolean) {
    const time = departure.minute + (followingDay ? dayMinutes : 0);
    const inWindow = time >= minute && time < until;
    if (followingDay && !inWindow) return;
    const id = departure.direction;
    const suffix = id.split(/[.:]/).at(-1) || "方面不明";
    const direction = directions.get(id) ?? {
      id, label: directionLabels.get(suffix) ?? suffix, nextHourCount: 0, dailyCount: 0,
    };
    if (!followingDay) direction.dailyCount++;
    if (inWindow) direction.nextHourCount++;
    directions.set(id, direction);
  }
  for (const departure of current.departures) count(departure, false);
  for (const departure of next?.departures ?? []) count(departure, true);
  const breakdown = [...directions.values()];
  return {
    status: "available",
    asOf: at.toISOString(),
    calendar: current.calendar,
    calendarLabel: current.calendarLabel,
    nextCalendarLabel: next && next.calendar !== current.calendar ? next.calendarLabel : undefined,
    isFallback: current.isFallback || Boolean(next?.isFallback),
    nextHourCount: breakdown.reduce((count, direction) => count + direction.nextHourCount, 0),
    directions: breakdown,
    timeBands: bands.map(({ label, startHour, endHour }) => {
      const count = current.departures.filter(({ minute }) => minute >= startHour * 60 && minute < endHour * 60).length;
      return { label, startHour, endHour, averagePerHour: Math.round(10 * count / (endHour - startHour)) / 10 };
    }),
  };
}
