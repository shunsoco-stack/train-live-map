"use client";

import { useEffect, useReducer, useState } from "react";
import { DataSourceNotice } from "@/components/DataSourceNotice";
import { getCrowdWindows, selectDispersalStations } from "@/lib/venues/access";
import { initialVenueAccessState, reduceVenueAccessState } from "@/lib/venues/accessState";
import { venueDateTime, venueTime } from "@/lib/venues/format";
import type { VenueAccessResponse, VenueAccessStation, VenueAccessRoute, VenueRouteTimetable } from "@/types/venue";

const REFRESH_MS = 60_000;

const routeStatuses = {
  normal: { text: "平常", mark: "○", color: "text-emerald-300" },
  delayed: { text: "遅延", mark: "△", color: "text-amber-200" },
  suspended: { text: "運転見合わせ", mark: "×", color: "text-red-300" },
  unknown: { text: "情報なし", mark: "?", color: "text-rail-muted" },
} satisfies Record<VenueAccessRoute["status"], { text: string; mark: string; color: string }>;

function RouteTimetable({ timetable }: { timetable?: VenueRouteTimetable }) {
  const title = "本数目安（ODPT駅時刻表）";
  if (timetable?.status !== "available") {
    return (
      <div className="mt-1 text-xs leading-relaxed text-rail-muted">
        <p>{title} · 時刻表データ対象外／取得不可</p>
        <p>{timetable?.reason ?? "駅時刻表の情報がありません。"}</p>
      </div>
    );
  }

  const { calendarLabel, nextCalendarLabel, isFallback, nextHourCount, directions, timeBands, asOf } = timetable;
  return (
    <div className="mt-2 rounded-lg bg-rail-surface p-3 text-xs leading-relaxed">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <p className="font-semibold">{title}</p>
        <p className="text-orange-200">
          {calendarLabel}{nextCalendarLabel && ` → ${nextCalendarLabel}`}
        </p>
      </div>
      {isFallback && <p className="mt-1 text-amber-200">該当日のダイヤがないため、別のダイヤを参考表示しています。</p>}
      <p className="mt-2 text-rail-muted">
        <time dateTime={asOf}>{venueDateTime.format(new Date(asOf))}</time> JSTからの直近60分
      </p>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span>上下計 <strong className="text-xl tabular-nums text-orange-200">{nextHourCount}</strong> 本</span>
        <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 tabular-nums">
          {directions.map(({ id, label, nextHourCount: count }) => (
            <li key={id}>{label} {count}本</li>
          ))}
        </ul>
      </div>
      <p className="mt-2 border-t border-rail-border pt-2 text-rail-muted">
        時間帯別の平均（上下計・1時間あたり）{nextCalendarLabel && ` · ${calendarLabel}`}
      </p>
      <dl className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-4">
        {timeBands.map(({ label, startHour, endHour, averagePerHour }) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-1 rounded bg-rail-bg/60 px-2 py-1.5">
            <dt className="text-rail-muted">{label} {startHour}〜{endHour}時</dt>
            <dd className="font-semibold tabular-nums">{averagePerHour}本</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function StationList({ stations }: { stations: VenueAccessStation[] }) {
  return (
    <ol className="space-y-2 [overflow-wrap:anywhere]">
      {stations.map((station) => (
        <li key={`${station.operatorId}:${station.id}`} className="rounded-xl border border-rail-border bg-rail-bg/60 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <h3 className="font-bold">{station.name}</h3>
            <p className="text-sm text-orange-200">
              直線 {station.distanceMeters.toLocaleString("ja-JP", { maximumFractionDigits: 0 })}m · 徒歩約{station.walkingMinutes}分
            </p>
          </div>
          <p className="mt-1 text-xs text-rail-muted">{station.operatorName}</p>
          <ul className="mt-2 divide-y divide-rail-border/70 text-sm">
            {station.routes.map((route) => {
              const status = routeStatuses[route.status];
              return (
                <li key={route.id} className="py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span>{route.name}</span>
                    <span className={`shrink-0 text-xs font-semibold ${status.color}`}>
                      <span className="mr-1" aria-hidden>{status.mark}</span>{status.text}
                    </span>
                  </div>
                  {route.updatedAt && (
                    <p className="mt-0.5 text-xs text-rail-muted">
                      情報更新 <time dateTime={route.updatedAt}>{venueDateTime.format(new Date(route.updatedAt))} JST</time>
                    </p>
                  )}
                  <RouteTimetable timetable={route.timetable} />
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function TimeWindow({ start, end }: { start: Date; end: Date }) {
  return (
    <>
      <time dateTime={start.toISOString()}>{venueTime.format(start)}</time>
      <span aria-hidden>〜</span><span className="sr-only">から</span>
      <time dateTime={end.toISOString()}>{venueTime.format(end)}</time>
    </>
  );
}

function CrowdGuidance({
  kickoffAt,
  stations,
}: {
  kickoffAt: string | null;
  stations: VenueAccessStation[] | undefined;
}) {
  const windows = kickoffAt ? getCrowdWindows(kickoffAt) : null;
  const alternatives = stations ? selectDispersalStations(stations) : [];
  const surveyedStations = (stations ?? [])
    .flatMap((station) => {
      const { annualPassengers } = station;
      return annualPassengers === undefined ? [] : [{ station, annualPassengers }];
    })
    .sort((a, b) => b.annualPassengers - a.annualPassengers);

  return (
    <section aria-labelledby="venue-crowd" className="rounded-2xl border border-rail-border bg-rail-surface p-4 sm:p-5">
      <h2 id="venue-crowd" className="text-xl font-bold">集中を避ける目安</h2>
      <p className="mt-2 text-sm leading-relaxed text-rail-muted">
        試合時刻や運行情報、乗降者数を参考にした案内です。混雑の実測・予測ではありません。
      </p>

      {windows && kickoffAt ? (
        <>
          <p className="mt-4 text-sm text-rail-muted">
            次の試合 <time dateTime={kickoffAt}>{venueDateTime.format(new Date(kickoffAt))} JST</time>
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-rail-bg/60 p-2.5 sm:p-3">
              <dt className="font-semibold">入場の集中目安</dt>
              <dd className="mt-1 font-bold tabular-nums text-orange-200"><TimeWindow {...windows.arrival} /></dd>
            </div>
            <div className="rounded-lg bg-rail-bg/60 p-2.5 sm:p-3">
              <dt className="font-semibold">退場の集中目安</dt>
              <dd className="mt-1 font-bold tabular-nums text-orange-200"><TimeWindow {...windows.departure} /></dd>
            </div>
          </dl>
          <p className="mt-2 text-xs leading-relaxed text-rail-muted">
            入場はキックオフの90分前から30分前まで。退場は試合終了時刻が公表されないため、キックオフの約2時間後から30分間を目安にしています。
          </p>
        </>
      ) : (
        <p className="mt-4 text-sm text-rail-muted">入退場の集中目安を表示できる試合はありません。</p>
      )}

      {stations && (
        <div className="mt-4 border-t border-rail-border pt-4">
          <h3 className="text-sm font-bold">分散候補の駅</h3>
          <p className="mt-1 text-xs leading-relaxed text-rail-muted">
            会場までの徒歩概算が最寄り駅より最大15分長く、平常運行の路線がある駅です。
          </p>
          {alternatives.length > 0 ? (
            <ul className="mt-2 divide-y divide-rail-border text-sm">
              {alternatives.map((station) => {
                const runningRoutes = station.routes
                  .filter((route) => route.status === "normal")
                  .map((route) => route.name)
                  .join("・");
                return (
                  <li key={`${station.operatorId}:${station.id}`} className="py-1.5">
                    <p><strong>{station.name}</strong> · 徒歩約{station.walkingMinutes}分</p>
                    <p className="mt-0.5 text-xs text-rail-muted">{station.operatorName} · {runningRoutes}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-rail-muted">条件に合う分散候補はありません。</p>
          )}
        </div>
      )}

      {surveyedStations.length > 0 && (
        <div className="mt-4 border-t border-rail-border pt-4">
          <h3 className="text-sm font-bold">混みやすさ（年間の乗降者数）</h3>
          <p className="mt-1 text-xs leading-relaxed text-rail-muted">調査年度の1日平均の乗降者数に365を掛けた年換算の概算です。</p>
          <ul className="mt-2 divide-y divide-rail-border text-sm">
            {surveyedStations.map(({ station, annualPassengers }) => (
              <li key={`${station.operatorId}:${station.id}`} className="flex flex-wrap justify-between gap-x-2 py-1.5">
                <span>{station.name}（{station.operatorName}）</span>
                <span className="tabular-nums text-orange-200">
                  約{annualPassengers.toLocaleString("ja-JP")}人
                  {station.passengerSurveyYear && `（${station.passengerSurveyYear}年度）`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function VenueTransit({ venueId, kickoffAt }: { venueId: string; kickoffAt: string | null }) {
  const [state, dispatch] = useReducer(reduceVenueAccessState, initialVenueAccessState);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let refreshTimer: number | undefined;
    let activeRequest: AbortController | undefined;

    async function loadAccess() {
      if (document.visibilityState !== "visible" || activeRequest) return;

      const controller = new AbortController();
      activeRequest = controller;
      try {
        const response = await fetch(`/api/venues/${encodeURIComponent(venueId)}/access`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Venue access request failed");
        const access: VenueAccessResponse = await response.json();
        if (!controller.signal.aborted) dispatch({ type: "success", access });
      } catch {
        if (!controller.signal.aborted) dispatch({ type: "failure" });
      } finally {
        if (activeRequest === controller) {
          activeRequest = undefined;
          if (document.visibilityState === "visible") {
            // 運行情報のサーバーキャッシュは取得完了から60秒で失効する。
            refreshTimer = window.setTimeout(() => void loadAccess(), REFRESH_MS);
          }
        }
      }
    }

    function stopRefreshing() {
      window.clearTimeout(refreshTimer);
      const controller = activeRequest;
      activeRequest = undefined;
      controller?.abort();
    }

    function handleVisibilityChange() {
      stopRefreshing();
      void loadAccess();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    void loadAccess();
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopRefreshing();
    };
  }, [venueId, attempt]);

  const access = state.kind === "ready" ? state.access : undefined;

  return (
    <>
      <section aria-labelledby="venue-stations" className="rounded-2xl border border-rail-border bg-rail-surface p-4 sm:p-5">
        <h2 id="venue-stations" className="text-xl font-bold">最寄り駅からの基本徒歩案内</h2>
        <p className="mt-2 text-sm leading-relaxed text-rail-muted">
          {access?.source === "mock" ? "表示例です。" : "ODPT駅座標ベースの案内です。"}
          徒歩時間は直線距離×1.3÷80m/分による概算です。段差や階段は考慮していません。
        </p>

        {state.kind === "loading" && <p role="status" className="mt-3 text-sm text-rail-muted">駅と運行情報を取得中…</p>}
        {state.kind === "error" && (
          <div className="mt-3">
            <p role="alert" className="text-sm text-amber-200">駅と運行情報を取得できませんでした。</p>
            <button
              type="button"
              className="pressable mt-2 min-h-11 rounded-lg border border-rail-border px-3 text-sm font-semibold text-orange-200 hover:border-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
              onClick={() => {
                dispatch({ type: "retry" });
                setAttempt((value) => value + 1);
              }}
            >
              再試行
            </button>
          </div>
        )}
        {access && (
          <div className="mt-3 space-y-3">
            {state.kind === "ready" && state.refreshFailed && (
              <p role="status" className="text-sm text-amber-200">
                運行情報を更新できませんでした。前回取得した情報を表示しています。
              </p>
            )}
            <DataSourceNotice
              notice={access.notice ?? (access.source === "mock" ? "現在モックデータを表示しています" : null)}
              fallback={access.source === "mock"}
            />
            <p className="text-xs leading-relaxed text-rail-muted">
              {access.source === "odpt" ? "出典 公共交通オープンデータセンター（ODPT）" : "出典 モックデータ"}
              {access.fetchedAt && (
                <span className="block">
                  取得時刻 <time dateTime={access.fetchedAt}>{venueDateTime.format(new Date(access.fetchedAt))} JST</time>
                </span>
              )}
            </p>
            {access.warnings.length > 0 && (
              <details className="rounded-lg border border-rail-border px-3 text-xs text-rail-muted">
                <summary className="min-h-11 cursor-pointer rounded leading-[2.75rem] text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300">
                  取得できなかったデータ（{access.warnings.length}件）
                </summary>
                <ul className="list-disc space-y-1 pb-3 pl-4">
                  {access.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              </details>
            )}
            {access.stations.some((station) => station.routes.some((route) => route.timetable?.status === "available")) && (
              <p className="text-xs leading-relaxed text-rail-muted">
                本数は駅時刻表の発車予定です。午前4時を日付の区切りとし、2026・2027年の祝日を反映しています。
                臨時ダイヤや運休で実際の本数と異なる場合があります。
              </p>
            )}
            {access.stations.length > 0 ? (
              <StationList stations={access.stations} />
            ) : (
              <p className="text-sm text-rail-muted">半径2km以内に駅情報がありません。</p>
            )}
          </div>
        )}
      </section>

      <CrowdGuidance kickoffAt={kickoffAt} stations={access?.stations} />
    </>
  );
}
