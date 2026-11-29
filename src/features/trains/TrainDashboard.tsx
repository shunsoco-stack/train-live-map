"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import { NinjaAdMaxSlot } from "@/components/ninja-admax-slot";
import { AppHeader } from "@/components/AppHeader";
import { BrowserGuidance } from "@/components/BrowserGuidance";
import { DataSourceNotice } from "@/components/DataSourceNotice";
import { ErrorNotice } from "@/components/ErrorNotice";
import { defaultVisibleRailwayIds } from "@/data/railwayCatalog";
import { CommunityReportSheet } from "@/features/community/CommunityReportSheet";
import { MapPanel } from "@/features/map/MapPanel";
import { RailwayFilterSheet } from "@/features/railways/RailwayFilterSheet";
import { useRailwayNetwork } from "@/features/railways/useRailwayNetwork";
import { ServiceStatusFooter } from "@/features/service-status/ServiceStatusFooter";
import { TrainDetailPanel } from "@/features/trains/TrainDetailPanel";
import { TrainFilterBar } from "@/features/trains/TrainFilterBar";
import { LegendSheet } from "@/features/trains/LegendSheet";
import { TrainSearch } from "@/features/trains/TrainSearch";
import { EstimatedMotionHint } from "@/features/trains/EstimatedMotionHint";
import { MapEmptyState } from "@/features/trains/MapEmptyState";
import { useTrainData } from "@/features/trains/useTrainData";
import { isFlipRectVisible, type FlipRect } from "@/lib/flip";
import { useNow } from "@/lib/useNow";
import { serviceStatusesForVisibleLines } from "@/lib/serviceStatus";
import {
  countTrainsByFilter,
  matchesFilter,
  type TrainFilterKey,
} from "@/lib/trainStatus";

const VISIBLE_LINES_STORAGE_KEY = "train-live-map:visible-lines";
const SELECTION_DEFAULT_VERSION_KEY =
  "train-live-map:visible-lines-default-version";
const SELECTION_DEFAULT_VERSION = "2";
const HEADER_REVEAL_DELAY_MS = 3000;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const preference = window.matchMedia(REDUCED_MOTION_QUERY);
  preference.addEventListener("change", onChange);
  return () => preference.removeEventListener("change", onChange);
}

function prefersReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function serverPrefersReducedMotion() {
  return false;
}

interface TrainSelection {
  id: string;
  firstRect: FlipRect | null;
}

/**
 * アプリ全体を束ねるクライアントコンポーネント。
 * データ取得・状態管理・レイアウトを担う。
 */
export function TrainDashboard() {
  const [visibleLineIds, setVisibleLineIds] = useState<Set<string>>(
    () => new Set(["tokaido"]),
  );
  const railwaySelectionReady = useRef(false);
  const {
    trains,
    serviceStatuses,
    source,
    fallback,
    notice,
    loading,
    error,
    lastUpdatedAt,
    dataUpdatedAt,
    serviceStatusFailureCount,
    serviceStatusReady,
    refresh,
  } = useTrainData(visibleLineIds);
  const {
    lines: railwayLines,
    options: railwayOptions,
    loading: railwayLoading,
    failureCount: railwayFailureCount,
  } = useRailwayNetwork();
  const now = useNow(10_000);

  const [filter, setFilter] = useState<TrainFilterKey>("all");
  const [selection, setSelection] = useState<TrainSelection | null>(null);
  const selectedId = selection?.id ?? null;
  const [legendOpen, setLegendOpen] = useState(false);
  const [railwayFilterOpenRequest, setRailwayFilterOpenRequest] = useState(0);
  const [headerCompact, setHeaderCompact] = useState(false);
  const headerRevealTimer = useRef<number | null>(null);
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    prefersReducedMotion,
    serverPrefersReducedMotion,
  );
  const compact = headerCompact && !reducedMotion;

  const clearHeaderRevealTimer = useCallback(() => {
    if (headerRevealTimer.current === null) return;
    window.clearTimeout(headerRevealTimer.current);
    headerRevealTimer.current = null;
  }, []);

  const revealHeader = useCallback(() => {
    clearHeaderRevealTimer();
    setHeaderCompact(false);
  }, [clearHeaderRevealTimer]);

  const handleMapInteraction = useCallback((interacting: boolean) => {
    clearHeaderRevealTimer();
    if (!interacting) {
      headerRevealTimer.current = window.setTimeout(revealHeader, HEADER_REVEAL_DELAY_MS);
      return;
    }
    if (prefersReducedMotion() || document.activeElement?.closest(".app-header-status")) {
      revealHeader();
      return;
    }
    setHeaderCompact(true);
  }, [clearHeaderRevealTimer, revealHeader]);

  useEffect(() => {
    return clearHeaderRevealTimer;
  }, [clearHeaderRevealTimer]);

  useEffect(() => subscribeToReducedMotion(() => {
    if (prefersReducedMotion()) revealHeader();
  }), [revealHeader]);

  const selectTrain = useCallback((id: string, source?: HTMLElement) => {
    if (id === selectedId) return;
    const rect = source?.isConnected && !prefersReducedMotion()
      ? source.getBoundingClientRect()
      : null;
    setSelection({
      id,
      firstRect: rect && isFlipRectVisible(rect, window.innerWidth, window.innerHeight)
        ? rect
        : null,
    });
  }, [selectedId]);

  useEffect(() => {
    if (railwayLoading || railwaySelectionReady.current) return;
    const availableIds = new Set(
      railwayOptions
        .filter((option) => option.available)
        .map((option) => option.id),
    );
    const defaultIds = defaultVisibleRailwayIds(railwayOptions);

    // 500本以上を一度に描画するとスマホでは重いため、初回は各方面の先頭だけ。
    // 「すべて表示」から全路線へ即座に切り替えられる。
    let next = defaultIds;
    try {
      const stored = window.localStorage.getItem(VISIBLE_LINES_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as unknown;
        if (Array.isArray(parsed)) {
          const restored = new Set(
            parsed.filter(
              (id): id is string =>
              typeof id === "string" && availableIds.has(id),
            ),
          );
          const savedDefaultVersion = window.localStorage.getItem(
            SELECTION_DEFAULT_VERSION_KEY,
          );
          const isLegacyAllSelection =
            savedDefaultVersion !== SELECTION_DEFAULT_VERSION &&
            availableIds.size > defaultIds.size &&
            restored.size === availableIds.size;

          // 旧版の初期値「全路線」だけを軽量な新初期値へ移行する。
          // 空選択や個別に選んだ組み合わせはそのまま尊重する。
          next = isLegacyAllSelection ? defaultIds : restored;
        }
      }
      window.localStorage.setItem(
        SELECTION_DEFAULT_VERSION_KEY,
        SELECTION_DEFAULT_VERSION,
      );
    } catch {
      // 保存値が壊れている場合は、各方面の先頭路線で開始する。
    }

    setVisibleLineIds(next);
    railwaySelectionReady.current = true;
  }, [railwayLoading, railwayOptions]);

  useEffect(() => {
    if (!railwaySelectionReady.current) return;
    try {
      window.localStorage.setItem(
        VISIBLE_LINES_STORAGE_KEY,
        JSON.stringify([...visibleLineIds]),
      );
    } catch {
      // Storage拒否時も現在のタブでは選択状態を維持する。
    }
  }, [visibleLineIds]);

  const trainsOnVisibleLines = useMemo(
    () => trains.filter((train) => visibleLineIds.has(train.lineId)),
    [trains, visibleLineIds],
  );

  const counts = useMemo(() => {
    return countTrainsByFilter(trainsOnVisibleLines, now);
  }, [trainsOnVisibleLines, now]);

  const filteredTrains = useMemo(
    () => trainsOnVisibleLines.filter((t) => matchesFilter(t, filter, now)),
    [trainsOnVisibleLines, filter, now],
  );

  const visibleServiceStatuses = useMemo(
    () =>
      serviceStatusesForVisibleLines(
        serviceStatuses,
        visibleLineIds,
      ),
    [serviceStatuses, visibleLineIds],
  );

  const selectedTrain = useMemo(
    () => trains.find((t) => t.id === selectedId) ?? null,
    [trains, selectedId],
  );

  const emptyState = !loading
    ? visibleLineIds.size === 0
      ? "no-lines"
      : trainsOnVisibleLines.length === 0
        ? "no-trains"
        : filteredTrains.length === 0
          ? "no-filter-results"
          : null
    : null;

  return (
    <div
      className="train-dashboard flex h-[100dvh] flex-col overflow-hidden bg-rail-bg"
      data-header-compact={compact}
    >
      <AppHeader
        lastUpdatedAt={lastUpdatedAt}
        dataUpdatedAt={dataUpdatedAt}
        source={source}
        onOpenLegend={() => setLegendOpen(true)}
        compact={compact}
        onReveal={revealHeader}
      />

      <main className="relative min-h-0 flex-1">
        {/* 地図(画面の中心) */}
        <MapPanel
          trains={filteredTrains}
          railwayLines={railwayLines}
          visibleLineIds={visibleLineIds}
          selectedId={selectedId}
          onSelect={selectTrain}
          onInteractionChange={handleMapInteraction}
          now={now}
        />

        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between pt-[var(--app-header-status-height)]">
          <div className="app-map-top-overlay relative z-10 flex shrink-0 flex-col gap-2 p-3 pr-12 sm:pr-3">
            {(serviceStatusFailureCount >= 2 || railwayFailureCount >= 2) && (
              <p className="app-material rounded-xl border border-amber-400/40 px-3 py-2 text-xs text-amber-100" role="status">
                運行情報を更新できていません（前回の情報を表示中）
              </p>
            )}
            <DataSourceNotice notice={notice} fallback={fallback} />
            {!emptyState && error && <ErrorNotice message={error} onRetry={refresh} />}
            <TrainSearch trains={trainsOnVisibleLines} onSelect={selectTrain} />
          </div>

          <div className="flex min-h-0 flex-col gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
            {!loading && <EstimatedMotionHint />}
            <BrowserGuidance
              hideSafariInstallGuidance={loading || selectedTrain !== null}
            />
            <ServiceStatusFooter
              statuses={visibleServiceStatuses}
              ready={!loading && (lastUpdatedAt !== null || serviceStatusReady)}
              hasStatusData={serviceStatusReady}
              reducedMotion={reducedMotion}
            />
            <div className="flex shrink-0 items-center justify-between gap-2">
              <CommunityReportSheet
                options={railwayOptions}
                visibleLineIds={visibleLineIds}
              />
              <RailwayFilterSheet
                options={railwayOptions}
                visibleIds={visibleLineIds}
                onChange={setVisibleLineIds}
                loading={railwayLoading}
                openRequest={railwayFilterOpenRequest}
              />
            </div>
            <div className="relative z-10 shrink-0">
              <TrainFilterBar value={filter} onChange={setFilter} counts={counts} />
            </div>
          </div>
        </div>

        {emptyState && (
          <MapEmptyState
            kind={emptyState}
            onChooseLines={() => setRailwayFilterOpenRequest((value) => value + 1)}
            onResetFilter={() => setFilter("all")}
            onRetry={refresh}
          />
        )}
        {/* 初回ロード表示 */}
        {loading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-rail-bg/80">
            <div className="flex items-center gap-2 text-rail-muted">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              <span className="text-sm">列車情報を読み込み中…</span>
            </div>
          </div>
        )}
      </main>

      <NinjaAdMaxSlot />

      {/* 詳細ボトムシート */}
      <TrainDetailPanel
        train={selectedTrain}
        firstRect={selection?.firstRect}
        onClose={() => setSelection(null)}
      />
      <LegendSheet open={legendOpen} onClose={() => setLegendOpen(false)} />
    </div>
  );
}
