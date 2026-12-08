import { memo, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { FeatureCollection } from "geojson";
import boundaryUrl from "./khon_kaen_boundary.geojson?url";
import {
  RISK_LEVELS,
  type RiskLevelFilter,
  type RiskVillage,
} from "../../data/riskArea";
import MapLayer from "../../assets/layers.png";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

setWorkerUrl(workerUrl);

interface CommandCenterMapProps {
  riskData: RiskVillage[];
  province: string;
  district: string;
  subdistrict: string;
  village: string;
  selectedVillage: RiskVillage | null;
  riskLevelFilter: RiskLevelFilter;
  onRiskLevelFilterChange: (level: RiskLevelFilter) => void;
  zoomKey: string;
  zoomLevel: number;
}

const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY;

console.log("MapTiler Key loaded:", !!MAPTILER_KEY);

const BASEMAPS = {
  Streets: `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}`,
  Satellite: `https://api.maptiler.com/maps/hybrid/style.json?key=${MAPTILER_KEY}`,
};

const RISK_MARKER_COLORS: Record<string, string> = {
  พื้นที่เสี่ยงมาก: "#DC2626",
  พื้นที่เสี่ยงปานกลาง: "#F59E0B",
  พื้นที่เฝ้าระวัง: "#EAB308",
  ไม่มีความเสี่ยง: "#16A34A",
};

const RISK_POPUP_CLASSES: Record<string, string> = {
  พื้นที่เสี่ยงมาก: "high",
  พื้นที่เสี่ยงปานกลาง: "medium",
  พื้นที่เฝ้าระวัง: "watch",
  ไม่มีความเสี่ยง: "none",
};

function getRiskClass(suitability: string): string {
  return RISK_POPUP_CLASSES[suitability] ?? "unknown";
}

function stripLeadingAbbreviation(value: string, abbreviation: string): string {
  const trimmedValue = value.trim();

  return trimmedValue.startsWith(abbreviation)
    ? trimmedValue.slice(abbreviation.length).trimStart()
    : trimmedValue;
}

function createRiskPopupContent(
  village: Pick<
    RiskVillage,
    "suitability" | "village" | "moo" | "subdistrict" | "district" | "province"
  >,
): HTMLDivElement {
  const popupContent = document.createElement("div");
  popupContent.className = "risk-popup-card";

  const status = document.createElement("div");
  status.className = "risk-popup-status";

  const riskClass = getRiskClass(village.suitability);
  const statusDot = document.createElement("span");
  statusDot.className = `risk-popup-dot risk-popup-dot--${riskClass}`;

  const statusLabel = document.createElement("span");
  statusLabel.className = `risk-popup-badge risk-popup-badge--${riskClass}`;
  statusLabel.textContent = village.suitability;
  status.append(statusDot, statusLabel);

  const title = document.createElement("h3");
  title.className = "risk-popup-title";
  const villageName = stripLeadingAbbreviation(village.village, "บ.");
  title.textContent = villageName
    ? `หมู่บ้าน${villageName}`
    : "ไม่ระบุชื่อหมู่บ้าน";

  const villageNumber = document.createElement("p");
  villageNumber.className = "risk-popup-village-number";
  const mooNumber = village.moo.replace(/^ม\.\s*/, "").trim();
  villageNumber.textContent = `หมู่ที่ ${mooNumber || "-"}`;

  const address = document.createElement("p");
  address.className = "risk-popup-address";
  address.textContent = `ตำบล${stripLeadingAbbreviation(village.subdistrict, "ต.")} · อำเภอ${stripLeadingAbbreviation(village.district, "อ.")} · จังหวัด${stripLeadingAbbreviation(village.province, "จังหวัด")}`;

  popupContent.append(status, title, villageNumber, address);

  return popupContent;
}

type BasemapType = keyof typeof BASEMAPS;

type BoundaryFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: {
      type: string;
      coordinates: unknown;
    } | null;
    properties?: Record<string, unknown> | null;
  }>;
};

interface BoundaryFilters {
  province: string;
  district: string;
  subdistrict: string;
  village: string;
}

function normalizeAreaName(value: string): string {
  return value
    .replace(/^(จังหวัด|อำเภอ|ตำบล|หมู่บ้าน|ต\.|อ\.|บ\.|ม\.)\s*/u, "")
    .trim();
}

function getBoundaryForArea(
  data: BoundaryFeatureCollection,
  filters: BoundaryFilters,
): BoundaryFeatureCollection {
  if (!filters.province && !filters.district && !filters.subdistrict) {
    return data;
  }

  const features = data.features.filter((feature) => {
    const properties = feature.properties;
    if (!properties) return false;

    if (
      filters.province &&
      (typeof properties.Prov_TH !== "string" ||
        normalizeAreaName(properties.Prov_TH) !==
          normalizeAreaName(filters.province))
    ) {
      return false;
    }

    if (
      filters.district &&
      (typeof properties.AMPHOE_TH !== "string" ||
        normalizeAreaName(properties.AMPHOE_TH) !==
          normalizeAreaName(filters.district))
    ) {
      return false;
    }

    if (
      filters.subdistrict &&
      (typeof properties.TAMBON_TH !== "string" ||
        normalizeAreaName(properties.TAMBON_TH) !==
          normalizeAreaName(filters.subdistrict))
    ) {
      return false;
    }

    return true;
  });

  return { ...data, features };
}

// Cache GeoJSON เพื่อป้องกันการ Fetch ซ้ำ
let boundaryDataPromise: Promise<BoundaryFeatureCollection> | null = null;

function getRiskLevelVillages(
  data: RiskVillage[] | null,
  level: RiskLevelFilter,
): RiskVillage[] {
  if (!data) return [];
  if (level === "all") return data;

  return data.filter((item) => item.suitability === RISK_LEVELS[level]);
}

function filterRiskData(
  data: RiskVillage[] | null,
  level: RiskLevelFilter,
): FeatureCollection {
  const filteredData = getRiskLevelVillages(data, level);

  return {
    type: "FeatureCollection",
    features: filteredData.map((item) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [item.lng, item.lat],
      },
      properties: {
        suit: item.suitability,
        province: item.province,
        district: item.district,
        subdistrict: item.subdistrict,
        village: item.village,
        moo: item.moo,
      },
    })),
  };
}

function loadBoundaryData(): Promise<BoundaryFeatureCollection> {
  if (!boundaryDataPromise) {
    boundaryDataPromise = fetch(boundaryUrl)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        return response.json();
      })
      .then((data: BoundaryFeatureCollection) => {
        if (
          data.type !== "FeatureCollection" ||
          !Array.isArray(data.features)
        ) {
          throw new Error("Invalid Boundary GeoJSON");
        }

        return data;
      })
      .catch((error) => {
        boundaryDataPromise = null;
        throw error;
      });
  }

  return boundaryDataPromise;
}

// คำนวณขอบเขตจากพิกัด GeoJSON
function getGeoJSONBounds(
  data: BoundaryFeatureCollection,
): maplibregl.LngLatBoundsLike | null {
  const bounds: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];

  function collectCoordinates(value: unknown): void {
    if (!Array.isArray(value)) return;

    if (typeof value[0] === "number" && typeof value[1] === "number") {
      const lng = value[0];
      const lat = value[1];

      bounds[0] = Math.min(bounds[0], lng);
      bounds[1] = Math.min(bounds[1], lat);
      bounds[2] = Math.max(bounds[2], lng);
      bounds[3] = Math.max(bounds[3], lat);

      return;
    }

    value.forEach(collectCoordinates);
  }

  data.features.forEach((feature) => {
    if (feature.geometry) {
      collectCoordinates(feature.geometry.coordinates);
    }
  });

  if (!Number.isFinite(bounds[0])) return null;

  return [
    [bounds[0], bounds[1]],
    [bounds[2], bounds[3]],
  ];
}

// คำนวณ Bounds จากข้อมูลพื้นที่เสี่ยง
function getRiskDataBounds(
  data: RiskVillage[] | null,
): maplibregl.LngLatBoundsLike | null {
  if (!data || data.length === 0) return null;

  const bounds: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];

  data.forEach((item) => {
    const lng = item.lng;
    const lat = item.lat;

    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

    bounds[0] = Math.min(bounds[0], lng);
    bounds[1] = Math.min(bounds[1], lat);
    bounds[2] = Math.max(bounds[2], lng);
    bounds[3] = Math.max(bounds[3], lat);
  });

  if (!Number.isFinite(bounds[0])) return null;

  const minPadding = 0.005;

  if (bounds[2] - bounds[0] < minPadding) {
    const center = (bounds[0] + bounds[2]) / 2;
    bounds[0] = center - minPadding / 2;
    bounds[2] = center + minPadding / 2;
  }

  if (bounds[3] - bounds[1] < minPadding) {
    const center = (bounds[1] + bounds[3]) / 2;
    bounds[1] = center - minPadding / 2;
    bounds[3] = center + minPadding / 2;
  }

  return [
    [bounds[0], bounds[1]],
    [bounds[2], bounds[3]],
  ];
}

// Command Center Map
function CommandCenterMap({
  riskData,
  province,
  district,
  subdistrict,
  village,
  selectedVillage,
  riskLevelFilter,
  onRiskLevelFilterChange,
  zoomKey,
  zoomLevel,
}: CommandCenterMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const selectedMarkerRef = useRef<maplibregl.Marker | null>(null);
  const activeRiskPopupRef = useRef<maplibregl.Popup | null>(null);
  const styleReadyRef = useRef(false);
  const boundaryDataRef = useRef<BoundaryFeatureCollection | null>(null);

  const [showBasemapMenu, setShowBasemapMenu] = useState(false);
  const [basemap, setBasemap] = useState<BasemapType>("Satellite");

  const riskDataRef = useRef<RiskVillage[] | null>(riskData);
  const riskLevelFilterRef = useRef<RiskLevelFilter>(riskLevelFilter);
  const boundaryFiltersRef = useRef<BoundaryFilters>({
    province,
    district,
    subdistrict,
    village,
  });

  useEffect(() => {
    riskLevelFilterRef.current = riskLevelFilter;
  }, [riskLevelFilter]);

  useEffect(() => {
    riskDataRef.current = riskData;
  }, [riskData]);

  useEffect(() => {
    boundaryFiltersRef.current = { province, district, subdistrict, village };
  }, [district, province, subdistrict, village]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateBoundary = () => {
      const boundaryData = boundaryDataRef.current;
      const source = map.getSource("command-khon-kaen-boundary") as
        | maplibregl.GeoJSONSource
        | undefined;

      if (
        mapRef.current !== map ||
        !styleReadyRef.current ||
        !boundaryData ||
        !source
      ) {
        return;
      }

      source.setData(
        getBoundaryForArea(
          boundaryData,
          boundaryFiltersRef.current,
        ) as unknown as FeatureCollection,
      );
    };

    if (styleReadyRef.current) {
      updateBoundary();
    } else {
      map.once("style.load", updateBoundary);
    }

    return () => {
      map.off("style.load", updateBoundary);
    };
  }, [district, province, subdistrict, village]);

  useEffect(() => {
    const map = mapRef.current;

    if (!selectedVillage) {
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      return;
    }

    if (
      !map ||
      !Number.isFinite(selectedVillage.lng) ||
      !Number.isFinite(selectedVillage.lat)
    ) {
      return;
    }

    const focusSelectedVillage = () => {
      if (mapRef.current !== map) return;

      activeRiskPopupRef.current?.remove();
      activeRiskPopupRef.current = null;
      selectedMarkerRef.current?.remove();

      const marker = new maplibregl.Marker({
        color: RISK_MARKER_COLORS[selectedVillage.suitability] ?? "#2563EB",
        scale: 1.15,
      })
        .setLngLat([selectedVillage.lng, selectedVillage.lat])
        .setPopup(
          new maplibregl.Popup({
            offset: 28,
            closeButton: true,
            focusAfterOpen: false,
            className: "risk-location-popup",
            maxWidth: "min(360px, calc(100vw - 48px))",
          }).setDOMContent(createRiskPopupContent(selectedVillage)),
        )
        .addTo(map);

      selectedMarkerRef.current = marker;
      marker.togglePopup();

      map.flyTo({
        center: [selectedVillage.lng, selectedVillage.lat],
        zoom: 15,
        duration: 900,
      });
    };

    if (styleReadyRef.current) {
      focusSelectedVillage();
    } else {
      map.once("style.load", focusSelectedVillage);
    }

    return () => {
      map.off("style.load", focusSelectedVillage);
    };
  }, [selectedVillage]);

  // Zoom ไปยังพื้นที่ที่ผู้ใช้เลือก
  useEffect(() => {
    const map = mapRef.current;
    const data = riskDataRef.current;

    if (!map || !data || !map.isStyleLoaded()) return;
    if (data.length === 0) return;

    const bounds = getRiskDataBounds(data);

    if (!bounds) return;

    map.fitBounds(bounds, {
      padding: 70,
      maxZoom: zoomLevel,
      duration: 1000,
    });
  }, [zoomKey, zoomLevel]);

  // สร้างแผนที่
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    console.log("Initializing Command Center Map");

    const map = new maplibregl.Map({
      container,
      style: BASEMAPS.Satellite,
      center: [102.839, 16.441],
      zoom: 12,
      attributionControl: {
        compact: true,
      },
    });

    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(new maplibregl.FullscreenControl(), "top-right");

    map.on("error", (event) => {
      console.error("MapLibre Error:", event.error);
    });

    let boundaryData: BoundaryFeatureCollection | null = null;
    let hasFittedBounds = false;
    let boundaryLayersAdded = false;
    let riskLayerEventsRegistered = false;

    const handleRiskPointClick = (event: maplibregl.MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const properties = feature?.properties;
      if (!properties || typeof properties.suit !== "string") return;

      const popupVillage = {
        suitability: properties.suit,
        village:
          typeof properties.village === "string" ? properties.village : "",
        moo: typeof properties.moo === "string" ? properties.moo : "",
        subdistrict:
          typeof properties.subdistrict === "string"
            ? properties.subdistrict
            : "",
        district:
          typeof properties.district === "string" ? properties.district : "",
        province:
          typeof properties.province === "string" ? properties.province : "",
      };

      activeRiskPopupRef.current?.remove();
      const popup = new maplibregl.Popup({
        offset: 12,
        closeButton: true,
        focusAfterOpen: false,
        className: "risk-location-popup",
        maxWidth: "min(360px, calc(100vw - 48px))",
      })
        .setLngLat(event.lngLat)
        .setDOMContent(createRiskPopupContent(popupVillage))
        .addTo(map);

      activeRiskPopupRef.current = popup;
      popup.on("close", () => {
        if (activeRiskPopupRef.current === popup) {
          activeRiskPopupRef.current = null;
        }
      });
    };

    const handleRiskPointMouseEnter = () => {
      map.getCanvas().style.cursor = "pointer";
    };

    const handleRiskPointMouseLeave = () => {
      map.getCanvas().style.cursor = "";
    };

    // เพิ่ม Boundary ให้กับ Style ปัจจุบัน
    const addBoundaryLayer = () => {
      if (!boundaryData || !styleReadyRef.current || boundaryLayersAdded) {
        return;
      }

      console.log("Adding Khon Kaen boundary...");

      try {
        const filteredBoundary = getBoundaryForArea(
          boundaryData,
          boundaryFiltersRef.current,
        );

        // 1. GeoJSON Source
        if (!map.getSource("command-khon-kaen-boundary")) {
          map.addSource("command-khon-kaen-boundary", {
            type: "geojson",
            data: filteredBoundary as unknown as FeatureCollection,
            maxzoom: 10,
            tolerance: 0.75,
            buffer: 64,
          });

          console.log("Boundary source created");
        } else {
          const source = map.getSource("command-khon-kaen-boundary") as
            | maplibregl.GeoJSONSource
            | undefined;
          source?.setData(filteredBoundary as unknown as FeatureCollection);
        }

        // 2. พื้นที่ตำบล
        if (!map.getLayer("command-khon-kaen-fill")) {
          map.addLayer({
            id: "command-khon-kaen-fill",
            type: "fill",
            source: "command-khon-kaen-boundary",
            paint: {
              "fill-color": "#A855F7",
              "fill-opacity": 0.08,
            },
          });

          console.log("Boundary fill layer created");
        }

        // 3. เส้นแบ่งตำบล
        if (!map.getLayer("command-khon-kaen-line")) {
          map.addLayer({
            id: "command-khon-kaen-line",
            type: "line",
            source: "command-khon-kaen-boundary",
            paint: {
              "line-color": "#FF2400",
              "line-width": 3,
              "line-opacity": 1,
            },
          });

          console.log("Boundary line layer created");
        }

        boundaryLayersAdded = true;

        // 4. ซูมไปยังพื้นที่จังหวัดครั้งแรก
        if (!hasFittedBounds) {
          const bounds = getGeoJSONBounds(filteredBoundary);

          if (bounds) {
            map.fitBounds(bounds, {
              padding: 45,
              maxZoom: 10,
              duration: 800,
            });

            hasFittedBounds = true;

            console.log("Fitted to Khon Kaen boundary");
          }
        }

        console.log("Boundary source and layers are ready");

        map.once("idle", () => {
          const renderedFeatures = map.queryRenderedFeatures({
            layers: ["command-khon-kaen-fill", "command-khon-kaen-line"],
          });

          console.log("Rendered boundary features:", renderedFeatures.length);
        });
      } catch (error) {
        console.error("Adding boundary layer failed:", error);
      }
    };

    // เพิ่มจุดพื้นที่เสี่ยงภัยแล้งและ Cluster
    const addRiskAreaLayer = () => {
      if (!styleReadyRef.current) return;

      try {
        const sourceId = "command-risk-area-source";

        const currentRiskData = filterRiskData(
          riskDataRef.current,
          riskLevelFilterRef.current,
        );

        // สร้าง GeoJSON Source
        if (!map.getSource(sourceId)) {
          map.addSource(sourceId, {
            type: "geojson",
            data: currentRiskData ?? {
              type: "FeatureCollection",
              features: [],
            },
            cluster: true,
            clusterMaxZoom: 10,
            clusterRadius: 50,

            // นับจำนวนพื้นที่ในแต่ละระดับความเสี่ยง
            clusterProperties: {
              highRisk: [
                "+",
                ["case", ["==", ["get", "suit"], "พื้นที่เสี่ยงมาก"], 1, 0],
              ],
              mediumRisk: [
                "+",
                ["case", ["==", ["get", "suit"], "พื้นที่เสี่ยงปานกลาง"], 1, 0],
              ],
              watchAreas: [
                "+",
                ["case", ["==", ["get", "suit"], "พื้นที่เฝ้าระวัง"], 1, 0],
              ],
              noRisk: [
                "+",
                ["case", ["==", ["get", "suit"], "ไม่มีความเสี่ยง"], 1, 0],
              ],
            },
          });

          console.log("Risk area source created");
        } else if (currentRiskData) {
          const source = map.getSource(sourceId) as maplibregl.GeoJSONSource;

          source.setData(currentRiskData);
        }

        // 1. Cluster วงกลม แสดงสีตามระดับความเสี่ยงหลัก
        if (!map.getLayer("command-risk-clusters")) {
          map.addLayer({
            id: "command-risk-clusters",
            type: "circle",
            source: sourceId,
            filter: ["has", "point_count"],

            paint: {
              // สีตามระดับความเสี่ยงที่รุนแรงที่สุดใน Cluster
              "circle-color": [
                "case",
                [">", ["get", "highRisk"], 0],
                "#DC2626",

                [">", ["get", "mediumRisk"], 0],
                "#F59E0B",

                [">", ["get", "watchAreas"], 0],
                "#EAB308",

                [">", ["get", "noRisk"], 0],
                "#16A34A",

                "#94A3B8",
              ],

              // ขนาด Cluster (หน่วยเป็น px)
              "circle-radius": [
                "step",
                ["get", "point_count"],
                12, //Cluster ที่มีน้อยกว่า 50 จุด มีขนาด 12 px
                50, //เมื่อมีตั้งแต่ 50 จุดขึ้นไป
                14, //ขนาดเปลี่ยนเป็น 14 px
                200, //เมื่อมีตั้งแต่ 200 จุดขึ้นไป
                22, //ขนาดเปลี่ยนเป็น 22 px
              ],

              "circle-stroke-color": "#FFFFFF",
              "circle-stroke-width": 1.5,
              "circle-opacity": 0.9,
            },
          });
        }

        // 2. ตัวเลขจำนวนจุดใน Cluster
        if (!map.getLayer("command-risk-cluster-count")) {
          map.addLayer({
            id: "command-risk-cluster-count",
            type: "symbol",
            source: sourceId,
            filter: ["has", "point_count"],

            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": ["Open Sans Bold"],
              "text-size": 12,
              "text-allow-overlap": true,
              "text-ignore-placement": true,
            },

            paint: {
              "text-color": "#FFFFFF",
            },
          });
        }

        // 3. จุดเดี่ยวที่ไม่ถูกรวมกลุ่ม
        if (!map.getLayer("command-risk-unclustered")) {
          map.addLayer({
            id: "command-risk-unclustered",
            type: "circle",
            source: sourceId,
            filter: ["!", ["has", "point_count"]],

            paint: {
              "circle-radius": [
                "interpolate",
                ["linear"],
                ["zoom"],
                6,
                3,
                9,
                6,
                12,
                9,
              ],

              "circle-color": [
                "match",
                ["get", "suit"],
                "พื้นที่เสี่ยงมาก",
                "#DC2626",
                "พื้นที่เสี่ยงปานกลาง",
                "#F59E0B",
                "พื้นที่เฝ้าระวัง",
                "#EAB308",
                "ไม่มีความเสี่ยง",
                "#16A34A",
                "#94A3B8",
              ],

              "circle-stroke-color": "#FFFFFF",
              "circle-stroke-width": 1.5,
              "circle-opacity": 0.9,
            },
          });
        }

        if (!riskLayerEventsRegistered) {
          map.on("click", "command-risk-unclustered", handleRiskPointClick);
          map.on(
            "mouseenter",
            "command-risk-unclustered",
            handleRiskPointMouseEnter,
          );
          map.on(
            "mouseleave",
            "command-risk-unclustered",
            handleRiskPointMouseLeave,
          );
          riskLayerEventsRegistered = true;
        }
      } catch (error) {
        console.error("Adding risk area layer failed:", error);
      }
    };

    // เมื่อ Style โหลดเสร็จ
    const handleStyleLoad = () => {
      styleReadyRef.current = true;
      boundaryLayersAdded = false;

      console.log("Map style loaded:", basemap);

      if (boundaryData) {
        addBoundaryLayer();
        addRiskAreaLayer();
      }
    };

    map.on("styledataloading", () => {
      styleReadyRef.current = false;
    });
    map.on("style.load", handleStyleLoad);

    // โหลด GeoJSON ผ่าน Cache
    console.log("Boundary URL:", boundaryUrl);

    loadBoundaryData()
      .then((data) => {
        boundaryData = data;
        boundaryDataRef.current = data;

        console.log("Khon Kaen boundary features:", data.features.length);

        addBoundaryLayer();
        addRiskAreaLayer();
      })
      .catch((error) => {
        console.error("Boundary loading failed:", error);
      });

    // ปรับขนาดแผนที่เมื่อ Container เปลี่ยนขนาด
    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });

    resizeObserver.observe(container);

    // Cleanup
    return () => {
      resizeObserver.disconnect();

      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      activeRiskPopupRef.current?.remove();
      activeRiskPopupRef.current = null;
      styleReadyRef.current = false;

      map.remove();
      mapRef.current = null;

      console.log("Command Center Map removed");
    };
  }, []);

  // อัปเดตจุดและกรอบแผนที่ตามระดับความเสี่ยงที่เลือก
  useEffect(() => {
    const map = mapRef.current;

    if (!map) return;

    const updateRiskSelection = () => {
      if (mapRef.current !== map || !styleReadyRef.current) return;

      const source = map.getSource("command-risk-area-source") as
        | maplibregl.GeoJSONSource
        | undefined;

      if (source) {
        source.setData(filterRiskData(riskData, riskLevelFilter));
      }

      const selectedRiskData = getRiskLevelVillages(riskData, riskLevelFilter);
      const bounds =
        getRiskDataBounds(selectedRiskData) ?? getRiskDataBounds(riskData);

      if (bounds) {
        map.fitBounds(bounds, {
          padding: 70,
          maxZoom: zoomLevel,
          duration: 900,
        });
      }
    };

    if (styleReadyRef.current) {
      updateRiskSelection();
    } else {
      map.once("style.load", updateRiskSelection);
    }

    return () => {
      map.off("style.load", updateRiskSelection);
    };
  }, [riskData, riskLevelFilter, zoomLevel]);

  // เปลี่ยน Basemap
  const changeBasemap = (type: BasemapType) => {
    if (type === basemap) return;

    setBasemap(type);

    mapRef.current?.setStyle(BASEMAPS[type]);
  };

  return (
    <div className="relative w-full h-[500px]">
      <div ref={mapContainerRef} className="w-full h-full rounded-lg" />

      {/* Basemap Switcher */}

      {/* Map Controls */}
      <div className="absolute top-[10px] left-3 z-20 flex items-start gap-2">
        {/* Basemap Switcher */}
        <div className="relative">
          <button
            onClick={() => setShowBasemapMenu(!showBasemapMenu)}
            className="
        bg-white
        p-2
        rounded-lg
        shadow-lg
        hover:bg-gray-100
        transition
      "
            title="เปลี่ยนแผนที่"
          >
            <img src={MapLayer} className="w-6 h-6" alt="Map layers" />
          </button>

          {showBasemapMenu && (
            <div
              className="
        absolute
        left-0
        top-12
        bg-white
        rounded-lg
        p-4
        w-32
        shadow-lg
      "
            >
              <label className="flex items-center gap-2 mb-2 cursor-pointer text-sm text-[#263B50]">
                <input
                  type="radio"
                  name="basemap"
                  value="Satellite"
                  checked={basemap === "Satellite"}
                  onChange={() => changeBasemap("Satellite")}
                />
                <span>ดาวเทียม</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-sm text-[#263B50]">
                <input
                  type="radio"
                  name="basemap"
                  value="Streets"
                  checked={basemap === "Streets"}
                  onChange={() => changeBasemap("Streets")}
                />
                <span>ถนน</span>
              </label>
            </div>
          )}
        </div>

        {/* Risk Level Filter */}
        <select
          value={riskLevelFilter}
          onChange={(event) =>
            onRiskLevelFilterChange(event.target.value as RiskLevelFilter)
          }
          className="
      h-10
      min-w-[175px]
      px-3
      bg-white
      border
      border-gray-200
      rounded-lg
      shadow-lg
      text-sm
      text-[#263B50]
      outline-none
      focus:border-blue-400
      cursor-pointer
    "
        >
          <option value="all">ทุกระดับความเสี่ยง</option>
          <option value="high">🔴 เสี่ยงมาก</option>
          <option value="medium">🟠 เสี่ยงปานกลาง</option>
          <option value="watch">🟡 พื้นที่เฝ้าระวัง</option>
          <option value="none">🟢 ไม่มีความเสี่ยง</option>
        </select>
      </div>
    </div>
  );
}

export default memo(CommandCenterMap);
