import assert from "node:assert/strict";
import test from "node:test";
import data from "../../data/venues/hokonavi.json" with { type: "json" };
import catalog from "../../data/venues/venues.json" with { type: "json" };
import { nearestNode, shortestDistance, summarizeLinks, walkingGraph, type WalkingMetrics } from "./hokonavi.ts";

test("仕様書の各属性コードで集計し、不明・欠損・範囲外を属性ごとに除外する", () => {
  const codes = [1, 2, 3, 4, 5, 6, 7, 8, 99, 0, undefined];
  const metrics = summarizeLinks(codes.map((code) => ({
    route_type: code, lev_diff: code, width: code, vtcl_slope: code,
    brail_tile: code, roof: code, elevator: code,
  })));
  assert.deepEqual(metrics.lowStep, { count: 2, known: 5, percent: 40 });
  assert.deepEqual(metrics.wide, { count: 2, known: 4, percent: 50 });
  assert.deepEqual(metrics.gentle, { count: 2, known: 8, percent: 25 });
  assert.deepEqual(metrics.tactile, { count: 1, known: 2, percent: 50 });
  assert.deepEqual(metrics.roof, { count: 1, known: 2, percent: 50 });
  assert.deepEqual(metrics.elevator, { count: 4, known: 5, percent: 80 });
  assert.deepEqual(metrics.wheelchairElevator, { count: 2, known: 5, percent: 40 });
  assert.deepEqual(metrics.routeTypes, { known: 7, elevator: 1, escalator: 1, stairs: 1, ramp: 1 });
});

test("設備属性と経路種別を区別し、既知の区間がない項目に割合や設備数を付けない", () => {
  const metrics = summarizeLinks([
    { route_type: 4, elevator: 1, width: 3, lev_diff: 2, roof: 2 },
    { route_type: 5, elevator: 3, width: 4, lev_diff: 3, brail_tile: 2 },
    { route_type: 5, elevator: 5, width: 99, lev_diff: 1, vtcl_slope: 99 },
    { route_type: 7, elevator: 4, width: 2, vtcl_slope: 0 },
  ]);
  assert.deepEqual(metrics.routeTypes, { known: 4, elevator: 1, escalator: 2, stairs: 0, ramp: 1 });
  assert.equal(metrics.elevator.count, 3);
  assert.equal(metrics.wheelchairElevator.count, 2);
  assert.equal(metrics.tactile.percent, 100);
  assert.equal(metrics.roof.percent, 100);
  assert.equal(metrics.wide.percent, 66.7);
  assert.equal(metrics.lowStep.percent, 66.7);
  assert.equal(metrics.gentle.percent, null);
  assert.equal(summarizeLinks([{ route_type: 99 }]).routeTypes.stairs, null);
  assert.equal(summarizeLinks([]).lowStep.percent, null);
});

// 経路探索の境界条件を検査する単体テスト用のグラフ。会場データとは独立。
function edge(start_id: string, end_id: string, distance: number) {
  return { start_id, end_id, distance, direction: 1, lev_diff: 2, route_type: 1 };
}

test("距離の和が最小の経路を選び、段差2cm超・階段・不明区間は階段回避経路に使わない", () => {
  const graph = walkingGraph([
    edge("a", "c", 10),
    { ...edge("a", "c", 1), route_type: 6 },
    { ...edge("a", "c", 2), lev_diff: 3 },
    { ...edge("a", "c", 3), lev_diff: 99 },
    { ...edge("a", "c", 4), route_type: 99 },
    { ...edge("a", "b", 2.1), lev_diff: 1, route_type: 7 },
    edge("b", "c", 3.2),
  ]);
  assert.equal(shortestDistance(graph, "a", "c", false), 1);
  assert.equal(shortestDistance(graph, "a", "c", true), 5.3);
  assert.equal(shortestDistance(graph, "c", "a", true), 5.3);
});

test("一方通行と逆方向を守り、距離不明・通行不可・到達不能なら未算出にする", () => {
  const graph = walkingGraph([
    { ...edge("a", "b", 1), direction: 2 },
    { ...edge("c", "b", 2), direction: 3, lev_diff: 5 },
    { ...edge("c", "a", 1), direction: 99 },
    { ...edge("a", "c", 1), distance: undefined },
    edge("b", "c", -1),
  ]);
  assert.equal(shortestDistance(graph, "a", "c", false), 3);
  assert.equal(shortestDistance(graph, "c", "a", false), null);
  assert.equal(shortestDistance(graph, "a", "c", true), null);
  assert.equal(shortestDistance(graph, "a", "missing", false), null);
});

test("基準点から最寄りノードまでのずれを歩行網の距離と分ける", () => {
  assert.equal(nearestNode(new Map(), [139.7114, 35.6812]), null);
  assert.deepEqual(nearestNode(new Map([
    ["競技場周辺", [139.716272089, 35.678353993]],
    ["千駄ケ谷駅周辺", [139.711411939, 35.680948575]],
  ]), [139.7114, 35.6812]), { nodeId: "千駄ケ谷駅周辺", offsetMeters: 28 });
});

test("実データの収録範囲を検査し、駅周辺のみ・未収録の会場には経路距離を載せない", () => {
  assert.deepEqual(data.venues.map((v) => v.id), catalog.venues.map((v) => v.id));
  for (const venue of data.venues) {
    if (venue.id === "tokyo-national-stadium") {
      assert.equal(venue.coverage, "venue_and_station");
      assert.equal(venue.datasets?.length, 3);
      assert.equal(venue.routes?.length, 2);
      for (const route of venue.routes ?? []) {
        if (route.barrierFreeMeters !== null) {
          assert.ok(route.normalMeters !== null && route.normalMeters > 0);
          assert.ok(route.barrierFreeMeters >= route.normalMeters);
        }
      }
    } else if (venue.id === "todoroki-stadium") {
      assert.equal(venue.coverage, "station_area");
      assert.deepEqual(venue.datasets?.map((d) => d.id), ["nwd_musashikosugi_station"]);
      assert.match(venue.note ?? "", /全区間は未収録/);
      assert.equal(venue.routes, undefined);
    } else {
      assert.deepEqual(venue, { id: venue.id, coverage: "none" });
      continue;
    }
    assert.ok(venue.metrics && venue.datasets);
    assert.equal(venue.metrics.linkCount, venue.datasets.reduce((sum, d) => sum + d.linkCount, 0));
    for (const field of ["lowStep", "gentle", "wide", "tactile", "roof", "elevator", "wheelchairElevator"] as const) {
      const share: WalkingMetrics["lowStep"] = venue.metrics[field];
      assert.ok(share.count <= share.known && share.known <= venue.metrics.linkCount);
      assert.equal(share.percent, share.known ? Math.round(share.count * 1000 / share.known) / 10 : null);
    }
  }
});
