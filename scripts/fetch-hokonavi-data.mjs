// 実行: node scripts/fetch-hokonavi-data.mjs（Node.js 22.18+）
import { writeFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { nearestNode, shortestDistance, summarizeLinks, walkingGraph } from "../src/lib/venues/hokonavi.ts";
import catalog from "../src/data/venues/venues.json" with { type: "json" };

const origin = "https://ckan.hokonavi.go.jp";
const licenseUrl = "https://www.digital.go.jp/resources/open_data/public_data_license_v1.0";
const output = new URL("../src/data/venues/hokonavi.json", import.meta.url);
const decoder = new TextDecoder("utf-8", { fatal: true });

async function download(url) {
  if (new URL(url).origin !== origin) throw new Error("ほこナビDP以外の配布先です");
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: "error" });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return new Uint8Array(await response.arrayBuffer());
}

function features(bytes, geometryType) {
  const data = JSON.parse(decoder.decode(bytes));
  if (data.type !== "FeatureCollection" || !Array.isArray(data.features) || !data.features.length ||
      data.features.some((f) => f?.geometry?.type !== geometryType || !f.properties)) {
    throw new Error(`有効な ${geometryType} データがありません`);
  }
  return data.features;
}

async function dataset(id, { nodes = false, zip } = {}) {
  const raw = await download(`${origin}/api/3/action/package_show?id=${id}`);
  const { result } = JSON.parse(decoder.decode(raw));
  if (result?.name !== id || result.license_url !== licenseUrl) {
    throw new Error(`${id} の提供状況と利用規約を確認してください`);
  }
  const resource = (name) => {
    const file = result.resources.find((item) => item.url.endsWith("/" + name));
    if (!file) throw new Error(`${id}: ${name} が見つかりません`);
    return download(file.url);
  };
  const [rawLinks, rawNodes] = await Promise.all([
    resource(zip ?? "link.geojson"),
    nodes ? resource("node.geojson") : null,
  ]);
  let linkBytes = rawLinks;
  if (zip) {
    const entries = Object.values(unzipSync(rawLinks, {
      filter: ({ name, originalSize }) => /(^|\/)link\.geojson$/i.test(name) && originalSize < 10_000_000,
    }));
    if (entries.length !== 1) throw new Error(`${zip} 内の link.geojson を特定できません`);
    [linkBytes] = entries;
  }
  const links = features(linkBytes, "LineString").map((f) => f.properties);
  if (links.some((l) => !l.link_id || !l.start_id || !l.end_id)) {
    throw new Error(`${id}: リンクの識別子が不足しています`);
  }
  const updated = result.notes?.match(/最終更新日[：:]\s*(\d{4}\/\d{2}\/\d{2})/)?.[1];
  return {
    source: {
      id, title: result.title, url: `${origin}/dataset/${id}`,
      updated: updated?.replaceAll("/", "-"), linkCount: links.length,
    },
    links,
    nodes: rawNodes ? features(rawNodes, "Point") : [],
  };
}

function area(datasets) {
  const links = datasets.flatMap((d) => d.links);
  if (new Set(links.map((l) => l.link_id)).size !== links.length) {
    throw new Error("重複するリンクIDがあります。収録範囲を確認してください");
  }
  return { datasets: datasets.map((d) => d.source), metrics: summarizeLinks(links) };
}

function stadiumRoutes(datasets) {
  // 地区境界は共通のノードIDで接続。近接するだけの点や駅構内とは接続しない。
  const nodes = new Map();
  for (const { properties: { node_id: id }, geometry: { coordinates } } of datasets.flatMap((d) => d.nodes)) {
    const [lng, lat] = coordinates;
    const previous = nodes.get(id);
    if (!id || !Number.isFinite(lng) || !Number.isFinite(lat) ||
        (previous && (previous[0] !== lng || previous[1] !== lat))) {
      throw new Error("ノードIDまたは座標が不正です");
    }
    nodes.set(id, coordinates);
  }
  const graph = walkingGraph(datasets.flatMap((d) => d.links)
    .filter((link) => nodes.has(link.start_id) && nodes.has(link.end_id)));
  const { lng, lat } = catalog.venues.find((v) => v.id === "tokyo-national-stadium").location;
  const end = nearestNode(nodes, [lng, lat]);
  const stations = [
    { station: "JR千駄ケ谷駅", point: [139.7114, 35.6812] },
    { station: "都営大江戸線 国立競技場駅", point: [139.7143, 35.6801] },
  ];
  return stations.map(({ station, point }) => {
    const start = nearestNode(nodes, point);
    const distance = (accessible) => start && end
      ? shortestDistance(graph, start.nodeId, end.nodeId, accessible)
      : null;
    return { station, start, end, normalMeters: distance(false), barrierFreeMeters: distance(true) };
  });
}

const [stadium, oedo, sendagaya, kosugi] = await Promise.all([
  dataset("nwd_national_stadium", { nodes: true }),
  dataset("station_oedo_kokuritsu-kyogijo", { zip: "nwd_oedo_kokuritsu-kyogijo_geojson.zip" }),
  dataset("nwd_sendagaya_station", { nodes: true }),
  dataset("nwd_musashikosugi_station"),
]);
const venues = catalog.venues.map(({ id }) => {
  if (id === "tokyo-national-stadium") {
    return {
      id, coverage: "venue_and_station", ...area([stadium, oedo, sendagaya]),
      routes: stadiumRoutes([sendagaya, stadium]),
    };
  }
  if (id === "todoroki-stadium") {
    return {
      id, coverage: "station_area", ...area([kosugi]),
      note: "最寄り駅周辺（武蔵小杉駅周辺地区）のみ収録。駅から等々力陸上競技場までの全区間は未収録です。",
    };
  }
  return { id, coverage: "none" };
});

// 取得・検証がすべて完了するまでは前回の集計を上書きしない。
const data = { generatedAt: new Date().toISOString(), licenseUrl, venues };
await writeFile(output, JSON.stringify(data, null, 2) + "\n");
console.log(`ほこナビDP: ${venues.length}会場の収録状況を ${output.pathname} に出力しました。`);
