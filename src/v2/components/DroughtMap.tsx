import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  RESOURCE_STATUS_META,
  type DroughtIssue,
  type ResourceRecord,
} from "../types";

interface DroughtMapProps {
  issues: DroughtIssue[];
  resources: ResourceRecord[];
  showIssues?: boolean;
  showResources?: boolean;
  selectedIssueId?: number | null;
  onSelectIssue?: (issue: DroughtIssue) => void;
  onSelectResource?: (resource: ResourceRecord) => void;
  pickLocation?: { lat: number; lng: number } | null;
  onPickLocation?: (lat: number, lng: number) => void;
  heightClass?: string;
}

const KHON_KAEN_CENTER: [number, number] = [102.78, 16.38];

const LIGHT_MAP_STYLE: maplibregl.StyleSpecification = {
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
    },
  ],
};

export function DroughtMap({
  issues,
  resources,
  showIssues = true,
  showResources = true,
  selectedIssueId,
  onSelectIssue,
  onSelectResource,
  pickLocation,
  onPickLocation,
  heightClass = "h-[460px]",
}: DroughtMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const pickMarkerRef = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: LIGHT_MAP_STYLE,
      center: KHON_KAEN_CENTER,
      zoom: 8.6,
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Optional click-to-pick location handler
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onPickLocation) return;
    const handler = (e: maplibregl.MapMouseEvent) => {
      onPickLocation(Number(e.lngLat.lat.toFixed(6)), Number(e.lngLat.lng.toFixed(6)));
    };
    map.on("click", handler);
    map.getCanvas().style.cursor = "crosshair";
    return () => {
      map.off("click", handler);
      map.getCanvas().style.cursor = "";
    };
  }, [onPickLocation]);

  // Render pick marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (pickMarkerRef.current) {
      pickMarkerRef.current.remove();
      pickMarkerRef.current = null;
    }
    if (pickLocation) {
      const el = document.createElement("div");
      el.className =
        "w-7 h-7 rounded-full bg-red-600 border-4 border-white shadow-lg flex items-center justify-center text-white text-xs font-bold";
      el.textContent = "📍";
      pickMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([pickLocation.lng, pickLocation.lat])
        .addTo(map);
      map.flyTo({ center: [pickLocation.lng, pickLocation.lat], zoom: 11, duration: 500 });
    }
  }, [pickLocation]);

  // Render issue + resource markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    if (showResources) {
      for (const r of resources) {
        if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) continue;
        const meta = RESOURCE_STATUS_META[r.status];
        const el = document.createElement("button");
        el.type = "button";
        el.title = `${r.name} (${r.owner_name})`;
        el.style.width = r.is_borrowed ? "26px" : "20px";
        el.style.height = r.is_borrowed ? "26px" : "20px";
        el.style.borderRadius = "6px";
        el.style.backgroundColor = meta.dot;
        el.style.border = r.is_borrowed ? "3px solid #FEF3C7" : "2px solid #FFFFFF";
        el.style.boxShadow = "0 2px 6px rgba(15,23,42,0.35)";
        el.style.cursor = "pointer";
        el.style.display = "flex";
        el.style.alignItems = "center";
        el.style.justifyContent = "center";
        el.style.color = "#FFFFFF";
        el.style.fontSize = "11px";
        el.style.fontWeight = "700";
        el.textContent =
          r.category === "water_source"
            ? "น้ำ"
            : r.is_borrowed
              ? "ยืม"
              : "ท";

        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectResource?.(r);
        });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([r.longitude, r.latitude])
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
              ? "#EA580C"
              : "#CA8A04";

        const isSelected = selectedIssueId === issue.id;
        const el = document.createElement("button");
        el.type = "button";
        el.title = `${issue.title} (น้ำเหลือ ${issue.water_days_remaining} วัน)`;
        el.style.padding = "4px 9px";
        el.style.borderRadius = "9999px";
        el.style.backgroundColor = bg;
        el.style.color = "#FFFFFF";
        el.style.fontWeight = "700";
        el.style.fontSize = "12px";
        el.style.border = isSelected ? "3px solid #0F172A" : "2px solid #FFFFFF";
        el.style.boxShadow = isSelected
          ? "0 0 0 4px rgba(220,38,38,0.3), 0 4px 12px rgba(0,0,0,0.35)"
          : "0 3px 10px rgba(0,0,0,0.3)";
        el.style.cursor = "pointer";
        el.style.whiteSpace = "nowrap";
        el.textContent = isResolved
          ? "✓ แก้ไขแล้ว"
          : `💧 ${issue.water_days_remaining} วัน`;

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
    onSelectIssue,
    onSelectResource,
  ]);

  // Fly to selected issue
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedIssueId) return;
    const hit = issues.find((i) => i.id === selectedIssueId);
    if (hit) {
      map.flyTo({
        center: [hit.longitude, hit.latitude],
        zoom: Math.max(map.getZoom(), 10.5),
        duration: 600,
      });
    }
  }, [selectedIssueId, issues]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${heightClass}`}
    >
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-2 rounded-xl bg-white/95 px-3 py-2 text-xs font-medium text-slate-700 shadow-md backdrop-blur">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full bg-red-600" />
          น้ำเหลือ &lt; 7 วัน (วิกฤต)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full bg-orange-600" />
          7–15 วัน (เร่งด่วน)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded bg-emerald-600" />
          ทรัพยากรพร้อมใช้
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded bg-amber-600" />
          ถูกยืมไปช่วยพื้นที่อื่น
        </span>
      </div>
    </div>
  );
}
