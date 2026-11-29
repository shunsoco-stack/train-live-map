"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');
import type { TrainLocation } from "@/types/train";
import type { RailwayMapLine } from "@/types/railway";
import { MAP_STYLE } from "@/features/map/mapStyle";
import { getStatusAppearance } from "@/lib/trainStatus";
import { getRouteIndex } from "@/lib/routeGeometry";
import { advanceEstimatedFraction } from "@/lib/trainMotion";
import {
  DEFAULT_MAP_BOUNDS,
  getVisibleRailwayBounds,
} from "@/lib/mapViewport";
import {
  buildPolylineIndex,
  positionAtFraction,
  type PolylineIndex,
} from "@/lib/geo";

interface TrainMapInnerProps {
  trains: TrainLocation[];
  railwayLines: RailwayMapLine[];
  visibleLineIds: ReadonlySet<string>;
  selectedId: string | null;
  onSelect: (id: string, source?: HTMLElement) => void;
  onInteractionChange: (interacting: boolean) => void;
  /** 色再計算のための現在時刻(1秒ごとに更新される) */
  now: Date;
}

interface TrainMotionState {
  currentFraction: number;
  fromFraction: number;
  toFraction: number;
  speedKmh: number;
  routeIndex: PolylineIndex;
  pathKey: string;
  marker: maplibregl.Marker;
}

// 実速度相当ではスマホ画面上の移動がほぼ見えないため、表示用の推定移動だけを少し強調する。
// 詳細画面の速度値や、駅間を越えない制限には影響しない。
const ESTIMATED_MOTION_SPEED_MULTIPLIER = 3;
const ROUTE_LABEL_PIXEL_RATIO = 2;
const STATION_ICON_PIXEL_RATIO = 2;

function routeLabelText(name: string): string {
  return name.replace(/[（(][^）)]*[）)]/g, "").trim();
}

/**
 * ラスタ地図スタイルはglyphsを持たないため、路線名をCanvasで画像化する。
 * MapLibreのsymbolレイヤーに載せることで、線路に沿った回転・重なり回避が効く。
 */
function drawRouteLabelImage(name: string, lineColor: string): ImageData {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("路線名ラベル用のCanvasを初期化できませんでした。");
  }

  const fontSize = 12 * ROUTE_LABEL_PIXEL_RATIO;
  const horizontalPadding = 9 * ROUTE_LABEL_PIXEL_RATIO;
  const height = 24 * ROUTE_LABEL_PIXEL_RATIO;
  context.font = `700 ${fontSize}px "Hiragino Maru Gothic ProN", "Yu Gothic UI", system-ui, sans-serif`;
  const width = Math.ceil(
    Math.max(
      54 * ROUTE_LABEL_PIXEL_RATIO,
      context.measureText(name).width + horizontalPadding * 2,
    ),
  );

  canvas.width = width;
  canvas.height = height;

  context.font = `700 ${fontSize}px "Hiragino Maru Gothic ProN", "Yu Gothic UI", system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";

  const inset = 2 * ROUTE_LABEL_PIXEL_RATIO;
  const radius = 10 * ROUTE_LABEL_PIXEL_RATIO;
  context.beginPath();
  context.roundRect(
    inset,
    inset,
    width - inset * 2,
    height - inset * 2,
    radius,
  );
  context.fillStyle = "rgba(36, 23, 13, 0.88)";
  context.fill();
  context.lineWidth = 2 * ROUTE_LABEL_PIXEL_RATIO;
  context.strokeStyle = lineColor;
  context.stroke();

  context.fillStyle = "#fffaf0";
  context.shadowColor = "rgba(0, 0, 0, 0.45)";
  context.shadowBlur = ROUTE_LABEL_PIXEL_RATIO;
  context.fillText(name, width / 2, height / 2 + ROUTE_LABEL_PIXEL_RATIO / 2);

  return context.getImageData(0, 0, width, height);
}

function createRouteLabelImage(name: string, lineColor: string): ImageData | null {
  try {
    return drawRouteLabelImage(name, lineColor);
  } catch {
    return null;
  }
}

function stationLabelText(name: string): string {
  const trimmed = name.trim();
  return trimmed.endsWith("駅") ? trimmed : `${trimmed}駅`;
}

/**
 * 三角屋根を使わず、時計・ホーム屋根・改札を備えた駅舎として描く。
 * 駅名も同じ画像に収めることで、glyphsを持たないラスタ地図でも日本語を表示できる。
 */
function drawStationIconImage(name: string, lineColor: string): ImageData {
  const label = stationLabelText(name);
  const height = 56;
  const canvas = document.createElement("canvas");
  const measureContext = canvas.getContext("2d");
  if (!measureContext) {
    throw new Error("駅名計測用のCanvasを初期化できませんでした。");
  }
  const font =
    '700 11px "Hiragino Maru Gothic ProN", "Yu Gothic UI", system-ui, sans-serif';
  measureContext.font = font;
  const width = Math.ceil(
    Math.max(68, measureContext.measureText(label).width + 22),
  );
  canvas.width = width * STATION_ICON_PIXEL_RATIO;
  canvas.height = height * STATION_ICON_PIXEL_RATIO;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("駅イラスト用のCanvasを初期化できませんでした。");
  }
  context.scale(STATION_ICON_PIXEL_RATIO, STATION_ICON_PIXEL_RATIO);
  context.lineJoin = "round";
  context.lineCap = "round";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = font;

  context.shadowColor = "rgba(36, 23, 13, 0.28)";
  context.shadowBlur = 3;
  context.shadowOffsetY = 2;
  context.beginPath();
  context.roundRect(2, 2, width - 4, 20, 10);
  context.fillStyle = "#fffaf0";
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = "#493b38";
  context.stroke();
  context.beginPath();
  context.roundRect(4.5, 4.5, width - 9, 15, 8);
  context.lineWidth = 1.5;
  context.strokeStyle = lineColor;
  context.stroke();
  context.shadowColor = "transparent";
  context.fillStyle = "#38271d";
  context.fillText(label, width / 2, 12.3);

  const centerX = width / 2;
  context.beginPath();
  context.roundRect(centerX - 20, 27, 40, 7, 2.5);
  context.fillStyle = lineColor;
  context.fill();
  context.lineWidth = 1.8;
  context.strokeStyle = "#493b38";
  context.stroke();

  context.beginPath();
  context.roundRect(centerX - 17, 33, 34, 17, 2.5);
  context.fillStyle = "#fffaf0";
  context.fill();
  context.stroke();

  context.beginPath();
  context.arc(centerX, 27.5, 5, 0, Math.PI * 2);
  context.fillStyle = "#fffdf9";
  context.fill();
  context.lineWidth = 1.4;
  context.strokeStyle = "#493b38";
  context.stroke();
  context.beginPath();
  context.moveTo(centerX, 27.5);
  context.lineTo(centerX, 24.5);
  context.moveTo(centerX, 27.5);
  context.lineTo(centerX + 2.5, 28.8);
  context.lineWidth = 1.1;
  context.stroke();

  context.fillStyle = "#bde9f5";
  context.strokeStyle = "#493b38";
  context.lineWidth = 1.1;
  context.beginPath();
  context.roundRect(centerX - 13.5, 36, 7, 7, 1.5);
  context.fill();
  context.stroke();
  context.beginPath();
  context.roundRect(centerX + 6.5, 36, 7, 7, 1.5);
  context.fill();
  context.stroke();

  context.beginPath();
  context.roundRect(centerX - 4, 35.5, 8, 14.5, 2);
  context.fillStyle = lineColor;
  context.fill();
  context.stroke();
  context.beginPath();
  context.moveTo(centerX, 37);
  context.lineTo(centerX, 48.5);
  context.strokeStyle = "#493b38";
  context.stroke();

  context.beginPath();
  context.moveTo(centerX - 23, 50.5);
  context.lineTo(centerX + 23, 50.5);
  context.lineWidth = 3;
  context.strokeStyle = "#493b38";
  context.stroke();
  context.beginPath();
  context.moveTo(centerX - 20, 54);
  context.lineTo(centerX + 20, 54);
  context.lineWidth = 2.2;
  context.strokeStyle = lineColor;
  context.stroke();

  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function createStationIconImage(name: string, lineColor: string): ImageData | null {
  try {
    return drawStationIconImage(name, lineColor);
  } catch {
    return null;
  }
}

/**
 * MapLibre GL による地図描画コンポーネント。
 * SSR では読み込まれない(dynamic import + ssr:false)前提のクライアント専用。
 */
export default function TrainMapInner({
  trains,
  railwayLines,
  visibleLineIds,
  selectedId,
  onSelect,
  onInteractionChange,
  now,
}: TrainMapInnerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const trainMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const trainMotionRef = useRef<Map<string, TrainMotionState>>(new Map());
  const routeSourceIdsRef = useRef<Set<string>>(new Set());
  const stationSourceIdsRef = useRef<Set<string>>(new Set());
  const stationImageIdsRef = useRef<Set<string>>(new Set());
  const focusedTrainIdRef = useRef<string | null>(null);
  const geolocationTimerRef = useRef<number | null>(null);
  const [geolocationMessage, setGeolocationMessage] = useState<string | null>(null);
  // 最新の onSelect を参照するための ref(マーカー生成時のクロージャ固定を回避)
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const notifyInteractionChange = useEffectEvent(onInteractionChange);
  const visibleBounds = useMemo(
    () => getVisibleRailwayBounds(railwayLines, visibleLineIds),
    [railwayLines, visibleLineIds],
  );

  // --- 地図の初期化(一度だけ) ---
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    // クリーンアップ時に参照する Map を固定
    const trainMarkers = trainMarkersRef.current;
    const trainMotions = trainMotionRef.current;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      bounds: DEFAULT_MAP_BOUNDS,
      fitBoundsOptions: { padding: 40, maxZoom: 10.5 },
      attributionControl: false,
    });
    mapRef.current = map;

    let userMoving = false;
    let boxZoomPending = false;
    const setUserMoving = (moving: boolean) => {
      if (userMoving === moving) return;
      userMoving = moving;
      notifyInteractionChange(moving);
    };
    const handleMoveStart = (event: maplibregl.MapMovementEvent) => {
      // 地図操作と、路線変更や列車選択に伴うカメラ移動を区別する。
      const userInitiated = Boolean(event.originalEvent) || boxZoomPending;
      boxZoomPending = false;
      setUserMoving(userInitiated);
    };
    const handleMoveEnd = () => setUserMoving(false);
    const handleBoxZoomEnd = () => {
      // Shift+ドラッグのズームは、このイベント直後のカメラ移動に originalEvent がない。
      boxZoomPending = true;
      queueMicrotask(() => { boxZoomPending = false; });
    };
    map.on("movestart", handleMoveStart);
    map.on("moveend", handleMoveEnd);
    map.on("boxzoomend", handleBoxZoomEnd);

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const geolocateControl = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      fitBoundsOptions: { maxZoom: 14 },
      showUserLocation: true,
      trackUserLocation: false,
    });
    geolocateControl.on("geolocate", () => setGeolocationMessage(null));
    geolocateControl.on("error", () => {
      setGeolocationMessage("現在地を取得できません。ブラウザの位置情報許可をご確認ください。");
      if (geolocationTimerRef.current !== null) {
        window.clearTimeout(geolocationTimerRef.current);
      }
      geolocationTimerRef.current = window.setTimeout(
        () => setGeolocationMessage(null),
        6_000,
      );
    });
    map.addControl(geolocateControl, "top-right");
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right",
    );

    map.on("load", () => {
      loadedRef.current = true;
      void document.fonts.ready.then(() => setMapReady(true));
    });

    return () => {
      map.off("movestart", handleMoveStart);
      map.off("moveend", handleMoveEnd);
      map.off("boxzoomend", handleBoxZoomEnd);
      setUserMoving(false);
      map.remove();
      mapRef.current = null;
      loadedRef.current = false;
      setMapReady(false);
      trainMarkers.clear();
      trainMotions.clear();
      routeSourceIdsRef.current.clear();
      stationSourceIdsRef.current.clear();
      stationImageIdsRef.current.clear();
      if (geolocationTimerRef.current !== null) {
        window.clearTimeout(geolocationTimerRef.current);
      }
    };
  }, []);

  // --- 路線レイヤーの追加・表示切り替え ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const activeSourceIds = new Set<string>();
    const activeStationSourceIds = new Set<string>();
    const activeStationImageIds = new Set<string>();
    for (const line of railwayLines) {
      const sourceId = `railway-route-${line.id}`;
      const casingId = `${sourceId}-casing`;
      const lineId = `${sourceId}-line`;
      const labelId = `${sourceId}-label`;
      const labelImageId = `${sourceId}-label-image`;
      const stationSourceId = `railway-stations-${line.id}`;
      const stationLayerId = `${stationSourceId}-symbols`;
      activeSourceIds.add(sourceId);
      activeStationSourceIds.add(stationSourceId);

      const data = {
        type: "Feature" as const,
        properties: { id: line.id, name: line.name },
        geometry: {
          type: "MultiLineString" as const,
          coordinates: line.coordinates,
        },
      };

      const source = map.getSource(sourceId) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (source) {
        source.setData(data);
      } else {
        map.addSource(sourceId, { type: "geojson", data });
      }

      if (visibleLineIds.has(line.id) && !map.hasImage(labelImageId)) {
        const image = createRouteLabelImage(routeLabelText(line.name), line.color);
        if (image) {
          map.addImage(labelImageId, image, { pixelRatio: ROUTE_LABEL_PIXEL_RATIO });
        }
      }

      if (!map.getLayer(casingId)) {
        map.addLayer({
          id: casingId,
          type: "line",
          source: sourceId,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#24170d",
            "line-width": 7,
            "line-opacity": 0.85,
          },
        });
      }
      if (!map.getLayer(lineId)) {
        map.addLayer({
          id: lineId,
          type: "line",
          source: sourceId,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": line.color,
            "line-width": 4,
            "line-opacity": 0.9,
          },
        });
      }
      if (!map.getLayer(labelId) && map.hasImage(labelImageId)) {
        map.addLayer({
          id: labelId,
          type: "symbol",
          source: sourceId,
          minzoom: 7,
          layout: {
            "symbol-placement": "line",
            "symbol-spacing": 250,
            "icon-image": labelImageId,
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              7,
              0.82,
              11,
              1,
              14,
              1.08,
            ],
            "icon-rotation-alignment": "map",
            "icon-pitch-alignment": "map",
            "icon-keep-upright": true,
            "icon-padding": 7,
            "icon-allow-overlap": false,
            "icon-ignore-placement": false,
          },
        });
      }

      const stationData = {
        type: "FeatureCollection" as const,
        features: line.stations.map((station, index) => {
          const iconId = `${stationSourceId}-image-${index}`;
          activeStationImageIds.add(iconId);
          if (visibleLineIds.has(line.id) && !map.hasImage(iconId)) {
            const image = createStationIconImage(station.name, line.color);
            if (image) {
              map.addImage(iconId, image, { pixelRatio: STATION_ICON_PIXEL_RATIO });
            }
          }
          return {
            type: "Feature" as const,
            properties: {
              id: station.id,
              name: station.name,
              lineName: line.name,
              iconId,
            },
            geometry: {
              type: "Point" as const,
              coordinates: station.position,
            },
          };
        }),
      };
      const stationSource = map.getSource(stationSourceId) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (stationSource) {
        stationSource.setData(stationData);
      } else {
        map.addSource(stationSourceId, {
          type: "geojson",
          data: stationData,
        });
      }
      if (!map.getLayer(stationLayerId)) {
        map.addLayer({
          id: stationLayerId,
          type: "symbol",
          source: stationSourceId,
          minzoom: 7,
          layout: {
            "icon-image": ["get", "iconId"],
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              7,
              0.48,
              9,
              0.68,
              11,
              0.85,
              14,
              1,
            ],
            "icon-anchor": "bottom",
            "icon-padding": 7,
            "icon-allow-overlap": false,
            "icon-ignore-placement": false,
          },
        });
      }

      const visibility = visibleLineIds.has(line.id) ? "visible" : "none";
      if (map.getLayer(casingId)) {
        map.setLayoutProperty(casingId, "visibility", visibility);
      }
      if (map.getLayer(lineId)) {
        map.setLayoutProperty(lineId, "visibility", visibility);
        map.setPaintProperty(lineId, "line-color", line.color);
      }
      if (map.getLayer(labelId)) {
        map.setLayoutProperty(labelId, "visibility", visibility);
      }
      if (map.getLayer(stationLayerId)) {
        map.setLayoutProperty(stationLayerId, "visibility", visibility);
      }
    }

    for (const sourceId of routeSourceIdsRef.current) {
      if (activeSourceIds.has(sourceId)) continue;
      const casingId = `${sourceId}-casing`;
      const lineId = `${sourceId}-line`;
      const labelId = `${sourceId}-label`;
      const labelImageId = `${sourceId}-label-image`;
      if (map.getLayer(labelId)) map.removeLayer(labelId);
      if (map.getLayer(lineId)) map.removeLayer(lineId);
      if (map.getLayer(casingId)) map.removeLayer(casingId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      if (map.hasImage(labelImageId)) map.removeImage(labelImageId);
    }
    for (const sourceId of stationSourceIdsRef.current) {
      if (activeStationSourceIds.has(sourceId)) continue;
      const layerId = `${sourceId}-symbols`;
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    }
    for (const imageId of stationImageIdsRef.current) {
      if (!activeStationImageIds.has(imageId) && map.hasImage(imageId)) {
        map.removeImage(imageId);
      }
    }
    routeSourceIdsRef.current = activeSourceIds;
    stationSourceIdsRef.current = activeStationSourceIds;
    stationImageIdsRef.current = activeStationImageIds;
  }, [mapReady, railwayLines, visibleLineIds]);

  // --- 選択路線が画面の主役になるよう、表示範囲を自動調整 ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !visibleBounds) return;

    const compact = window.matchMedia("(max-width: 639px)").matches;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    map.stop();
    map.resize();
    map.fitBounds(visibleBounds, {
      padding: compact
        ? { top: 72, right: 32, bottom: 116, left: 32 }
        : { top: 76, right: 72, bottom: 84, left: 72 },
      maxZoom: 10.5,
      duration: reducedMotion ? 0 : 650,
    });
  }, [mapReady, visibleBounds]);

  // --- ODPT の駅間情報を越えない範囲で、推定位置を滑らかに進める ---
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let animationFrame = 0;
    let previousTimestamp: number | null = null;
    const animate = (timestamp: number) => {
      if (previousTimestamp !== null) {
        const elapsedMs = Math.min(100, timestamp - previousTimestamp);

        for (const motion of trainMotionRef.current.values()) {
          const nextFraction = advanceEstimatedFraction({
            currentFraction: motion.currentFraction,
            fromFraction: motion.fromFraction,
            toFraction: motion.toFraction,
            speedKmh: motion.speedKmh,
            routeLengthMeters: motion.routeIndex.totalLength,
            elapsedMs,
          });

          if (nextFraction !== motion.currentFraction) {
            motion.currentFraction = nextFraction;
            const [longitude, latitude] = positionAtFraction(
              motion.routeIndex,
              nextFraction,
            );
            motion.marker.setLngLat([longitude, latitude]);
          }
        }
      }

      previousTimestamp = timestamp;
      animationFrame = window.requestAnimationFrame(animate);
    };

    animationFrame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(animationFrame);
  }, []);

  // --- 列車マーカーの更新 ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;

    const markers = trainMarkersRef.current;
    const seen = new Set<string>();

    for (const train of trains) {
      seen.add(train.id);
      const appearance = getStatusAppearance(train, now);
      const isSelected = train.id === selectedId;

      let marker = markers.get(train.id);
      if (!marker) {
        const el = createTrainElement();
        const select = () => onSelectRef.current(train.id, el);
        el.addEventListener("click", select);
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            select();
          }
        });
        marker = new maplibregl.Marker({ element: el, anchor: "center" });
        marker.setLngLat([train.longitude, train.latitude]).addTo(map);
        markers.set(train.id, marker);
      } else {
        marker.setLngLat([train.longitude, train.latitude]);
      }

      const routeSegment = train.routeSegment;
      const shouldAnimate =
        train.dataAccuracy === "estimated" &&
        appearance.level === "running" &&
        train.speedKmh > 0 &&
        routeSegment !== null &&
        routeSegment.fromFraction !== routeSegment.toFraction;

      if (shouldAnimate && routeSegment) {
        const routeIndex =
          routeSegment.coordinates && routeSegment.coordinates.length >= 2
            ? buildPolylineIndex(routeSegment.coordinates)
            : getRouteIndex();
        const pathKey = routeSegment.coordinates
          ? routeSegment.coordinates.flat().join(",")
          : "tokaido";
        const existingMotion = trainMotionRef.current.get(train.id);
        const segmentChanged =
          !existingMotion ||
          existingMotion.fromFraction !== routeSegment.fromFraction ||
          existingMotion.toFraction !== routeSegment.toFraction ||
          existingMotion.pathKey !== pathKey;

        let currentFraction =
          (routeSegment.fromFraction + routeSegment.toFraction) / 2;
        if (existingMotion && segmentChanged) {
          const minFraction = Math.min(
            routeSegment.fromFraction,
            routeSegment.toFraction,
          );
          const maxFraction = Math.max(
            routeSegment.fromFraction,
            routeSegment.toFraction,
          );
          currentFraction = Math.min(
            maxFraction,
            Math.max(minFraction, existingMotion.currentFraction),
          );
        } else if (existingMotion) {
          currentFraction = existingMotion.currentFraction;
        }

        const [animatedLongitude, animatedLatitude] =
          positionAtFraction(routeIndex, currentFraction);
        marker.setLngLat([animatedLongitude, animatedLatitude]);
        trainMotionRef.current.set(train.id, {
          currentFraction,
          fromFraction: routeSegment.fromFraction,
          toFraction: routeSegment.toFraction,
          speedKmh: train.speedKmh * ESTIMATED_MOTION_SPEED_MULTIPLIER,
          routeIndex,
          pathKey,
          marker,
        });
      } else {
        trainMotionRef.current.delete(train.id);
        marker.setLngLat([train.longitude, train.latitude]);
      }

      const directionLabel = train.direction === "inbound" ? "上り" : "下り";
      styleTrainElement(marker.getElement(), {
        color: appearance.color,
        ring: appearance.ring,
        symbol: appearance.symbol,
        label: `${train.lineName} ${directionLabel} ${train.destination}行 ${appearance.label}`,
        lineColor: train.lineColor,
        direction: train.direction,
        face:
          train.status === "suspended"
            ? "suspended"
            : train.status === "delayed" || train.delayMinutes > 0
              ? "delayed"
              : "normal",
        delayMinutes:
          train.status === "suspended"
            ? 0
            : Math.max(0, Math.round(train.delayMinutes)),
        selected: isSelected,
      });
    }

    // 消えた列車のマーカーを削除
    for (const [id, marker] of markers) {
      if (!seen.has(id)) {
        marker.remove();
        markers.delete(id);
        trainMotionRef.current.delete(id);
      }
    }
  }, [trains, selectedId, now]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!selectedId) {
      focusedTrainIdRef.current = null;
      return;
    }
    if (focusedTrainIdRef.current === selectedId) return;
    const train = trains.find((candidate) => candidate.id === selectedId);
    if (!train) return;
    focusedTrainIdRef.current = selectedId;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.easeTo({
      center: [train.longitude, train.latitude],
      zoom: Math.max(map.getZoom(), 12),
      duration: reducedMotion ? 0 : 500,
    });
  }, [mapReady, selectedId, trains]);

  return (
    <>
      <div
        ref={containerRef}
        className="absolute inset-0 h-full w-full bg-[#e8eaed]"
        aria-label="関東エリアのJR列車位置地図"
        role="application"
      />
      {geolocationMessage && (
        <div className="app-map-top-overlay pointer-events-none absolute inset-x-0 top-[calc(0.75rem+var(--app-header-status-height))] z-30 flex justify-center px-3">
          <div className="app-material w-full max-w-sm rounded-2xl border border-amber-400/60 px-4 py-3 text-sm text-amber-100 shadow-xl" role="status">
            {geolocationMessage}
          </div>
        </div>
      )}
    </>
  );
}

/** 小さな表示でも表情が分かる、丸みのある正面向き電車アイコン。 */
const TRAIN_ICON_SVG = `
<svg viewBox="0 0 32 32" class="h-[36px] w-[36px]" aria-hidden="true">
  <path d="M9 4.5h14c3 0 5 2.2 5 5v12.2c0 3.2-2.5 5.8-5.7 5.8H9.7C6.5 27.5 4 24.9 4 21.7V9.5c0-2.8 2-5 5-5Z"
        fill="none" stroke="#fffdf9" stroke-width="4.5" stroke-linejoin="round"/>
  <path d="M9 4.5h14c3 0 5 2.2 5 5v12.2c0 3.2-2.5 5.8-5.7 5.8H9.7C6.5 27.5 4 24.9 4 21.7V9.5c0-2.8 2-5 5-5Z"
        data-train-body fill="#f68b1e" stroke="#493b38" stroke-width="1.5"/>
  <rect x="7" y="7.5" width="18" height="10" rx="4" fill="#fffaf7" stroke="#493b38" stroke-width="1.2"/>
  <g data-train-face="normal">
    <circle cx="11.5" cy="12.4" r="1.35" fill="#493b38"/>
    <circle cx="20.5" cy="12.4" r="1.35" fill="#493b38"/>
    <path d="M13.2 14.6c.8.9 1.7 1.3 2.8 1.3s2-.4 2.8-1.3"
          fill="none" stroke="#493b38" stroke-width="1.2" stroke-linecap="round"/>
  </g>
  <g data-train-face="delayed" style="display:none">
    <path d="m9.4 11.5 3.5-.9M19.1 10.6l3.5.9"
          fill="none" stroke="#493b38" stroke-width="1.1" stroke-linecap="round"/>
    <circle cx="11.5" cy="13" r="1.15" fill="#493b38"/>
    <circle cx="20.5" cy="13" r="1.15" fill="#493b38"/>
    <path d="M13.2 15.6c.8-.8 1.7-1.2 2.8-1.2s2 .4 2.8 1.2"
          fill="none" stroke="#493b38" stroke-width="1.2" stroke-linecap="round"/>
  </g>
  <g data-train-face="suspended" style="display:none">
    <path d="m9.3 11.5 3.6-.9M19.1 10.6l3.6.9"
          fill="none" stroke="#493b38" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M9.7 12.8c1.1.7 2.3.7 3.5 0M18.8 12.8c1.2.7 2.4.7 3.5 0"
          fill="none" stroke="#493b38" stroke-width="1.15" stroke-linecap="round"/>
    <path d="M13.1 16c.8-.9 1.8-1.3 2.9-1.3s2.1.4 2.9 1.3"
          fill="none" stroke="#493b38" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M11.5 13.4v2.2M20.5 13.4v2.2"
          fill="none" stroke="#38bdf8" stroke-width="1.25" stroke-linecap="round"/>
    <circle cx="11.5" cy="16.1" r=".72" fill="#38bdf8" stroke="#258bb5" stroke-width=".3"/>
    <circle cx="20.5" cy="16.1" r=".72" fill="#38bdf8" stroke="#258bb5" stroke-width=".3"/>
  </g>
  <circle cx="9" cy="21.5" r="2" fill="#ffafc2"/>
  <circle cx="23" cy="21.5" r="2" fill="#ffafc2"/>
  <path d="M12 22.2h8" stroke="#493b38" stroke-width="1.4" stroke-linecap="round"/>
  <path d="m9 27.2-2 2.3M23 27.2l2 2.3" stroke="#493b38" stroke-width="1.7" stroke-linecap="round"/>
</svg>`;

/**
 * 列車マーカーの DOM 要素を生成する(スタイルは styleTrainElement で適用)。
 *
 * 構成:
 *   - 路線カラーで塗られた、表情のある電車アイコン
 *   - 状態記号のバッジ(色に依存せず状態がわかるようにする)
 */
function createTrainElement(): HTMLDivElement {
  const el = document.createElement("div");
  el.tabIndex = 0;
  el.setAttribute("role", "button");
  // タップ領域を十分に確保
  el.className = "train-marker cursor-pointer outline-none";
  el.innerHTML = `
    <div data-pill class="relative flex h-[40px] w-[40px] items-center justify-center transition-transform">
      <span data-delay
            class="pointer-events-none absolute bottom-[calc(100%-1px)] left-1/2 z-10 hidden -translate-x-1/2 items-center justify-center rounded-full border-2 border-white bg-[#e84462] px-2 py-1 text-[11px] font-black leading-none text-white whitespace-nowrap shadow-[0_2px_5px_rgba(0,0,0,0.38)]">
        <span data-delay-text></span>
        <span aria-hidden="true"
              class="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-[5px] rotate-45 border-b-2 border-r-2 border-white bg-[#e84462]"></span>
      </span>
      <span data-icon class="flex shrink-0 items-center">${TRAIN_ICON_SVG}</span>
      <span data-badge
            class="absolute -right-1.5 -top-1.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full border text-[9px] font-bold leading-none"></span>
      <span data-direction
            class="pointer-events-none absolute left-1/2 top-[calc(100%+2px)] -translate-x-1/2 rounded-full border px-1.5 py-0.5 text-[10px] font-black leading-none text-white whitespace-nowrap shadow-md"></span>
    </div>
  `;
  return el;
}

interface TrainStyleArgs {
  color: string;
  ring: string;
  symbol: string;
  label: string;
  lineColor: string;
  direction: TrainLocation["direction"];
  face: "normal" | "delayed" | "suspended";
  delayMinutes: number;
  selected: boolean;
}

const trainStyleCache = new WeakMap<HTMLElement, string>();

function styleTrainElement(el: HTMLElement, args: TrainStyleArgs): void {
  const styleKey = JSON.stringify([
    args.color,
    args.ring,
    args.symbol,
    args.label,
    args.lineColor,
    args.direction,
    args.face,
    args.delayMinutes,
    args.selected,
  ]);
  if (trainStyleCache.get(el) === styleKey) return;

  el.setAttribute(
    "aria-label",
    args.delayMinutes > 0
      ? `${args.label} ${args.delayMinutes}分遅れ`
      : args.label,
  );
  const pill = el.querySelector<HTMLElement>("[data-pill]");
  const trainBody = el.querySelector<SVGElement>("[data-train-body]");
  const faces =
    el.querySelectorAll<SVGGElement>("[data-train-face]");
  const badge = el.querySelector<HTMLElement>("[data-badge]");
  const direction = el.querySelector<HTMLElement>("[data-direction]");
  const delay = el.querySelector<HTMLElement>("[data-delay]");
  const delayText = el.querySelector<HTMLElement>("[data-delay-text]");

  el.style.zIndex = args.selected ? "20" : "";
  el.dataset.selected = args.selected ? "true" : "false";
  if (pill) {
    pill.style.transform = args.selected ? "scale(1.18)" : "scale(1)";
    pill.style.filter = args.selected
      ? "drop-shadow(0 0 4px rgba(255,255,255,0.95)) drop-shadow(0 4px 4px rgba(0,0,0,0.55))"
      : "drop-shadow(0 3px 3px rgba(0,0,0,0.48))";
  }
  if (trainBody) trainBody.style.fill = args.lineColor;
  for (const face of faces) {
    face.style.display =
      face.dataset.trainFace === args.face ? "inline" : "none";
  }
  if (delay && delayText) {
    delay.style.display = args.delayMinutes > 0 ? "flex" : "none";
    delayText.textContent =
      args.delayMinutes > 0 ? `+${args.delayMinutes}分` : "";
  }
  if (direction) {
    const isInbound = args.direction === "inbound";
    direction.textContent = isInbound ? "↑ 上り" : "↓ 下り";
    direction.style.backgroundColor = isInbound ? "#1e3a8a" : "#7c2d12";
    direction.style.borderColor = isInbound ? "#93c5fd" : "#fdba74";
  }
  if (badge) {
    // 通常走行時は余分な三角記号を出さず、注意が必要な状態だけ表示する。
    badge.style.display = args.symbol === "▶" ? "none" : "flex";
    badge.textContent = args.symbol;
    badge.style.backgroundColor = args.ring;
    badge.style.borderColor = args.color;
    badge.style.color = "#ffffff";
  }
  trainStyleCache.set(el, styleKey);
}
