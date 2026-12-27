import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  RESOURCE_STATUS_META,
  type DroughtIssue,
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

// Centered to display all 26 amphoes of Khon Kaen cleanly (including Chum Phae, Ban Phai, Phon, Nong Song Hong)
const KHON_KAEN_CENTER: [number, number] = [102.62, 16.25];
const KHON_KAEN_ZOOM = 8.15;

// Free OpenStreetMap tiles (zero API key) with muted executive saturation so markers pop cleanly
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
        "raster-saturation": -0.55,
        "raster-brightness-min": 0.08,
        "raster-contrast": -0.04,
      },
    },
  ],
};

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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef(false);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: CLEAN_EXECUTIVE_STYLE,
      center: KHON_KAEN_CENTER,
      zoom: KHON_KAEN_ZOOM,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      mapReadyRef.current = true;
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
  }, []);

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

  // Render sleek, non-cluttered markers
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
      // Track overlapping coordinates and apply gentle spiral offset so pins stay clickable
      const coordCount = new Map<string, number>();
      for (const r of resources) {
        if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) continue;
        const key = `${r.latitude.toFixed(3)},${r.longitude.toFixed(3)}`;
        const idx = coordCount.get(key) || 0;
        coordCount.set(key, idx + 1);
        const angle = idx * 0.9;
        const radius = idx === 0 ? 0 : 0.004 * Math.sqrt(idx);
        const lat = r.latitude + Math.sin(angle) * radius;
        const lng = r.longitude + Math.cos(angle) * radius;

        const meta = RESOURCE_STATUS_META[r.status];
        const nearDist = nearestIds.get(r.id);
        const isSelected = selectedResourceId === r.id;

        const el = document.createElement("button");
        el.type = "button";
        el.title = `${r.name} · เจ้าของ: ${r.owner_name}`;

        if (nearDist !== undefined) {
          el.style.padding = "4px 9px";
          el.style.borderRadius = "9999px";
          el.style.backgroundColor = "#047857";
          el.style.color = "#FFFFFF";
          el.style.fontSize = "11px";
          el.style.fontWeight = "600";
          el.style.border = "2px solid #FFFFFF";
          el.style.boxShadow =
            "0 0 0 3px rgba(5,150,105,0.28), 0 3px 8px rgba(15,23,42,0.28)";
          el.style.cursor = "pointer";
          el.style.whiteSpace = "nowrap";
          el.textContent = `${nearDist} กม.`;
        } else {
          const size = isSelected ? 20 : r.is_borrowed ? 16 : 13;
          el.style.width = `${size}px`;
          el.style.height = `${size}px`;
          el.style.borderRadius = "9999px";
          el.style.backgroundColor = meta.dot;
          el.style.border = isSelected
            ? "3px solid #0F2942"
            : r.is_borrowed
              ? "2.5px solid #FEF3C7"
              : "2px solid #FFFFFF";
          el.style.boxShadow = "0 1px 4px rgba(15,23,42,0.35)";
          el.style.cursor = "pointer";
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
        el.style.letterSpacing = "0.01em";
        el.style.border = isSelected
          ? "2.5px solid #0F2942"
          : "2px solid #FFFFFF";
        el.style.boxShadow = isSelected
          ? "0 0 0 4px rgba(15,41,66,0.22), 0 4px 12px rgba(15,23,42,0.32)"
          : "0 2px 8px rgba(15,23,42,0.28)";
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

  // Smooth pan to selected item
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (selectedIssueId) {
      const hit = issues.find((i) => i.id === selectedIssueId);
      if (hit) {
        map.flyTo({
          center: [hit.longitude, hit.latitude],
          zoom: Math.max(map.getZoom(), 9.8),
          duration: 500,
        });
      }
    } else if (selectedResourceId) {
      const hit = resources.find((r) => r.id === selectedResourceId);
      if (hit) {
        map.flyTo({
          center: [hit.longitude, hit.latitude],
          zoom: Math.max(map.getZoom(), 10.2),
          duration: 500,
        });
      }
    }
  }, [selectedIssueId, selectedResourceId, issues, resources]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-100 shadow-xs ${heightClass}`}
    >
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2 text-[11px] font-medium text-slate-700 shadow-sm backdrop-blur">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
          วิกฤต (&lt;7 วัน)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
          เร่งด่วน (7–15 วัน)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
          ทรัพยากรพร้อมใช้
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-amber-200" />
          ถูกยืมช่วยพื้นที่อื่น
        </span>
      </div>
    </div>
  );
}
