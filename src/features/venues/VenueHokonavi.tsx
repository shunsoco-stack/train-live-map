import { ArrowUpRight } from "lucide-react";
import hokonavi from "@/data/venues/hokonavi.json";
import { venueDateTime } from "@/lib/venues/format";
import type { WalkingMetrics } from "@/lib/venues/hokonavi";

const linkStyle = "rounded text-orange-200 underline decoration-orange-200/50 underline-offset-4 hover:text-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300";
const number = new Intl.NumberFormat("ja-JP");

function WalkingConditions({ metrics }: { metrics: WalkingMetrics }) {
  const shares = [
    ["段差 2cm以下", metrics.lowStep],
    ["広幅員（2m以上）", metrics.wide],
    ["緩勾配（5%以下）", metrics.gentle],
    ["点字ブロックあり", metrics.tactile],
    ["屋根あり", metrics.roof],
  ] as const;
  const { routeTypes, elevator, wheelchairElevator } = metrics;
  const equipment = [
    ["エレベーター", routeTypes.elevator],
    ["階段", routeTypes.stairs],
    ["エスカレーター", routeTypes.escalator],
    ["スロープ", routeTypes.ramp],
  ] as const;

  return (
    <div className="mt-5 border-t border-rail-border pt-4">
      <h3 className="font-bold">収録エリア全体の歩きやすさ</h3>
      <p className="mt-1 text-xs leading-relaxed text-rail-muted">
        全{number.format(metrics.linkCount)}区間のうち、項目ごとに不明・欠損を除いて集計しました。
        数字は条件に合う区間数と、情報がある区間数です。
      </p>
      <dl className="mt-3 space-y-3">
        {shares.map(([name, share]) => (
          <div key={name} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm">
            <dt>{name}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
              {share.known > 0 && (
                <span className="text-xs text-rail-muted">{number.format(share.count)} / {number.format(share.known)}</span>
              )}
              <strong className="min-w-14 text-right text-orange-200">
                {share.percent === null ? "不明" : `${share.percent}%`}
              </strong>
            </dd>
            {share.percent !== null && (
              <dd aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-rail-border">
                <div className="h-full rounded-full bg-rail-accent" style={{ width: `${share.percent}%` }} />
              </dd>
            )}
          </div>
        ))}
      </dl>
      <h3 className="mt-5 text-sm font-bold">経路の種類別にみた区間数</h3>
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {equipment.map(([name, count]) => (
          <div key={name} className="rounded-lg bg-rail-bg/60 p-2.5">
            <dt className="text-xs text-rail-muted">{name}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{count === null ? "不明" : `${count}区間`}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs leading-relaxed text-rail-muted">
        種類がわかる{number.format(routeTypes.known)}区間が対象です。1つの設備が複数区間に分かれる場合があります。
        {elevator.known > 0 && (
          <span className="mt-1 block">
            別項目の設備情報がある{number.format(elevator.known)}区間では、エレベーターありは{elevator.count}区間、
            うち車椅子対応は{wheelchairElevator.count}区間です。
          </span>
        )}
      </p>
    </div>
  );
}

interface StationRoute {
  station: string;
  start: { offsetMeters: number } | null;
  end: { offsetMeters: number } | null;
  normalMeters: number | null;
  barrierFreeMeters: number | null;
}

function routeDistance(meters: number | null) {
  return meters === null ? "未算出" : `約${number.format(Math.round(meters))}m`;
}

function StadiumRoutes({ routes }: { routes: StationRoute[] }) {
  return (
    <div className="mt-4">
      <h3 className="font-bold">国立競技場までのルート距離の目安</h3>
      <p className="mt-1 text-sm leading-relaxed text-rail-muted">
        バリアフリールートは、段差が2cm以下とわかる区間を通り、階段を避けます。幅や勾配は条件に含まれず、車椅子での通行を保証するものではありません。
      </p>
      <ul className="mt-3 space-y-2">
        {routes.map(({ station, start, end, normalMeters, barrierFreeMeters }) => (
          <li key={station} className="rounded-xl border border-rail-border bg-rail-bg/60 p-3">
            <h4 className="text-sm font-semibold">{station}から</h4>
            <dl className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <dt className="text-xs text-rail-muted">通常ルート</dt>
                <dd className="mt-0.5 text-lg font-bold tabular-nums">{routeDistance(normalMeters)}</dd>
              </div>
              <div className="border-l border-rail-border pl-3">
                <dt className="text-xs text-rail-muted">バリアフリールート</dt>
                <dd className="mt-0.5 text-lg font-bold tabular-nums text-orange-200">{routeDistance(barrierFreeMeters)}</dd>
              </div>
            </dl>
            {start && end && (
              <p className="mt-2 text-xs leading-relaxed text-rail-muted">
                歩行網と基準点の直線距離（計算外）<br />
                駅側 {routeDistance(start.offsetMeters)} · 競技場側 {routeDistance(end.offsetMeters)}
              </p>
            )}
            {(normalMeters === null || barrierFreeMeters === null) && (
              <p className="mt-1 text-xs text-amber-200">収録区間だけで経路を確認できない場合は未算出です。</p>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-rail-muted">
        千駄ヶ谷駅周辺と新国立競技場周辺の歩行網で、駅と競技場の基準点に最も近い地点同士の最短距離を計算しました。
        駅構内や入場ゲートまでの移動は含みません。
      </p>
    </div>
  );
}

export function VenueHokonavi({ venueId }: { venueId: string }) {
  const area = hokonavi.venues.find(({ id }) => id === venueId);
  const partial = area?.coverage === "station_area";
  return (
    <section aria-labelledby="venue-hokonavi" className="rounded-2xl border border-rail-border bg-rail-surface p-4 sm:p-5">
      <h2 id="venue-hokonavi" className="text-xl font-bold">
        ほこナビ<span className="inline-block text-base">（歩行空間・バリアフリー案内）</span>
      </h2>
      {area?.metrics && area.datasets ? (
        <>
          <p className={`mt-2 inline-block rounded-lg px-2.5 py-1 text-xs font-bold ${partial ? "bg-amber-400/10 text-amber-200" : "bg-emerald-400/10 text-emerald-200"}`}>
            {partial ? "最寄り駅周辺のみ収録（武蔵小杉駅周辺）" : "競技場周辺・駅周辺・駅構内を収録"}
          </p>
          {area.note && <p className="mt-3 text-sm leading-relaxed text-amber-100">{area.note}</p>}
          {area.routes && <StadiumRoutes routes={area.routes} />}
          <WalkingConditions metrics={area.metrics} />
          <footer className="mt-5 border-t border-rail-border pt-4 text-xs leading-relaxed text-rail-muted">
            <h3 className="text-sm font-bold text-rail-text">出典と利用規約</h3>
            <p className="mt-1">
              国土交通省「<a href="https://ckan.hokonavi.go.jp/" className={linkStyle}>ほこナビDP</a>」の歩行空間ネットワークデータを当サイトが加工・集計しました。
              {area.routes && "経路の計算も当サイトが行っています。"}
            </p>
            <ul className="my-2 space-y-2">
              {area.datasets.map(({ id, title, url, updated }) => (
                <li key={id}>
                  <a className={linkStyle} href={url}>
                    {title.replace(/^歩行空間ネットワークデータ（|）$/g, "")}
                    <ArrowUpRight className="ml-0.5 inline h-3.5 w-3.5" aria-hidden />
                  </a>
                  {updated && <span className="ml-2 inline-block">{updated} 更新</span>}
                </li>
              ))}
            </ul>
            <a href={hokonavi.licenseUrl} className={linkStyle}>公共データ利用規約（第1.0版）</a>
            <p className="mt-1">
              集計日時 <time dateTime={hokonavi.generatedAt}>{venueDateTime.format(new Date(hokonavi.generatedAt))} JST</time>
            </p>
          </footer>
        </>
      ) : (
        <>
          <p className="mt-2 inline-block rounded-lg bg-rail-bg px-2.5 py-1 text-xs font-bold text-rail-muted">
            ほこナビ未収録エリア（対象外）
          </p>
          <p className="mt-3 text-sm leading-relaxed text-rail-muted">
            国土交通省 ほこナビDPの歩行空間ネットワークデータ未収録のため、段差・エレベーター等の歩行空間ルート案内は対象外です。上部の基本徒歩案内・公式アクセス案内をご確認ください。
          </p>
        </>
      )}
    </section>
  );
}
