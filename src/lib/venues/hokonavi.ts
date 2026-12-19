import TinyQueue from "tinyqueue";
import { haversineMeters } from "../geo.ts";
import type { LngLat } from "../../types/geo.ts";

// 国土交通省「歩行空間ネットワークデータ整備仕様」2024年7月 表3.2
// https://www.mlit.go.jp/sogoseisaku/soukou/content/001757259.pdf#page=15
interface Attributes {
  route_type?: number;
  lev_diff?: number;
  width?: number;
  vtcl_slope?: number;
  brail_tile?: number;
  roof?: number;
  elevator?: number;
}

interface Link extends Attributes {
  start_id: string;
  end_id: string;
  direction: number;
  distance?: number;
}

function known(code: number | undefined, max: number): code is number {
  return typeof code === "number" && Number.isInteger(code) && code >= 1 && code <= max;
}

const lowStep = (code?: number) => code === 1 || code === 2;

export function summarizeLinks(links: readonly Attributes[]) {
  // 不明（99）や欠損は項目ごとに除外。既知の区間がなければ 0% とはしない。
  function share(key: keyof Attributes, max: number, matches: (code: number) => boolean) {
    let count = 0;
    let total = 0;
    for (const link of links) {
      const code = link[key];
      if (!known(code, max)) continue;
      total++;
      if (matches(code)) count++;
    }
    return { count, known: total, percent: total ? Math.round(count * 1000 / total) / 10 : null };
  }

  const types = links.map((link) => link.route_type).filter((code) => known(code, 7));
  const countType = (code: number) => types.length ? types.filter((type) => type === code).length : null;
  return {
    linkCount: links.length,
    lowStep: share("lev_diff", 5, lowStep),
    wide: share("width", 4, (code) => code === 3 || code === 4),
    gentle: share("vtcl_slope", 8, (code) => code === 1 || code === 2),
    tactile: share("brail_tile", 2, (code) => code === 2),
    roof: share("roof", 2, (code) => code === 2),
    // 経路種別とエレベーターの設備属性は別項目。設備の実台数には換算しない。
    routeTypes: {
      known: types.length,
      elevator: countType(4),
      escalator: countType(5),
      stairs: countType(6),
      ramp: countType(7),
    },
    elevator: share("elevator", 5, (code) => code >= 2),
    wheelchairElevator: share("elevator", 5, (code) => code === 3 || code === 5),
  };
}

export type WalkingMetrics = ReturnType<typeof summarizeLinks>;

export function nearestNode(nodes: ReadonlyMap<string, LngLat>, point: LngLat) {
  let nodeId: string | undefined;
  let best = Infinity;
  for (const [id, coordinates] of nodes) {
    const distance = haversineMeters(point, coordinates);
    if (distance < best) {
      best = distance;
      nodeId = id;
    }
  }
  return nodeId ? { nodeId, offsetMeters: Math.round(best) } : null;
}

interface Edge {
  to: string;
  meters: number;
  barrierFree: boolean;
}

export function walkingGraph(links: readonly Link[]) {
  const graph = new Map<string, Edge[]>();
  function add(from: string, edge: Edge) {
    const edges = graph.get(from) ?? [];
    edges.push(edge);
    graph.set(from, edges);
  }
  for (const link of links) {
    const { start_id: start, end_id: end, distance: meters, route_type: type, direction } = link;
    if (!start || !end || typeof meters !== "number" || !Number.isFinite(meters) || meters <= 0) continue;
    // 段差や経路種別が不明の区間からは階段回避を保証できない。
    const barrierFree = lowStep(link.lev_diff) && known(type, 7) && type !== 6;
    if (direction === 1 || direction === 2) add(start, { to: end, meters, barrierFree });
    if (direction === 1 || direction === 3) add(end, { to: start, meters, barrierFree });
  }
  return graph;
}

/** Dijkstra 法。通常・階段回避とも同じ発着点を使い、経路がなければ未算出とする。 */
export function shortestDistance(
  graph: ReadonlyMap<string, Edge[]>,
  start: string,
  end: string,
  barrierFree: boolean,
): number | null {
  const best = new Map([[start, 0]]);
  const queue = new TinyQueue([{ id: start, meters: 0 }], (a, b) => a.meters - b.meters);
  while (queue.length) {
    const current = queue.pop()!;
    if (current.meters !== best.get(current.id)) continue;
    if (current.id === end) return Math.round(current.meters * 10) / 10;
    for (const edge of graph.get(current.id) ?? []) {
      if (barrierFree && !edge.barrierFree) continue;
      const meters = current.meters + edge.meters;
      if (meters >= (best.get(edge.to) ?? Infinity)) continue;
      best.set(edge.to, meters);
      queue.push({ id: edge.to, meters });
    }
  }
  return null;
}
