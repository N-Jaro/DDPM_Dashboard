import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useAuth } from "../AuthContext";
import {
  RESOURCE_STATUS_META,
  type DroughtIssue,
  type ResourceCategory,
  type ResourceRecord,
} from "../types";
import { findNearestAvailableResources } from "../utils/geo";

interface DroughtMapProps {
  issues: DroughtIssue[];
  resources: ResourceRecord[];
  showIssues?: boolean;
  showResources?: boolean;
  selectedIssueId?: number | null;
  selectedResourceId?: string | null;
  onSelectIssue?: (issue: DroughtIssue) => void;
  onSelectResource?: (resource: ResourceRecord) => void;
  heightClass?: string;
}

interface BoundaryFeature {
  type: "Feature";
  properties: {
    districtCode: string;
    subdistrictCode: string;
    amphoeTh: string;
    tambonTh: string;
  };
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  };
}

interface BoundaryCollection {
  type: "FeatureCollection";
  features: BoundaryFeature[];
}

const KHON_KAEN_CENTER: [number, number] = [102.62, 16.25];
const KHON_KAEN_ZOOM = 8.15;

// Free OpenStreetMap tiles (zero API key) with muted executive saturation so boundaries & markers pop cleanly
const CLEAN_EXECUTIVE_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm-tiles",
      type: "raster",
      source: "osm",
      minzoom: 0,
      maxzoom: 19,
      paint: {
        "raster-saturation": -0.58,
        "raster-brightness-min": 0.1,
        "raster-contrast": -0.05,
      },
    },
  ],
};

function getResourceSvg(category: ResourceCategory): string {
  switch (category) {
    case "water_source":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5C12 2.5 5 10.2 5 15a7 7 0 0 0 14 0c0-4.8-7-12.5-7-12.5z"/></svg>`;
    case "pump":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>`;
    case "vehicle":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="14" height="11" rx="1"/><polygon points="15 8 19.5 8 23 11.5 23 15 15 15 15 8"/><circle cx="5.5" cy="18" r="2.2"/><circle cx="18.5" cy="18" r="2.2"/></svg>`;
    case "machine":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
    default:
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/></svg>`;
  }
}

function computeFeaturesBounds(
  features: BoundaryFeature[],
): maplibregl.LngLatBounds | null {
  if (!features.length) return null;
  const bounds = new maplibregl.LngLatBounds();
  let hasPoint = false;
  const extendRing = (ring: number[][]) => {
    for (const pt of ring) {
      if (pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
        bounds.extend([pt[0], pt[1]]);
        hasPoint = true;
      }
    }
  };
  for (const f of features) {
    if (f.geometry.type === "Polygon") {
      for (const ring of f.geometry.coordinates as number[][][]) {
        extendRing(ring);
      }
    } else if (f.geometry.type === "MultiPolygon") {
      for (const poly of f.geometry.coordinates as number[][][][]) {
        for (const ring of poly) extendRing(ring);
      }
    }
  }
  return hasPoint ? bounds : null;
}

export function DroughtMap({
  issues,
  resources,
  showIssues = true,
  showResources = true,
  selectedIssueId = null,
  selectedResourceId = null,
  onSelectIssue,
  onSelectResource,
  heightClass = "h-[540px]",
}: DroughtMapProps) {
  const { user } = useAuth();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef(false);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const boundariesRef = useRef<BoundaryCollection | null>(null);
  const [hoverArea, setHoverArea] = useState<string>("");

  const focusUserArea = (
    map: maplibregl.Map,
    data: BoundaryCollection,
    animate = true,
  ) => {
    let targetFeatures = data.features;
    if (user?.role === "tambon_officer" && user.subdistrictCode) {
      const subHits = data.features.filter(
        (f) => f.properties.subdistrictCode === user.subdistrictCode,
      );
      if (subHits.length) targetFeatures = subHits;
    } else if (user?.role === "amphoe_officer" && user.districtCode) {
      const distHits = data.features.filter(
        (f) => f.properties.districtCode === user.districtCode,
      );
      if (distHits.length) targetFeatures = distHits;
    }
    const bounds = computeFeaturesBounds(targetFeatures);
    if (bounds) {
      map.fitBounds(bounds, {
        padding: 46,
        maxZoom: user?.role === "tambon_officer" ? 12.6 : 11.2,
        duration: animate ? 650 : 0,
      });
    }
  };

  const focusProvince = () => {
    const map = mapRef.current;
    const data = boundariesRef.current;
    if (!map || !data) return;
    const bounds = computeFeaturesBounds(data.features);
    if (bounds) {
      map.fitBounds(bounds, { padding: 32, duration: 600 });
    }
  };

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: CLEAN_EXECUTIVE_STYLE,
      center: KHON_KAEN_CENTER,
      zoom: KHON_KAEN_ZOOM,
    });
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-right",
    );

    map.on("load", async () => {
      mapReadyRef.current = true;

      // 1. Load simplified Khon Kaen 199 tambon + 26 amphoe boundaries
      try {
        const resp = await fetch("/data/khon_kaen_boundaries.geojson");
        if (resp.ok) {
          const data = (await resp.json()) as BoundaryCollection;
          boundariesRef.current = data;

          map.addSource("kk-boundaries", {
            type: "geojson",
            data: data as unknown as maplibregl.GeoJSONSourceSpecification["data"],
          });

          // Subtle fill for all tambons (enables hover detection)
          map.addLayer({
            id: "kk-tambon-fill",
            type: "fill",
            source: "kk-boundaries",
            paint: {
              "fill-color": "#0F2942",
              "fill-opacity": 0.03,
            },
          });

          // Highlight user's responsible Amphoe or Tambon
          if (user?.role === "tambon_officer" && user.subdistrictCode) {
            map.addLayer({
              id: "kk-user-parent-amphoe",
              type: "line",
              source: "kk-boundaries",
              filter: ["==", ["get", "districtCode"], user.districtCode || ""],
              paint: {
                "line-color": "#334155",
                "line-width": 1.4,
                "line-opacity": 0.65,
              },
            });
            map.addLayer({
              id: "kk-user-area-fill",
              type: "fill",
              source: "kk-boundaries",
              filter: ["==", ["get", "subdistrictCode"], user.subdistrictCode],
              paint: {
                "fill-color": "#0F2942",
                "fill-opacity": 0.14,
              },
            });
            map.addLayer({
              id: "kk-user-area-line",
              type: "line",
              source: "kk-boundaries",
              filter: ["==", ["get", "subdistrictCode"], user.subdistrictCode],
              paint: {
                "line-color": "#0F2942",
                "line-width": 3,
              },
            });
          } else if (user?.role === "amphoe_officer" && user.districtCode) {
            map.addLayer({
              id: "kk-user-area-fill",
              type: "fill",
              source: "kk-boundaries",
              filter: ["==", ["get", "districtCode"], user.districtCode],
              paint: {
                "fill-color": "#0F2942",
                "fill-opacity": 0.11,
              },
            });
            map.addLayer({
              id: "kk-user-area-line",
              type: "line",
              source: "kk-boundaries",
              filter: ["==", ["get", "districtCode"], user.districtCode],
              paint: {
                "line-color": "#0F2942",
                "line-width": 2.4,
              },
            });
          }

          // Outlines for all 199 Tambons across Khon Kaen
          map.addLayer({
            id: "kk-tambon-outline",
            type: "line",
            source: "kk-boundaries",
            paint: {
              "line-color": "#475569",
              "line-width": [
                "interpolate",
                ["linear"],
                ["zoom"],
                7.5,
                0.7,
                10,
                1.2,
                12,
                1.8,
              ],
              "line-opacity": 0.6,
            },
          });

          // Hover feedback for tambon / amphoe names
          map.on("mousemove", "kk-tambon-fill", (e) => {
            const props = e.features?.[0]?.properties as
              | { tambonTh?: string; amphoeTh?: string }
              | undefined;
            if (props?.tambonTh || props?.amphoeTh) {
              setHoverArea(`ต.${props.tambonTh || ""} · อ.${props.amphoeTh || ""}`);
            }
          });
          map.on("mouseleave", "kk-tambon-fill", () => setHoverArea(""));

          // Start map centered directly on user's responsible area!
          focusUserArea(map, data, false);
        }
      } catch {
        // fallback if boundary file unavailable
      }

      // 2. Connector lines source (nearest resources / borrowed origin)
      map.addSource("connector-lines", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "connector-lines-layer",
        type: "line",
        source: "connector-lines",
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2.5,
          "line-dasharray": [3, 2],
          "line-opacity": 0.9,
        },
      });
    });

    mapRef.current = map;

    return () => {
      mapReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [user?.role, user?.districtCode, user?.subdistrictCode]);

  // Draw dashed connector lines
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateLines = () => {
      const src = map.getSource("connector-lines") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!src) return;

      const features: Array<{
        type: "Feature";
        properties: { color: string };
        geometry: { type: "LineString"; coordinates: [number, number][] };
      }> = [];

      if (selectedIssueId) {
        const issue = issues.find((i) => i.id === selectedIssueId);
        if (issue) {
          const nearest = findNearestAvailableResources(issue, resources, 3);
          for (const item of nearest) {
            features.push({
              type: "Feature",
              properties: { color: "#059669" },
              geometry: {
                type: "LineString",
                coordinates: [
                  [issue.longitude, issue.latitude],
                  [item.resource.longitude, item.resource.latitude],
                ],
              },
            });
          }
        }
      }

      if (selectedResourceId) {
        const res = resources.find((r) => r.id === selectedResourceId);
        if (
          res &&
          res.is_borrowed &&
          res.owner_lat !== undefined &&
          res.owner_lng !== undefined
        ) {
          features.push({
            type: "Feature",
            properties: { color: "#D97706" },
            geometry: {
              type: "LineString",
              coordinates: [
                [res.owner_lng, res.owner_lat],
                [res.longitude, res.latitude],
              ],
            },
          });
        }
      }

      src.setData({ type: "FeatureCollection", features });
    };

    if (mapReadyRef.current) updateLines();
    else map.once("load", updateLines);
  }, [selectedIssueId, selectedResourceId, issues, resources]);

  // Render category-icon resource pins + drought issue pills
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const selectedIssue = selectedIssueId
      ? issues.find((i) => i.id === selectedIssueId)
      : null;
    const nearestIds = new Map<string, number>();
    if (selectedIssue) {
      for (const n of findNearestAvailableResources(selectedIssue, resources, 3)) {
        nearestIds.set(n.resource.id, n.distanceKm);
      }
    }

    if (showResources) {
      const coordCount = new Map<string, number>();
      for (const r of resources) {
        if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) continue;
        const key = `${r.latitude.toFixed(3)},${r.longitude.toFixed(3)}`;
        const idx = coordCount.get(key) || 0;
        coordCount.set(key, idx + 1);
        const angle = idx * 1.1;
        const radius = idx === 0 ? 0 : 0.0055 * Math.sqrt(idx);
        const lat = r.latitude + Math.sin(angle) * radius;
        const lng = r.longitude + Math.cos(angle) * radius;

        const meta = RESOURCE_STATUS_META[r.status];
        const nearDist = nearestIds.get(r.id);
        const isSelected = selectedResourceId === r.id;

        const el = document.createElement("button");
        el.type = "button";
        el.title = `${r.name} (${meta.label}) · เจ้าของ: ${r.owner_name}`;

        if (nearDist !== undefined) {
          el.style.display = "inline-flex";
          el.style.alignItems = "center";
          el.style.gap = "4px";
          el.style.padding = "4px 9px";
          el.style.borderRadius = "9999px";
          el.style.backgroundColor = "#047857";
          el.style.color = "#FFFFFF";
          el.style.fontSize = "11px";
          el.style.fontWeight = "600";
          el.style.border = "2px solid #FFFFFF";
          el.style.boxShadow =
            "0 0 0 3px rgba(5,150,105,0.3), 0 3px 8px rgba(15,23,42,0.3)";
          el.style.cursor = "pointer";
          el.style.whiteSpace = "nowrap";
          el.innerHTML = `${getResourceSvg(r.category)}<span>${nearDist} กม.</span>`;
        } else {
          const size = isSelected ? 32 : r.is_borrowed ? 28 : 25;
          el.style.width = `${size}px`;
          el.style.height = `${size}px`;
          el.style.borderRadius =
            r.category === "water_source" ? "9999px" : "8px";
          el.style.backgroundColor = meta.dot;
          el.style.color = "#FFFFFF";
          el.style.display = "flex";
          el.style.alignItems = "center";
          el.style.justifyContent = "center";
          el.style.border = isSelected
            ? "2.5px solid #0F2942"
            : r.is_borrowed
              ? "2.5px solid #FEF3C7"
              : "2px solid #FFFFFF";
          el.style.boxShadow = r.is_borrowed
            ? "0 0 0 3px rgba(217,119,6,0.35), 0 2px 6px rgba(15,23,42,0.35)"
            : "0 2px 5px rgba(15,23,42,0.3)";
          el.style.cursor = "pointer";
          el.innerHTML = getResourceSvg(r.category);
        }

        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectResource?.(r);
        });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([lng, lat])
          .addTo(map);
        markersRef.current.push(marker);
      }
    }

    if (showIssues) {
      for (const issue of issues) {
        if (!Number.isFinite(issue.latitude) || !Number.isFinite(issue.longitude))
          continue;
        const isResolved = issue.status === "resolved";
        const bg = isResolved
          ? "#059669"
          : issue.water_days_remaining < 7
            ? "#DC2626"
            : issue.water_days_remaining <= 15
              ? "#D97706"
              : "#0284C7";

        const isSelected = selectedIssueId === issue.id;
        const el = document.createElement("button");
        el.type = "button";
        el.title = `${issue.subdistrict_name} อ.${issue.district_name} — น้ำเหลือ ${issue.water_days_remaining} วัน`;
        el.style.padding = "5px 11px";
        el.style.borderRadius = "9999px";
        el.style.backgroundColor = bg;
        el.style.color = "#FFFFFF";
        el.style.fontWeight = "600";
        el.style.fontSize = "12px";
        el.style.border = isSelected
          ? "2.5px solid #0F2942"
          : "2px solid #FFFFFF";
        el.style.boxShadow = isSelected
          ? "0 0 0 4px rgba(15,41,66,0.25), 0 4px 12px rgba(15,23,42,0.35)"
          : "0 2px 8px rgba(15,23,42,0.3)";
        el.style.cursor = "pointer";
        el.style.whiteSpace = "nowrap";
        el.textContent = isResolved
          ? "แก้ไขแล้ว"
          : `เหลือ ${issue.water_days_remaining} วัน`;

        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectIssue?.(issue);
        });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([issue.longitude, issue.latitude])
          .addTo(map);
        markersRef.current.push(marker);
      }
    }
  }, [
    issues,
    resources,
    showIssues,
    showResources,
    selectedIssueId,
    selectedResourceId,
    onSelectIssue,
    onSelectResource,
  ]);

  // Fly to selected issue/resource
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (selectedIssueId) {
      const hit = issues.find((i) => i.id === selectedIssueId);
      if (hit) {
        map.flyTo({
          center: [hit.longitude, hit.latitude],
          zoom: Math.max(map.getZoom(), 10.2),
          duration: 500,
        });
      }
    } else if (selectedResourceId) {
      const hit = resources.find((r) => r.id === selectedResourceId);
      if (hit) {
        map.flyTo({
          center: [hit.longitude, hit.latitude],
          zoom: Math.max(map.getZoom(), 10.5),
          duration: 500,
        });
      }
    }
  }, [selectedIssueId, selectedResourceId, issues, resources]);

  const isLocalOfficer =
    user?.role === "tambon_officer" || user?.role === "amphoe_officer";

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-100 shadow-xs ${heightClass}`}
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-Left: Area Hover Readout + Quick Focus Buttons */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
        {isLocalOfficer && (
          <button
            type="button"
            onClick={() => {
              if (mapRef.current && boundariesRef.current) {
                focusUserArea(mapRef.current, boundariesRef.current, true);
              }
            }}
            className="rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-[#0F2942] shadow-sm backdrop-blur hover:bg-white"
          >
            กลับเขตของฉัน
          </button>
        )}
        <button
          type="button"
          onClick={focusProvince}
          className="rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm backdrop-blur hover:bg-white"
        >
          ทั้งจังหวัดขอนแก่น
        </button>
        {hoverArea && (
          <div className="pointer-events-none rounded-xl bg-[#0F2942]/90 px-3 py-1.5 text-xs font-medium text-white shadow-sm backdrop-blur">
            {hoverArea}
          </div>
        )}
      </div>

      {/* Bottom-Left: Crisp Icon + Status Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-24px)] space-y-1.5 rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 text-[11px] font-medium text-slate-700 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-white" dangerouslySetInnerHTML={{ __html: getResourceSvg("water_source") }} />
            แหล่งน้ำ
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-slate-700 text-white" dangerouslySetInnerHTML={{ __html: getResourceSvg("pump") }} />
            เครื่องสูบน้ำ
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-slate-700 text-white" dangerouslySetInnerHTML={{ __html: getResourceSvg("vehicle") }} />
            รถน้ำ/ยานพาหนะ
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-slate-700 text-white" dangerouslySetInnerHTML={{ __html: getResourceSvg("machine") }} />
            เครื่องจักรกล
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-1.5">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            พร้อมใช้
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
            ใช้งานในพื้นที่
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
            ถูกยืมช่วยพื้นที่อื่น
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
            ซ่อมบำรุง
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
            วิกฤต (&lt;7 วัน)
          </span>
        </div>
      </div>
    </div>
  );
}
