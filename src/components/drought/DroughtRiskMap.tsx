import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { FeatureCollection, Point } from "geojson";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import MapLayer from "../../assets/layers.png";
import {
  normalizeResourceStatus,
  resourceCategory,
} from "../../data/droughtConfig";
import type {
  ResourceItem,
  VillageRiskLevel,
  VillageRiskPoint,
} from "../../types/DroughtDashboard";
import { BASEMAPS, type BasemapType } from "../map/mapBasemaps";
import { loadProvinceBoundary } from "../map/mapBoundary";

setWorkerUrl(workerUrl);

const RISK_SOURCE_ID = "drought-risk-points";
const BOUNDARY_SOURCE_ID = "drought-province-boundary";
const BOUNDARY_FILL_LAYER_ID = "drought-province-boundary-fill";
const BOUNDARY_LINE_LAYER_ID = "drought-province-boundary-line";
const RISK_CLUSTER_LAYER_ID = "drought-risk-clusters";
const RISK_CLUSTER_COUNT_LAYER_ID = "drought-risk-cluster-count";
const RISK_POINT_LAYER_ID = "drought-risk-point";
const RISK_COLORS: Record<VillageRiskLevel, string> = {
  พื้นที่เสี่ยงมาก: "#D92D20",
  พื้นที่เสี่ยงปานกลาง: "#E8761A",
  พื้นที่เฝ้าระวัง: "#D4A017",
  ไม่มีความเสี่ยง: "#2E9E5F",
};

interface MapAreaSelection {
  districtName: string;
  subdistrictName?: string;
}

interface RiskFeatureProperties {
  id: string;
  risk: VillageRiskLevel;
  districtName: string;
  subdistrictName: string;
  villageName: string;
  villageNo: string;
}

interface DroughtRiskMapProps {
  points: VillageRiskPoint[];
  selectedId?: string;
  riskFilter: "ทั้งหมด" | VillageRiskLevel;
  onRiskFilterChange: (risk: "ทั้งหมด" | VillageRiskLevel) => void;
  onSelect: (
    id: string,
    area: MapAreaSelection,
    isCluster: boolean,
  ) => void;
  resources: ResourceItem[];
}

interface LocatedReadyResource extends ResourceItem {
  category: "รถน้ำ" | "เครื่องสูบ";
  latitude: number;
  longitude: number;
}

function getRiskGeoJSON(
  points: VillageRiskPoint[],
): FeatureCollection<Point, RiskFeatureProperties> {
  return {
    type: "FeatureCollection",
    features: points
      .filter(
        (point) =>
          Number.isFinite(point.longitude) && Number.isFinite(point.latitude),
      )
      .map((point) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [point.longitude, point.latitude],
        },
        properties: {
          id: point.id,
          risk: point.risk,
          districtName: point.districtName,
          subdistrictName: point.subdistrictName,
          villageName: point.villageName,
          villageNo: point.villageNo,
        },
      })),
  };
}

function getLocatedReadyResources(
  resources: ResourceItem[],
): LocatedReadyResource[] {
  const located: LocatedReadyResource[] = [];
  for (const resource of resources) {
    const category = resourceCategory(resource.kind);
    const latitude = resource.latitude;
    const longitude = resource.longitude;
    if (
      normalizeResourceStatus(resource.status) !== "พร้อมใช้" ||
      (category !== "รถน้ำ" && category !== "เครื่องสูบ") ||
      typeof latitude !== "number" ||
      typeof longitude !== "number" ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      continue;
    }

    located.push({ ...resource, category, latitude, longitude });
  }
  return located;
}

function createResourceMarkerElement(
  resource: LocatedReadyResource,
): HTMLDivElement {
  const isTruck = resource.category === "รถน้ำ";
  const element = document.createElement("div");
  element.className = `drought-resource-map-marker ${isTruck ? "is-truck" : "is-pump"}`;
  element.setAttribute("role", "img");
  element.setAttribute(
    "aria-label",
    `${isTruck ? "รถบรรทุกน้ำ" : "เครื่องสูบน้ำ"} · ${resource.name} · ${resource.areaName}`,
  );
  element.title = `${resource.name} · ${resource.areaName}`;
  element.innerHTML = isTruck
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 6.5h11v10h-11zM13.5 10h4.2l3.8 3.8v2.7h-8z"/><path d="M16 10v4h5.5"/><circle cx="6.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h12v9H4zM7 9V6h6v3M16 11h2.5l2 2v5H16"/><path d="M7 12h6M9 15h3"/><circle cx="7" cy="19" r="1.5"/><circle cx="17.5" cy="19" r="1.5"/></svg>';
  return element;
}

function getRiskBounds(
  points: VillageRiskPoint[],
): maplibregl.LngLatBoundsLike | null {
  const located = points.filter(
    (point) =>
      Number.isFinite(point.longitude) && Number.isFinite(point.latitude),
  );
  if (located.length === 0) return null;

  const bounds: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];
  located.forEach((point) => {
    bounds[0] = Math.min(bounds[0], point.longitude);
    bounds[1] = Math.min(bounds[1], point.latitude);
    bounds[2] = Math.max(bounds[2], point.longitude);
    bounds[3] = Math.max(bounds[3], point.latitude);
  });

  if (bounds[0] === bounds[2]) {
    bounds[0] -= 0.005;
    bounds[2] += 0.005;
  }
  if (bounds[1] === bounds[3]) {
    bounds[1] -= 0.005;
    bounds[3] += 0.005;
  }
  return [
    [bounds[0], bounds[1]],
    [bounds[2], bounds[3]],
  ];
}

function DroughtRiskMap({
  points,
  selectedId,
  riskFilter,
  onRiskFilterChange,
  onSelect,
  resources,
}: DroughtRiskMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const resourceMarkersRef = useRef<maplibregl.Marker[]>([]);
  const styleReadyRef = useRef(false);
  const boundaryDataRef = useRef<FeatureCollection | null>(null);
  const pointsRef = useRef(points);
  const onSelectRef = useRef(onSelect);
  const selectedIdRef = useRef(selectedId);
  const [basemap, setBasemap] = useState<BasemapType>("Satellite");
  const [showBasemapMenu, setShowBasemapMenu] = useState(false);
  const [showReadyResources, setShowReadyResources] = useState(false);
  const [isMapReady, setIsMapReady] = useState(false);
  const riskData = useMemo(() => getRiskGeoJSON(points), [points]);
  const mapResources = useMemo(
    () => getLocatedReadyResources(resources),
    [resources],
  );
  const readyResources = useMemo(
    () =>
      resources.filter(
        (resource) =>
          normalizeResourceStatus(resource.status) === "พร้อมใช้" &&
          ["เครื่องสูบ", "รถน้ำ"].includes(resourceCategory(resource.kind)),
      ),
    [resources],
  );
  const readyTruckCount = readyResources.filter(
    (resource) => resourceCategory(resource.kind) === "รถน้ำ",
  ).length;
  const readyPumpCount = readyResources.filter(
    (resource) => resourceCategory(resource.kind) === "เครื่องสูบ",
  ).length;

  useEffect(() => {
    pointsRef.current = points;
    onSelectRef.current = onSelect;
    selectedIdRef.current = selectedId;
  }, [onSelect, points, selectedId]);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: BASEMAPS.Satellite,
      center: [102.839, 16.441],
      zoom: 8,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(new maplibregl.FullscreenControl(), "top-right");
    map.on("error", (event) => {
      console.error("Water situation map error:", event.error);
    });

    const handleClusterClick = (event: maplibregl.MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      if (!feature || typeof clusterId !== "number") return;
      if (feature.geometry.type !== "Point") return;
      const clusterCenter: [number, number] = [
        feature.geometry.coordinates[0],
        feature.geometry.coordinates[1],
      ];
      const source = map.getSource(RISK_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!source) return;

      source
        .getClusterExpansionZoom(clusterId)
        .then((zoom) => {
          map.easeTo({
            center: clusterCenter,
            zoom,
          });
        })
        .catch((error: unknown) => {
          console.error("Could not expand water situation map cluster:", error);
        });

      source
        .getClusterLeaves(
          clusterId,
          Number(feature.properties?.point_count) || 1,
          0,
        )
        .then((leaves) => {
          const firstId = leaves[0]?.properties?.id;
          if (typeof firstId !== "string") return;
          const firstPoint = pointsRef.current.find(
            (point) => point.id === firstId,
          );
          if (!firstPoint) return;
          const sameDistrict = leaves.every(
            (leaf) =>
              leaf.properties?.districtName === firstPoint.districtName,
          );
          const sameSubdistrict = leaves.every(
            (leaf) =>
              leaf.properties?.subdistrictName === firstPoint.subdistrictName,
          );
          onSelectRef.current(
            firstPoint.id,
            {
              districtName: firstPoint.districtName,
              ...(sameDistrict && sameSubdistrict
                ? { subdistrictName: firstPoint.subdistrictName }
                : {}),
            },
            true,
          );
        })
        .catch((error: unknown) => {
          console.error("Could not read water situation cluster points:", error);
        });
    };

    const handlePointClick = (event: maplibregl.MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id !== "string") return;
      const point = pointsRef.current.find((item) => item.id === id);
      if (!point) return;
      onSelectRef.current(
        point.id,
        {
          districtName: point.districtName,
          subdistrictName: point.subdistrictName,
        },
        false,
      );
    };

    const setPointerCursor = () => {
      map.getCanvas().style.cursor = "pointer";
    };
    const clearPointerCursor = () => {
      map.getCanvas().style.cursor = "";
    };

    const addLayers = () => {
      if (!styleReadyRef.current) return;

      const boundaryData = boundaryDataRef.current;
      if (boundaryData) {
        if (!map.getSource(BOUNDARY_SOURCE_ID)) {
          map.addSource(BOUNDARY_SOURCE_ID, {
            type: "geojson",
            data: boundaryData,
            maxzoom: 10,
            tolerance: 0.75,
            buffer: 64,
          });
        }

        const beforeRiskLayer = map.getLayer(RISK_CLUSTER_LAYER_ID)
          ? RISK_CLUSTER_LAYER_ID
          : undefined;
        if (!map.getLayer(BOUNDARY_FILL_LAYER_ID)) {
          map.addLayer(
            {
              id: BOUNDARY_FILL_LAYER_ID,
              type: "fill",
              source: BOUNDARY_SOURCE_ID,
              paint: {
                "fill-color": "#A855F7",
                "fill-opacity": 0.08,
              },
            },
            beforeRiskLayer,
          );
        }
        if (!map.getLayer(BOUNDARY_LINE_LAYER_ID)) {
          map.addLayer(
            {
              id: BOUNDARY_LINE_LAYER_ID,
              type: "line",
              source: BOUNDARY_SOURCE_ID,
              paint: {
                "line-color": "#FF2400",
                "line-width": 3,
                "line-opacity": 1,
              },
            },
            beforeRiskLayer,
          );
        }
      }

      if (!map.getSource(RISK_SOURCE_ID)) {
        map.addSource(RISK_SOURCE_ID, {
          type: "geojson",
          data: getRiskGeoJSON(pointsRef.current),
          cluster: true,
          clusterMaxZoom: 12,
          clusterRadius: 44,
          clusterProperties: {
            highCount: [
              "+",
              ["case", ["==", ["get", "risk"], "พื้นที่เสี่ยงมาก"], 1, 0],
            ],
            mediumCount: [
              "+",
              ["case", ["==", ["get", "risk"], "พื้นที่เสี่ยงปานกลาง"], 1, 0],
            ],
            watchCount: [
              "+",
              ["case", ["==", ["get", "risk"], "พื้นที่เฝ้าระวัง"], 1, 0],
            ],
            safeCount: [
              "+",
              ["case", ["==", ["get", "risk"], "ไม่มีความเสี่ยง"], 1, 0],
            ],
          },
        });
      }

      if (!map.getLayer(RISK_CLUSTER_LAYER_ID)) {
        map.addLayer({
          id: RISK_CLUSTER_LAYER_ID,
          type: "circle",
          source: RISK_SOURCE_ID,
          filter: ["has", "point_count"],
          paint: {
            "circle-color": [
              "case",
              [">", ["get", "highCount"], 0],
              RISK_COLORS["พื้นที่เสี่ยงมาก"],
              [">", ["get", "mediumCount"], 0],
              RISK_COLORS["พื้นที่เสี่ยงปานกลาง"],
              [">", ["get", "watchCount"], 0],
              RISK_COLORS["พื้นที่เฝ้าระวัง"],
              RISK_COLORS["ไม่มีความเสี่ยง"],
            ],
            "circle-radius": [
              "step",
              ["get", "point_count"],
              14,
              25,
              17,
              100,
              22,
            ],
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": 2,
            "circle-opacity": 0.92,
          },
        });
      }

      if (!map.getLayer(RISK_CLUSTER_COUNT_LAYER_ID)) {
        map.addLayer({
          id: RISK_CLUSTER_COUNT_LAYER_ID,
          type: "symbol",
          source: RISK_SOURCE_ID,
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["Open Sans Bold"],
            "text-size": 12,
          },
          paint: { "text-color": "#FFFFFF" },
        });
      }

      if (!map.getLayer(RISK_POINT_LAYER_ID)) {
        map.addLayer({
          id: RISK_POINT_LAYER_ID,
          type: "circle",
          source: RISK_SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              6,
              4,
              9,
              7,
              12,
              10,
            ],
            "circle-color": [
              "match",
              ["get", "risk"],
              "พื้นที่เสี่ยงมาก",
              RISK_COLORS["พื้นที่เสี่ยงมาก"],
              "พื้นที่เสี่ยงปานกลาง",
              RISK_COLORS["พื้นที่เสี่ยงปานกลาง"],
              "พื้นที่เฝ้าระวัง",
              RISK_COLORS["พื้นที่เฝ้าระวัง"],
              RISK_COLORS["ไม่มีความเสี่ยง"],
            ],
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": [
              "case",
              ["==", ["get", "id"], selectedIdRef.current ?? ""],
              3,
              1.5,
            ],
            "circle-opacity": 0.94,
          },
        });
      }

      map.off("click", RISK_CLUSTER_LAYER_ID, handleClusterClick);
      map.off("click", RISK_POINT_LAYER_ID, handlePointClick);
      map.off("mouseenter", RISK_CLUSTER_LAYER_ID, setPointerCursor);
      map.off("mouseleave", RISK_CLUSTER_LAYER_ID, clearPointerCursor);
      map.off("mouseenter", RISK_POINT_LAYER_ID, setPointerCursor);
      map.off("mouseleave", RISK_POINT_LAYER_ID, clearPointerCursor);
      map.on("click", RISK_CLUSTER_LAYER_ID, handleClusterClick);
      map.on("click", RISK_POINT_LAYER_ID, handlePointClick);
      map.on("mouseenter", RISK_CLUSTER_LAYER_ID, setPointerCursor);
      map.on("mouseleave", RISK_CLUSTER_LAYER_ID, clearPointerCursor);
      map.on("mouseenter", RISK_POINT_LAYER_ID, setPointerCursor);
      map.on("mouseleave", RISK_POINT_LAYER_ID, clearPointerCursor);
    };

    const handleStyleLoad = () => {
      styleReadyRef.current = true;
      setIsMapReady(true);
      addLayers();
      const bounds = getRiskBounds(pointsRef.current);
      if (bounds) {
        map.fitBounds(bounds, { padding: 45, maxZoom: 12, duration: 0 });
      }
    };
    const handleStyleDataLoading = () => {
      styleReadyRef.current = false;
    };
    map.on("style.load", handleStyleLoad);
    map.on("styledataloading", handleStyleDataLoading);

    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container);

    loadProvinceBoundary()
      .then((data) => {
        if (mapRef.current !== map) return;
        boundaryDataRef.current = data;
        addLayers();
      })
      .catch((error: unknown) => {
        console.error("Water situation province boundary failed to load:", error);
      });

    return () => {
      resizeObserver.disconnect();
      resourceMarkersRef.current.forEach((marker) => marker.remove());
      resourceMarkersRef.current = [];
      map.off("style.load", handleStyleLoad);
      map.off("styledataloading", handleStyleDataLoading);
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const source = mapRef.current?.getSource(RISK_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    source?.setData(riskData);
    const map = mapRef.current;
    if (source && map && styleReadyRef.current) {
      const bounds = getRiskBounds(points);
      if (bounds) {
        map.fitBounds(bounds, {
          padding: 45,
          maxZoom: points.length === 1 ? 14 : 12,
          duration: 600,
        });
      }
    }
  }, [points, riskData]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapReady) return;

    const markers = showReadyResources
      ? mapResources.map((resource) =>
          new maplibregl.Marker({
            element: createResourceMarkerElement(resource),
            anchor: "center",
          })
            .setLngLat([resource.longitude, resource.latitude])
            .addTo(map),
        )
      : [];
    resourceMarkersRef.current = markers;

    return () => {
      markers.forEach((marker) => marker.remove());
      if (resourceMarkersRef.current === markers) {
        resourceMarkersRef.current = [];
      }
    };
  }, [isMapReady, mapResources, showReadyResources]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer(RISK_POINT_LAYER_ID))
      return;
    map.setPaintProperty(RISK_POINT_LAYER_ID, "circle-stroke-width", [
      "case",
      ["==", ["get", "id"], selectedId ?? ""],
      3,
      1.5,
    ]);
  }, [selectedId]);

  const changeBasemap = (type: BasemapType) => {
    if (type === basemap) return;
    setBasemap(type);
    mapRef.current?.setStyle(BASEMAPS[type]);
  };

  return (
    <div className="drought-map-frame">
      <div className="drought-map-canvas">
        <div
          ref={mapContainerRef}
          className="h-full w-full rounded-lg"
          role="application"
          aria-label={`แผนที่หมู่บ้าน ${points.length} แห่ง สีแสดงระดับความเสี่ยง`}
        />
        {!points.length && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span className="rounded-lg bg-white/90 px-4 py-2 text-sm text-slate-600 shadow">
              ไม่มีจุดหมู่บ้านในพื้นที่ที่เลือก
            </span>
          </div>
        )}

        <div className="absolute left-3 top-[10px] z-20 flex items-start gap-2">
          <div className="relative">
            <button
              type="button"
              aria-label="เปลี่ยนแผนที่"
              aria-expanded={showBasemapMenu}
              onClick={() => setShowBasemapMenu((show) => !show)}
              className="rounded-lg bg-white p-2 shadow-lg transition hover:bg-gray-100"
            >
              <img src={MapLayer} className="h-6 w-6" alt="" />
            </button>
            {showBasemapMenu && (
              <div className="absolute left-0 top-12 w-32 rounded-lg bg-white p-4 shadow-lg">
                <label className="mb-2 flex cursor-pointer items-center gap-2 text-sm text-[#263B50]">
                  <input
                    type="radio"
                    name="water-situation-basemap"
                    value="Satellite"
                    checked={basemap === "Satellite"}
                    onChange={() => changeBasemap("Satellite")}
                  />
                  <span>ดาวเทียม</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-[#263B50]">
                  <input
                    type="radio"
                    name="water-situation-basemap"
                    value="Streets"
                    checked={basemap === "Streets"}
                    onChange={() => changeBasemap("Streets")}
                  />
                  <span>ถนน</span>
                </label>
              </div>
            )}
          </div>
          <label>
            <span className="sr-only">กรองแผนที่ตามระดับความเสี่ยง</span>
            <select
              value={riskFilter}
              onChange={(event) =>
                onRiskFilterChange(
                  event.target.value as "ทั้งหมด" | VillageRiskLevel,
                )
              }
              className="h-10 min-w-[175px] cursor-pointer rounded-lg border border-gray-200 bg-white px-3 text-sm text-[#263B50] shadow-lg outline-none focus:border-blue-400"
            >
              <option value="ทั้งหมด">ทุกระดับความเสี่ยง</option>
              <option value="พื้นที่เสี่ยงมาก">พื้นที่เสี่ยงมาก</option>
              <option value="พื้นที่เสี่ยงปานกลาง">พื้นที่เสี่ยงปานกลาง</option>
              <option value="พื้นที่เฝ้าระวัง">พื้นที่เฝ้าระวัง</option>
              <option value="ไม่มีความเสี่ยง">ไม่มีความเสี่ยง</option>
            </select>
          </label>
        </div>
      </div>
      <div className="drought-map-toolbar">
        <p className="drought-map-caption">
          จุดหมู่บ้านใช้สีแสดงระดับความเสี่ยง · ไอคอนแสดงรถน้ำและเครื่องสูบพร้อมใช้
        </p>
        <label className="drought-map-resource-toggle">
          <input
            type="checkbox"
            checked={showReadyResources}
            onChange={(event) => setShowReadyResources(event.target.checked)}
          />
          <span>แสดงสรรพกำลังพร้อมใช้</span>
          <small>
            รถน้ำ {readyTruckCount} · เครื่องสูบ {readyPumpCount}
          </small>
        </label>
      </div>
    </div>
  );
}

export default DroughtRiskMap;
