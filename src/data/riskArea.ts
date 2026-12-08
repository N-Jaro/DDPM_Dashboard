import riskArea from "../data/risk_area.geojson?raw";

export interface RiskVillage {
  province: string;
  district: string;
  subdistrict: string;
  subdistrictCode: string;
  village: string;
  moo: string;
  suitability: string;
  lat: number;
  lng: number;
}

export type RiskLevelFilter = "all" | "high" | "medium" | "watch" | "none";

export const RISK_LEVELS: Record<Exclude<RiskLevelFilter, "all">, string> = {
  high: "พื้นที่เสี่ยงมาก",
  medium: "พื้นที่เสี่ยงปานกลาง",
  watch: "พื้นที่เฝ้าระวัง",
  none: "ไม่มีความเสี่ยง",
};

const features = (
  JSON.parse(riskArea) as {
    features: Array<{
      properties: {
        pname: string;
        AMPHOE_TH: string;
        adm3_th: string;
        adm3_pcode: string;
        name_b: string;
        moo_no: string;
        suit: string;
        lat: number;
        long: number;
      };
    }>;
  }
).features;

export const riskVillages: RiskVillage[] = features.map((feature) => ({
  province: feature.properties.pname,
  district: feature.properties.AMPHOE_TH,
  subdistrict: feature.properties.adm3_th,
  subdistrictCode: feature.properties.adm3_pcode,
  village: feature.properties.name_b,
  moo: feature.properties.moo_no,
  suitability: feature.properties.suit,
  lat: feature.properties.lat,
  lng: feature.properties.long,
}));

export const provinces = [
  ...new Set(riskVillages.map((item) => item.province)),
];

export const districts = [
  ...new Set(riskVillages.map((item) => item.district)),
].sort();

export const getSubdistricts = (district: string) =>
  [
    ...new Set(
      riskVillages
        .filter((item) => item.district === district)
        .map((item) => item.subdistrict),
    ),
  ].sort();

export const getVillages = (district: string, subdistrict: string) =>
  riskVillages.filter(
    (item) => item.district === district && item.subdistrict === subdistrict,
  );
export { riskArea };

