import Image from "next/image";
import Link from "next/link";
import { CircleHelp } from "lucide-react";
import { DataSourceBadge } from "@/components/DataSourceBadge";
import { DataUsageNotice } from "@/components/DataUsageNotice";
import { UpdateStatus } from "@/components/UpdateStatus";
import type { ProviderSource } from "@/types/train";

interface AppHeaderProps {
  lastUpdatedAt: Date | null;
  dataUpdatedAt: Date | null;
  source: ProviderSource;
  compact: boolean;
  onReveal: () => void;
  onOpenLegend: () => void;
}

/** アプリ上部のヘッダー(アプリ名・サブタイトル・データ元・更新状況)。 */
export function AppHeader({
  lastUpdatedAt,
  dataUpdatedAt,
  source,
  compact,
  onReveal,
  onOpenLegend,
}: AppHeaderProps) {
  return (
    <header
      className="relative z-20 shrink-0"
      onClick={onReveal}
      onFocusCapture={onReveal}
    >
      <div className="app-material safe-top relative z-10 flex items-center justify-between gap-2 border-b border-rail-border/70 px-3 py-1.5">
        <div className="flex items-center gap-2">
          <Image
            src="/icons/train-live-map-jr-east-kanto-192.png"
            alt=""
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 rounded-[0.65rem] shadow-md"
            aria-hidden
          />
          <div className="leading-tight">
            <h1 className="text-[0.95rem] font-bold tracking-[-0.015em] text-rail-text">
              Train Live Map
            </h1>
            <p className="text-[0.6875rem] font-medium tracking-[0.015em] text-rail-muted">
              JR東日本・関東版（非公式）
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <DataSourceBadge source={source} />
          <button type="button" onClick={onOpenLegend} className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rail-border text-rail-text hover:border-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300" aria-label="地図の凡例を開く">
            <CircleHelp className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-full h-[var(--app-header-status-height)] overflow-hidden">
        <div
          className="app-header-status flex h-full items-center justify-between gap-2 border-b border-rail-border/70 bg-[#24170d]/95 px-3"
          data-compact={compact}
          inert={compact}
        >
          <UpdateStatus
            lastUpdatedAt={lastUpdatedAt}
            dataUpdatedAt={dataUpdatedAt}
          />
          <div className={`flex shrink-0 items-center gap-2 ${compact ? "" : "pointer-events-auto"}`}>
            <Link
              href="/venues"
              prefetch={false}
              className="pressable inline-flex min-h-11 min-w-10 items-center justify-center whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-orange-200 hover:bg-rail-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-300"
            >
              会場ナビ
            </Link>
            <DataUsageNotice source={source} />
          </div>
        </div>
      </div>
    </header>
  );
}
