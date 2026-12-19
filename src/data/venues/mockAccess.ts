import { estimateWalkingMinutes } from "@/lib/venues/access";
import type { Venue, VenueAccessResponse, VenueServiceStatus } from "@/types/venue";

const MOCK_OPERATORS = {
  "JR-East": "JR東日本",
  TokyoMetro: "東京メトロ",
  Toei: "都営地下鉄",
  Tokyu: "東急電鉄",
  Tobu: "東武鉄道",
  YokohamaMunicipal: "横浜市営地下鉄",
  MIR: "つくばエクスプレス",
  SaitamaRailway: "埼玉高速鉄道",
} as const;

type MockStation = readonly [
  name: string,
  operator: keyof typeof MOCK_OPERATORS,
  distanceMeters: number,
  routes: readonly (readonly [name: string, status: VenueServiceStatus])[],
];

// 実在の駅名を使った表示例。直線距離と運行状況はデモ用の値。
const stationsByVenue: Record<string, readonly MockStation[]> = {
  "tokyo-national-stadium": [
    ["国立競技場", "Toei", 350, [["大江戸線", "normal"]]],
    ["千駄ケ谷", "JR-East", 500, [["中央・総武線各駅停車", "delayed"]]],
    ["外苑前", "TokyoMetro", 700, [["銀座線", "normal"]]],
    ["信濃町", "JR-East", 800, [["中央・総武線各駅停車", "delayed"]]],
  ],
  "komazawa-athletic-stadium": [
    ["駒沢大学", "Tokyu", 1000, [["田園都市線", "normal"]]],
    ["桜新町", "Tokyu", 1700, [["田園都市線", "normal"]]],
  ],
  "ajinomoto-field-nishigaoka": [
    ["本蓮沼", "Toei", 550, [["三田線", "normal"]]],
    ["板橋本町", "Toei", 850, [["三田線", "normal"]]],
    ["赤羽", "JR-East", 1500, [["埼京線", "delayed"], ["京浜東北線", "normal"]]],
  ],
  "todoroki-stadium": [
    ["新丸子", "Tokyu", 1000, [["東横線", "normal"], ["目黒線", "unknown"]]],
    ["武蔵中原", "JR-East", 1100, [["南武線", "normal"]]],
    ["武蔵小杉", "Tokyu", 1300, [["東横線", "normal"], ["目黒線", "unknown"]]],
  ],
  "nippatsu-mitsuzawa": [
    ["三ツ沢上町", "YokohamaMunicipal", 500, [["ブルーライン", "normal"]]],
    ["三ツ沢下町", "YokohamaMunicipal", 1000, [["ブルーライン", "normal"]]],
    ["横浜", "JR-East", 1500, [["東海道線", "delayed"], ["京浜東北・根岸線", "normal"]]],
  ],
  "saitama-stadium-2002": [
    ["浦和美園", "SaitamaRailway", 1200, [["埼玉スタジアム線", "normal"]]],
  ],
  "nack5-stadium-omiya": [
    ["大宮公園", "Tobu", 600, [["東武アーバンパークライン", "normal"]]],
    ["北大宮", "Tobu", 700, [["東武アーバンパークライン", "normal"]]],
    ["大宮", "JR-East", 1300, [["京浜東北線", "normal"], ["埼京線", "suspended"]]],
  ],
  "fukuda-denshi-arena": [
    ["蘇我", "JR-East", 650, [["京葉線", "normal"], ["内房線", "normal"], ["外房線", "normal"]]],
    ["浜野", "JR-East", 1900, [["内房線", "normal"]]],
  ],
  "kashiwanoha-stadium": [
    ["柏の葉キャンパス", "MIR", 1400, [["つくばエクスプレス", "normal"]]],
    ["柏たなか", "MIR", 1950, [["つくばエクスプレス", "normal"]]],
  ],
};

export function mockVenueAccess(venue: Venue, warnings: string[] = []): VenueAccessResponse {
  return {
    venue,
    source: "mock",
    notice: "現在モックデータを表示しています。駅の距離や運行状況は表示例です。",
    warnings,
    fetchedAt: null,
    stations: (stationsByVenue[venue.id] ?? []).map(([name, operator, distanceMeters, routes]) => ({
      id: `mock:${operator}:${name}`,
      name,
      operatorId: `odpt.Operator:${operator}`,
      operatorName: MOCK_OPERATORS[operator],
      distanceMeters,
      walkingMinutes: estimateWalkingMinutes(distanceMeters),
      routes: routes.map(([name, status]) => ({
        id: `mock:${operator}:${name}`,
        name,
        status,
        timetable: { status: "unavailable", reason: "モック表示中のため、実際の駅時刻表を利用できません。" },
      })),
    })),
  };
}
