"use client";

import { useId, useState } from "react";
import { ChevronUp, Info } from "lucide-react";
import { SEVERITY_STYLE, ServiceStatusBar } from "@/features/service-status/ServiceStatusBar";
import type { ServiceStatus } from "@/types/train";

interface ServiceStatusFooterProps {
  statuses: readonly ServiceStatus[];
  ready: boolean;
  hasStatusData: boolean;
  reducedMotion: boolean;
}

function shortStatus(status: ServiceStatus) {
  if (status.severity === "normal") return "平常運転";
  if (status.severity === "major") {
    if (/運転(?:を)?見合|抑止/.test(status.message)) return "運転見合わせ";
    if (/遅れ|遅延/.test(status.message)) return "大幅な遅れ";
    return "運行に大きな影響";
  }
  if (/遅れ|遅延/.test(status.message)) return "遅延あり";
  if (/運休/.test(status.message)) return "運休あり";
  if (/直通運転(?:を)?中止/.test(status.message)) return "直通運転中止";
  return "運行に影響あり";
}

export function ServiceStatusFooter({
  statuses,
  ready,
  hasStatusData,
  reducedMotion,
}: ServiceStatusFooterProps) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const listOpen = ready && expanded;
  // 表示中の運行情報は重大な順に並び、異常がある場合はその路線だけが入る。
  const primaryStatus = statuses[0];
  const severity = primaryStatus?.severity;
  const style = severity ? SEVERITY_STYLE[severity] : null;
  const Icon = style?.icon ?? Info;
  const text = primaryStatus
    ? shortStatus(primaryStatus)
    : hasStatusData
      ? "情報なし"
      : "確認中";
  const lineName = severity !== "normal" ? primaryStatus?.lineName : undefined;
  const remaining = statuses.length > 1 ? `ほか${statuses.length - 1}件` : null;
  const announcement = ["運行情報", lineName, text, remaining].filter(Boolean).join(" ");

  return (
    <div
      className="service-status-footer pointer-events-none relative z-[25] flex min-h-0 w-full max-w-md flex-col-reverse gap-2"
      data-visible={ready}
      data-reduced-motion={reducedMotion}
    >
      <button
        type="button"
        inert={!ready}
        aria-label={announcement}
        aria-expanded={listOpen}
        aria-controls={listId}
        onClick={() => setExpanded((open) => !open)}
        className={`app-material pointer-events-auto flex min-h-11 min-w-0 max-w-full shrink-0 items-center gap-2 self-start rounded-xl border px-3 text-xs font-semibold text-rail-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 ${style?.border ?? "border-rail-border"}`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${style?.accent ?? "text-rail-muted"}`} aria-hidden />
        <span className="shrink-0">運行情報<span aria-hidden>｜</span></span>
        {lineName && <span className={`min-w-0 truncate ${style?.accent}`}>{lineName}</span>}
        <span className={`shrink-0 ${style?.accent ?? "text-rail-muted"}`}>{text}</span>
        {remaining && <span className="shrink-0 text-rail-muted">{remaining}</span>}
        <ChevronUp className={`h-4 w-4 shrink-0 text-rail-muted ${listOpen ? "rotate-180" : ""}`} aria-hidden />
      </button>

      <div
        id={listId}
        role="region"
        aria-label="運行情報の一覧"
        inert={!listOpen}
        tabIndex={listOpen ? 0 : -1}
        data-expanded={listOpen}
        className={`service-status-list min-h-0 max-h-[40dvh] overflow-y-auto overscroll-contain rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 ${listOpen ? "pointer-events-auto" : "pointer-events-none absolute inset-x-0 bottom-full mb-2"}`}
      >
        {statuses.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {statuses.map((status) => (
              <li className="flex" key={status.lineId}>
                <ServiceStatusBar serviceStatus={status} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="app-material rounded-xl border border-rail-border px-3 py-2 text-xs text-rail-muted">
            {hasStatusData ? "表示中の路線の運行情報がありません。" : "運行情報を確認しています。"}
          </p>
        )}
      </div>

      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {ready && severity === "major" ? announcement : ""}
      </span>
    </div>
  );
}
