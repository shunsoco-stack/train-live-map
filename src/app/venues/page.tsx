import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { getVenue, venues } from "@/data/venues";
import { VenueHokonavi } from "@/features/venues/VenueHokonavi";
import { VenuePicker } from "@/features/venues/VenuePicker";
import { VenueTransit } from "@/features/venues/VenueTransit";
import { getVenueMatchSchedule } from "@/lib/venues/access";
import { venueDateTime, venueDay, venueTime } from "@/lib/venues/format";
import type { VenueMatch } from "@/types/venue";

export const metadata: Metadata = {
  title: "会場ナビ | Train Live Map",
};

function matchName({ home, away }: VenueMatch): string {
  return home || away ? `${home ?? "未定"} vs ${away ?? "未定"}` : "対戦カード未定";
}

function VenueSchedule({
  nextMatch,
  dayMatches,
}: ReturnType<typeof getVenueMatchSchedule>) {
  return (
    <div className="mt-5 border-t border-rail-border pt-4">
      <h3 className="text-sm font-bold">次の試合</h3>
      {nextMatch ? (
        <>
          <p className="mt-2 text-sm text-orange-200">
            <time dateTime={nextMatch.kickoffAt}>
              {venueDateTime.format(new Date(nextMatch.kickoffAt))} JST
            </time>
            <span className="ml-2">{nextMatch.round}</span>
          </p>
          <p className="mt-1 text-lg font-bold">{matchName(nextMatch)}</p>
          <p className="mt-1 text-xs text-rail-muted">{nextMatch.tournament}</p>

          <h3 className="mt-5 text-sm font-bold">
            {venueDay.format(new Date(nextMatch.kickoffAt))}の試合一覧（JST）
          </h3>
          <ul className="mt-1 divide-y divide-rail-border text-sm">
            {dayMatches.map((match) => (
              <li key={`${match.appId}:${match.matchId}`} className="flex gap-3 py-2">
                <time dateTime={match.kickoffAt} className="shrink-0 tabular-nums text-rail-muted">
                  {venueTime.format(new Date(match.kickoffAt))}
                </time>
                <span>{matchName(match)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-sm text-rail-muted">予定された試合はありません</p>
      )}
    </div>
  );
}

export default async function VenuesPage({
  searchParams,
}: {
  searchParams: Promise<{ venue?: string | string[] }>;
}) {
  const { venue: venueId } = await searchParams;
  const venue = (typeof venueId === "string" ? getVenue(venueId) : undefined) ?? venues[0];
  const schedule = venue.odptCoverage === "kanto"
    ? getVenueMatchSchedule(venue.events, new Date().getTime())
    : null;

  return (
    <div className="min-h-[100dvh] bg-rail-bg text-rail-text">
      <header className="app-material safe-top border-b border-rail-border/70">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-1 sm:px-6">
          <Link
            href="/"
            aria-label="地図へ戻る（Train Live Map のトップ）"
            className="pressable inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-orange-200 hover:text-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            地図へ戻る
          </Link>
          <span className="text-sm font-bold">Train Live Map</span>
        </div>
      </header>

      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pb-[max(2rem,env(safe-area-inset-bottom,0px))] pt-5 sm:px-6 sm:pt-8">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">会場ナビ</h1>
        <VenuePicker venues={venues.map(({ id, name }) => ({ id, name }))} selectedId={venue.id} />

        <section aria-labelledby="venue-name" className="rounded-2xl border border-rail-border bg-rail-surface p-4 sm:p-5">
          <h2 id="venue-name" className="text-xl font-bold">{venue.name}</h2>
          {schedule ? (
            <>
              <p className="mt-1 text-sm text-rail-muted">{venue.address}</p>
              <VenueSchedule {...schedule} />
            </>
          ) : (
            <p className="mt-2 text-sm leading-relaxed text-rail-muted">
              この会場はODPT対象地域外のため、駅時刻表の本数目安と駅座標に基づく基本徒歩案内は対象外です。公式のアクセス案内をご確認ください。
            </p>
          )}
          {venue.accessStations.length > 0 && (
            <div className="mt-4 border-t border-rail-border pt-4">
              <h3 className="text-sm font-bold">公式のアクセス案内</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {venue.accessStations.map((station) => (
                  <li key={`${station.operator}:${station.name}`}>
                    <p>{station.operator} {station.line} {station.name}駅（{station.walkText}）</p>
                    {venue.odptCoverage === "kanto" && station.operator === "埼玉高速鉄道" && (
                      <p className="mt-1 text-xs text-rail-muted">この駅の運行情報はODPTで取得できません</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <a
            href={venue.links.officialAccess}
            className="pressable mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-rail-border px-3 text-sm font-semibold text-orange-200 hover:border-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
          >
            公式アクセス
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </a>
        </section>

        {schedule && (
          <VenueTransit key={venue.id} venueId={venue.id} kickoffAt={schedule.nextMatch?.kickoffAt ?? null} />
        )}
        <VenueHokonavi venueId={venue.id} />
      </main>
    </div>
  );
}
