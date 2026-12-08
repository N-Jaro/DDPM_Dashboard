import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { FeatureCollection, Geometry } from "geojson";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import MapLayer from "../../assets/layers.png";
import { BASEMAPS, type BasemapType } from "./mapBasemaps";
import { loadProvinceBoundary } from "./mapBoundary";
import {
  LOCAL_REPORT_STATUS_LABELS,
  type LocalReport,
  type LocalReportStatus,
} from "../../data/mockReports";

setWorkerUrl(workerUrl);

const REPORT_SOURCE_ID = "local-reports-source";
const REPORT_CLUSTERS_LAYER_ID = "local-reports-clusters";
const REPORT_CLUSTER_COUNT_LAYER_ID = "local-reports-cluster-count";
const REPORT_POINTS_LAYER_ID = "local-reports-points";

type ReportFilter = "all" | LocalReportStatus;

interface LocalDataMapProps {
  reports: LocalReport[];
  statusFilter: ReportFilter;
  onStatusFilterChange: (status: ReportFilter) => void;
  selectedReportId: string | null;
  selectionVersion: number;
  province: string;
  district: string;
  subdistrict: string;
  village: string;
}

const REPORT_COLORS: Record<LocalReportStatus, string> = {
  pending: "#F59E0B",
  inProgress: "#0EA5E9",
  completed: "#16A34A",
};

const REPORT_FILTER_OPTIONS: Array<{ value: ReportFilter; label: string }> = [
  { value: "all", label: "รายงานทุกสถานะ" },
  { value: "pending", label: LOCAL_REPORT_STATUS_LABELS.pending },
  { value: "inProgress", label: LOCAL_REPORT_STATUS_LABELS.inProgress },
  { value: "completed", label: LOCAL_REPORT_STATUS_LABELS.completed },
];

function focusReportOnMap(
  map: maplibregl.Map,
  report: LocalReport,
  popupRef: { current: maplibregl.Popup | null },
): void {
  map.stop();
  map.flyTo({
    center: [report.lng, report.lat],
    zoom: Math.max(map.getZoom(), 14),
    duration: 900,
  });

  const properties = getReportGeoJSON([report], "all").features[0]?.properties;
  if (!properties) return;

  popupRef.current?.remove();
  const popup = new maplibregl.Popup({
    offset: 12,
    closeButton: true,
    focusAfterOpen: false,
    className: "risk-location-popup",
    maxWidth: "min(360px, calc(100vw - 48px))",
  })
    .setLngLat([report.lng, report.lat])
    .setDOMContent(createReportPopup(properties))
    .addTo(map);

  popupRef.current = popup;
  popup.on("close", () => {
    if (popupRef.current === popup) popupRef.current = null;
  });
}

function getBoundaryBounds(
  data: FeatureCollection,
): maplibregl.LngLatBoundsLike | null {
  const bounds: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];

  const collectCoordinates = (coordinates: unknown): void => {
    if (!Array.isArray(coordinates)) return;

    if (
      typeof coordinates[0] === "number" &&
      typeof coordinates[1] === "number"
    ) {
      bounds[0] = Math.min(bounds[0], coordinates[0]);
      bounds[1] = Math.min(bounds[1], coordinates[1]);
      bounds[2] = Math.max(bounds[2], coordinates[0]);
      bounds[3] = Math.max(bounds[3], coordinates[1]);
      return;
    }

    coordinates.forEach(collectCoordinates);
  };

  const collectGeometry = (geometry: Geometry | null): void => {
    if (!geometry) return;
    if ("coordinates" in geometry) {
      collectCoordinates(geometry.coordinates);
      return;
    }

    geometry.geometries.forEach(collectGeometry);
  };

  data.features.forEach((feature) => collectGeometry(feature.geometry));

  if (!Number.isFinite(bounds[0])) return null;

  return [
    [bounds[0], bounds[1]],
    [bounds[2], bounds[3]],
  ];
}

function normalizeAreaName(value: string): string {
  return value
    .replace(/^(จังหวัด|อำเภอ|ตำบล|หมู่บ้าน|ต\.|อ\.|บ\.|ม\.)\s*/u, "")
    .trim();
}

function getBoundaryForArea(
  data: FeatureCollection,
  province: string,
  district: string,
  subdistrict: string,
): FeatureCollection {
  if (!province && !district && !subdistrict) return data;

  const features = data.features.filter((feature) => {
    const properties = feature.properties;
    if (!properties) return false;

    if (province) {
      const boundaryProvince = properties.Prov_TH;
      if (
        typeof boundaryProvince !== "string" ||
        normalizeAreaName(boundaryProvince) !== normalizeAreaName(province)
      ) {
        return false;
      }
    }

    if (subdistrict) {
      const boundarySubdistrict = properties.TAMBON_TH;
      return (
        typeof boundarySubdistrict === "string" &&
        normalizeAreaName(boundarySubdistrict) ===
          normalizeAreaName(subdistrict)
      );
    }

    if (district) {
      const boundaryDistrict = properties.AMPHOE_TH;
      return (
        typeof boundaryDistrict === "string" &&
        normalizeAreaName(boundaryDistrict) === normalizeAreaName(district)
      );
    }

    return true;
  });

  return { ...data, features };
}

function getReportBounds(
  reports: LocalReport[],
): maplibregl.LngLatBoundsLike | null {
  if (reports.length === 0) return null;

  const bounds: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];

  reports.forEach((report) => {
    bounds[0] = Math.min(bounds[0], report.lng);
    bounds[1] = Math.min(bounds[1], report.lat);
    bounds[2] = Math.max(bounds[2], report.lng);
    bounds[3] = Math.max(bounds[3], report.lat);
  });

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

function getReportGeoJSON(
  reports: LocalReport[],
  statusFilter: ReportFilter,
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: reports
      .filter(
        (report) => statusFilter === "all" || report.status === statusFilter,
      )
      .map((report) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [report.lng, report.lat],
        },
        properties: {
          reportId: report.id,
          status: report.status,
          severity: report.severity,
          category: report.category,
          details: report.details,
          households: String(report.households),
          people: String(report.people),
          province: report.province,
          district: report.district,
          subdistrict: report.subdistrict,
          village: report.village,
          moo: report.moo,
        },
      })),
  };
}

function getPopupStatusClass(status: string): string {
  if (status === "pending") return "watch";
  if (status === "inProgress") return "medium";
  return "none";
}

function createReportPopup(
  properties: Record<string, unknown>,
): HTMLDivElement {
  const getText = (key: string) =>
    typeof properties[key] === "string" ? (properties[key] as string) : "";

  const status = getText("status");
  const statusClass = getPopupStatusClass(status);
  const content = document.createElement("div");
  content.className = "risk-popup-card";

  const statusRow = document.createElement("div");
  statusRow.className = "risk-popup-status";

  const statusDot = document.createElement("span");
  statusDot.className = `risk-popup-dot risk-popup-dot--${statusClass}`;

  const statusBadge = document.createElement("span");
  statusBadge.className = `risk-popup-badge risk-popup-badge--${statusClass}`;
  statusBadge.textContent =
    LOCAL_REPORT_STATUS_LABELS[status as LocalReportStatus] ?? "ไม่ระบุสถานะ";
  statusRow.append(statusDot, statusBadge);

  const title = document.createElement("h3");
  title.className = "risk-popup-title";
  title.textContent = `รายงาน ${getText("reportId")}`;

  const category = document.createElement("p");
  category.className = "risk-popup-village-number";
  category.textContent = getText("category");

  const address = document.createElement("p");
  address.className = "risk-popup-address";
  const moo = getText("moo")
    .replace(/^ม\.\s*/, "")
    .trim();
  const village = getText("village").replace(/^บ\./, "").trim();
  address.textContent = [
    village ? `หมู่บ้าน${village}` : "",
    moo ? `หมู่ที่ ${moo}` : "",
    `ตำบล${getText("subdistrict").replace(/^ต\./, "").trim()}`,
    `อำเภอ${getText("district").replace(/^อ\./, "").trim()}`,
    `จังหวัด${getText("province")
      .replace(/^จังหวัด/, "")
      .trim()}`,
  ]
    .filter(Boolean)
    .join(" · ");

  content.append(statusRow, title, category, address);
  return content;
}

function LocalDataMap({
  reports,
  statusFilter,
  onStatusFilterChange,
  selectedReportId,
  selectionVersion,
  province,
  district,
  subdistrict,
  village,
}: LocalDataMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const styleReadyRef = useRef(false);
  const boundaryDataRef = useRef<FeatureCollection | null>(null);
  const selectedReportIdRef = useRef(selectedReportId);
  const [basemap, setBasemap] = useState<BasemapType>("Satellite");
  const [showBasemapMenu, setShowBasemapMenu] = useState(false);
  const statusFilterRef = useRef<ReportFilter>(statusFilter);
  const reportsRef = useRef(reports);
  const areaFilterRef = useRef({ province, district, subdistrict, village });

  useEffect(() => {
    statusFilterRef.current = statusFilter;
  }, [statusFilter]);

  useEffect(() => {
    selectedReportIdRef.current = selectedReportId;
  }, [selectedReportId]);

  useEffect(() => {
    reportsRef.current = reports;
    areaFilterRef.current = { province, district, subdistrict, village };
  }, [district, province, reports, subdistrict, village]);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: BASEMAPS.Satellite,
      center: [102.839, 16.441],
      zoom: 12,
      attributionControl: { compact: true },
    });

    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(new maplibregl.FullscreenControl(), "top-right");
    map.on("error", (event) => {
      console.error("Local data map error:", event.error);
    });

    let hasFittedBoundary = false;
    let reportEventsRegistered = false;

    const closePopup = () => {
      popupRef.current?.remove();
      popupRef.current = null;
    };

    const handleClusterClick = (event: maplibregl.MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      if (!feature || typeof clusterId !== "number") return;
      const geometry = feature.geometry;
      if (geometry.type !== "Point") return;

      const source = map.getSource(REPORT_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!source) return;

      source
        .getClusterExpansionZoom(clusterId)
        .then((zoom) => {
          map.easeTo({
            center: new maplibregl.LngLat(
              geometry.coordinates[0],
              geometry.coordinates[1],
            ),
            zoom,
          });
        })
        .catch((error: unknown) => {
          console.error("Could not expand report cluster:", error);
        });
    };

    const handleReportClick = (event: maplibregl.MapLayerMouseEvent) => {
      const properties = event.features?.[0]?.properties;
      if (!properties || typeof properties.reportId !== "string") return;

      closePopup();
      const popup = new maplibregl.Popup({
        offset: 12,
        closeButton: true,
        focusAfterOpen: false,
        className: "risk-location-popup",
        maxWidth: "min(360px, calc(100vw - 48px))",
      })
        .setLngLat(event.lngLat)
        .setDOMContent(createReportPopup(properties))
        .addTo(map);

      popupRef.current = popup;
      popup.on("close", () => {
        if (popupRef.current === popup) popupRef.current = null;
      });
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
        const areaFilters = areaFilterRef.current;
        const filteredBoundary = getBoundaryForArea(
          boundaryData,
          areaFilters.province,
          areaFilters.district,
          areaFilters.subdistrict,
        );
        const boundarySource = map.getSource("local-khon-kaen-boundary") as
          | maplibregl.GeoJSONSource
          | undefined;

        if (!map.getSource("local-khon-kaen-boundary")) {
          map.addSource("local-khon-kaen-boundary", {
            type: "geojson",
            data: filteredBoundary,
            maxzoom: 10,
            tolerance: 0.75,
            buffer: 64,
          });
        } else {
          boundarySource?.setData(filteredBoundary);
        }

        if (!map.getLayer("local-khon-kaen-fill")) {
          map.addLayer(
            {
              id: "local-khon-kaen-fill",
              type: "fill",
              source: "local-khon-kaen-boundary",
              paint: {
                "fill-color": "#A855F7",
                "fill-opacity": 0.08,
              },
            },
            map.getLayer(REPORT_CLUSTERS_LAYER_ID)
              ? REPORT_CLUSTERS_LAYER_ID
              : undefined,
          );
        }

        if (!map.getLayer("local-khon-kaen-line")) {
          map.addLayer(
            {
              id: "local-khon-kaen-line",
              type: "line",
              source: "local-khon-kaen-boundary",
              paint: {
                "line-color": "#FF2400",
                "line-width": 3,
                "line-opacity": 1,
              },
            },
            map.getLayer(REPORT_CLUSTERS_LAYER_ID)
              ? REPORT_CLUSTERS_LAYER_ID
              : undefined,
          );
        }

        if (!hasFittedBoundary) {
          const bounds =
            getBoundaryBounds(filteredBoundary) ??
            getReportBounds(reportsRef.current);
          if (bounds) {
            map.fitBounds(bounds, {
              padding: 45,
              maxZoom: areaFilters.village
                ? 15
                : areaFilters.subdistrict
                  ? 12
                  : areaFilters.district
                    ? 11
                    : 10,
              duration: 800,
            });
            hasFittedBoundary = true;
          }
        }
      }

      if (!map.getSource(REPORT_SOURCE_ID)) {
        map.addSource(REPORT_SOURCE_ID, {
          type: "geojson",
          data: getReportGeoJSON(reportsRef.current, statusFilterRef.current),
          cluster: true,
          clusterMaxZoom: 10,
          clusterRadius: 50,
          clusterProperties: {
            pendingCount: [
              "+",
              ["case", ["==", ["get", "status"], "pending"], 1, 0],
            ],
            inProgressCount: [
              "+",
              ["case", ["==", ["get", "status"], "inProgress"], 1, 0],
            ],
            completedCount: [
              "+",
              ["case", ["==", ["get", "status"], "completed"], 1, 0],
            ],
          },
        });
      }

      if (!map.getLayer(REPORT_CLUSTERS_LAYER_ID)) {
        map.addLayer({
          id: REPORT_CLUSTERS_LAYER_ID,
          type: "circle",
          source: REPORT_SOURCE_ID,
          filter: ["has", "point_count"],
          paint: {
            "circle-color": [
              "case",
              [">", ["get", "pendingCount"], 0],
              REPORT_COLORS.pending,
              [">", ["get", "inProgressCount"], 0],
              REPORT_COLORS.inProgress,
              REPORT_COLORS.completed,
            ],
            "circle-radius": [
              "step",
              ["get", "point_count"],
              12,
              50,
              14,
              200,
              22,
            ],
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": 1.5,
            "circle-opacity": 0.9,
          },
        });
      }

      if (!map.getLayer(REPORT_CLUSTER_COUNT_LAYER_ID)) {
        map.addLayer({
          id: REPORT_CLUSTER_COUNT_LAYER_ID,
          type: "symbol",
          source: REPORT_SOURCE_ID,
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["Open Sans Bold"],
            "text-size": 12,
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: { "text-color": "#FFFFFF" },
        });
      }

      if (!map.getLayer(REPORT_POINTS_LAYER_ID)) {
        map.addLayer({
          id: REPORT_POINTS_LAYER_ID,
          type: "circle",
          source: REPORT_SOURCE_ID,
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
              ["get", "status"],
              "pending",
              REPORT_COLORS.pending,
              "inProgress",
              REPORT_COLORS.inProgress,
              "completed",
              REPORT_COLORS.completed,
              "#94A3B8",
            ],
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": 1.5,
            "circle-opacity": 0.92,
          },
        });
      }

      if (!reportEventsRegistered) {
        map.on("click", REPORT_CLUSTERS_LAYER_ID, handleClusterClick);
        map.on("click", REPORT_POINTS_LAYER_ID, handleReportClick);
        map.on("mouseenter", REPORT_CLUSTERS_LAYER_ID, setPointerCursor);
        map.on("mouseleave", REPORT_CLUSTERS_LAYER_ID, clearPointerCursor);
        map.on("mouseenter", REPORT_POINTS_LAYER_ID, setPointerCursor);
        map.on("mouseleave", REPORT_POINTS_LAYER_ID, clearPointerCursor);
        reportEventsRegistered = true;
      }
    };

    const handleStyleLoad = () => {
      styleReadyRef.current = true;
      addLayers();
      const selectedReport = reportsRef.current.find(
        (report) => report.id === selectedReportIdRef.current,
      );
      if (selectedReport) {
        focusReportOnMap(map, selectedReport, popupRef);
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
        console.error("Local data province boundary failed to load:", error);
      });

    return () => {
      resizeObserver.disconnect();
      closePopup();
      map.off("style.load", handleStyleLoad);
      map.off("styledataloading", handleStyleDataLoading);
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const source = mapRef.current?.getSource(REPORT_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    source?.setData(getReportGeoJSON(reports, statusFilter));
  }, [reports, statusFilter]);

  useEffect(() => {
    if (!selectedReportId) return;

    const report = reports.find((item) => item.id === selectedReportId);
    const map = mapRef.current;
    if (!report || !map || !styleReadyRef.current) return;

    focusReportOnMap(map, report, popupRef);
  }, [reports, selectedReportId, selectionVersion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const currentReports = reportsRef.current;
    const areaFilters = areaFilterRef.current;
    const visibleReports =
      statusFilter === "all"
        ? currentReports
        : currentReports.filter((report) => report.status === statusFilter);
    const bounds = getReportBounds(visibleReports);
    if (!bounds) return;

    map.stop();
    map.fitBounds(bounds, {
      padding: 70,
      maxZoom: areaFilters.village
        ? 15
        : areaFilters.subdistrict
          ? 12
          : areaFilters.district
            ? 11
            : 12,
      duration: 900,
    });
  }, [statusFilter]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const boundarySource = map.getSource("local-khon-kaen-boundary") as
      | maplibregl.GeoJSONSource
      | undefined;
    const boundaryData = boundaryDataRef.current;
    const filteredBoundary = boundaryData
      ? getBoundaryForArea(boundaryData, province, district, subdistrict)
      : null;
    if (boundarySource && filteredBoundary) {
      boundarySource.setData(filteredBoundary);
    }

    const reportBounds = getReportBounds(reports);
    const bounds = village
      ? reportBounds
      : ((filteredBoundary && getBoundaryBounds(filteredBoundary)) ??
        reportBounds);

    if (bounds) {
      map.fitBounds(bounds, {
        padding: 70,
        maxZoom: village ? 15 : subdistrict ? 12 : district ? 11 : 10,
        duration: 900,
      });
    }
  }, [district, province, reports, subdistrict, village]);

  const changeBasemap = (type: BasemapType) => {
    if (type === basemap) return;
    setBasemap(type);
    mapRef.current?.setStyle(BASEMAPS[type]);
  };

  return (
    <div className="relative h-[500px] w-full">
      <div ref={mapContainerRef} className="h-full w-full rounded-lg" />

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
                  name="local-data-basemap"
                  value="Satellite"
                  checked={basemap === "Satellite"}
                  onChange={() => changeBasemap("Satellite")}
                />
                <span>ดาวเทียม</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-[#263B50]">
                <input
                  type="radio"
                  name="local-data-basemap"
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
          <span className="sr-only">กรองแผนที่ตามสถานะรายงาน</span>
          <select
            value={statusFilter}
            onChange={(event) =>
              onStatusFilterChange(event.target.value as ReportFilter)
            }
            className="h-10 min-w-[175px] cursor-pointer rounded-lg border border-gray-200 bg-white px-3 text-sm text-[#263B50] shadow-lg outline-none focus:border-blue-400"
          >
            {REPORT_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

export default LocalDataMap;
