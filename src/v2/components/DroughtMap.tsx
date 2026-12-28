import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useAuth } from "../AuthContext";
import {
  RESOURCE_STATUS_META,
  type DroughtIssue,
  type ResourceRecord,
} from "../types";
import { haversineKm } from "../utils/geo";

export interface ResourceHub {
  key: string;
  label: string;
  districtCode: string | null;
  subdistrictCode: string | null;
  lat: number;
  lng: number;
  resources: ResourceRecord[];
  availableCount: number;
  borrowedInCount: number;
  inUseCount: number;
}

interface DroughtMapProps {
  issues: DroughtIssue[];
  resources: ResourceRecord[];
  showIssues?: boolean;
  showResources?: boolean;
  showResolved?: boolean;
  resolvedCount?: number;
  activeIssueCount?: number;
  onToggleIssues?: () => void;
  onToggleResources?: () => void;
  onToggleResolved?: () => void;
  selectedIssueId?: number | null;
  selectedResourceId?: string | null;
  selectedHubKey?: string | null;
  onSelectIssue?: (issue: DroughtIssue) => void;
  onSelectResource?: (resource: ResourceRecord) => void;
  onSelectHub?: (hub: ResourceHub) => void;
  heightClass?: string;
  fillHeight?: boolean;
}

interface BoundaryFeature {
  type: "Feature";
  properties: {
    districtCode: string;
    subdistrictCode: string;
    amphoeTh: string;
    tambonTh: string;
    constituency?: number;
    areaTone?: "critical" | "urgent" | "ready" | "normal";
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
      id: "clean-bg",
      type: "background",
      paint: {
        "background-color": "#EEF2F6",
      },
    },
    {
      id: "osm-tiles",
      type: "raster",
      source: "osm",
      minzoom: 0,
      maxzoom: 19,
      layout: {
        visibility: "none",
      },
      paint: {
        "raster-opacity": 0.55,
        "raster-saturation": -0.75,
        "raster-brightness-min": 0.12,
      },
    },
  ],
};

const DROPLET_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5C12 2.5 5 10.2 5 15a7 7 0 0 0 14 0c0-4.8-7-12.5-7-12.5z"/></svg>`;
const HUB_TRUCK_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="14" height="11" rx="1"/><polygon points="15 8 19.5 8 23 11.5 23 15 15 15 15 8"/><circle cx="5.5" cy="18" r="2.2"/><circle cx="18.5" cy="18" r="2.2"/></svg>`;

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
  showResolved = false,
  resolvedCount = 0,
  activeIssueCount,
  onToggleIssues,
  onToggleResources,
  onToggleResolved,
  selectedIssueId = null,
  selectedResourceId = null,
  selectedHubKey = null,
  onSelectIssue,
  onSelectResource,
  onSelectHub,
  heightClass = "h-[540px]",
  fillHeight = false,
}: DroughtMapProps) {
  const { user } = useAuth();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapReadyRef = useRef(false);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const boundariesRef = useRef<BoundaryCollection | null>(null);
  const hadSelectionRef = useRef(false);
  const [boundariesLoaded, setBoundariesLoaded] = useState(false);
  const [hoverArea, setHoverArea] = useState<string>("");
  const [mapZoom, setMapZoom] = useState<number>(KHON_KAEN_ZOOM);
  const [layersOpen, setLayersOpen] = useState(false);
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [showRoadBasemap, setShowRoadBasemap] = useState(false);
  const [showConstituencies, setShowConstituencies] = useState(false);
  const constituencyMarkersRef = useRef<maplibregl.Marker[]>([]);

  // Build exact boundary centroid lookup (subdistrictCode -> [lng,lat], districtCode -> [lng,lat])
  const centroids = useMemo(() => {
    const subCenters = new Map<string, { lat: number; lng: number; label: string }>();
    const distFeatures = new Map<string, BoundaryFeature[]>();
    const data = boundariesRef.current;
    if (!data) return { subCenters, distCenters: new Map<string, { lat: number; lng: number; label: string }>() };

    for (const f of data.features) {
      const b = computeFeaturesBounds([f]);
      if (b) {
        const c = b.getCenter();
        subCenters.set(f.properties.subdistrictCode, {
          lat: c.lat,
          lng: c.lng,
          label: `ต.${f.properties.tambonTh} อ.${f.properties.amphoeTh}`,
        });
      }
      const list = distFeatures.get(f.properties.districtCode) || [];
      list.push(f);
      distFeatures.set(f.properties.districtCode, list);
    }

    const distCenters = new Map<string, { lat: number; lng: number; label: string }>();
    for (const [dCode, feats] of distFeatures.entries()) {
      const b = computeFeaturesBounds(feats);
      if (b) {
        const c = b.getCenter();
        distCenters.set(dCode, {
          lat: c.lat,
          lng: c.lng,
          label: `อ.${feats[0].properties.amphoeTh}`,
        });
      }
    }
    return { subCenters, distCenters };
  }, [boundariesLoaded]);

  // Separate fixed Water Sources from mobile Resource Hubs grouped by administrative boundary
  const { waterSources, hubs } = useMemo(() => {
    const ws: ResourceRecord[] = [];
    const hubMap = new Map<string, ResourceHub>();

    for (const r of resources) {
      if (r.category === "water_source") {
        ws.push(r);
        continue;
      }

      // Group mobile equipment into 1 clean Hub per Amphoe (or Tambon if borrowed/tambon-owned)
      const isSpecificTambon =
        Boolean(r.current_subdistrict_code) &&
        (r.is_borrowed || r.owner_level === "tambon");
      const key = isSpecificTambon
        ? `sub:${r.current_subdistrict_code}`
        : r.current_district_code
          ? `dist:${r.current_district_code}`
          : r.owner_district_code
            ? `dist:${r.owner_district_code}`
            : `loc:${r.current_location_label}`;

      let hub = hubMap.get(key);
      if (!hub) {
        const subCenter = r.current_subdistrict_code
          ? centroids.subCenters.get(r.current_subdistrict_code)
          : undefined;
        const distCenter = (r.current_district_code || r.owner_district_code)
          ? centroids.distCenters.get(
              (r.current_district_code || r.owner_district_code)!,
            )
          : undefined;

        const chosen = isSpecificTambon
          ? subCenter || distCenter
          : distCenter || subCenter;

        const fallbackLabel = isSpecificTambon
          ? r.current_subdistrict_name
            ? `${r.current_subdistrict_name} อ.${r.current_district_name || ""}`
            : r.current_location_label
          : r.current_district_name
            ? `อ.${r.current_district_name}`
            : r.current_location_label;

        hub = {
          key,
          label: chosen?.label || fallbackLabel,
          districtCode: r.current_district_code || r.owner_district_code,
          subdistrictCode: isSpecificTambon ? r.current_subdistrict_code : null,
          lat: chosen?.lat ?? r.latitude,
          lng: chosen?.lng ?? r.longitude,
          resources: [],
          availableCount: 0,
          borrowedInCount: 0,
          inUseCount: 0,
        };
        hubMap.set(key, hub);
      }

      hub.resources.push(r);
      if (r.status === "available") hub.availableCount += 1;
      if (r.is_borrowed) hub.borrowedInCount += 1;
      if (r.status === "in_use") hub.inUseCount += 1;
    }

    return { waterSources: ws, hubs: [...hubMap.values()] };
  }, [resources, centroids]);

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

  // Initialize map + load Khon Kaen boundaries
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

    map.on("zoomend", () => {
      setMapZoom(map.getZoom());
    });

    map.on("load", async () => {
      mapReadyRef.current = true;

      try {
        const resp = await fetch("/data/khon_kaen_boundaries.geojson");
        if (resp.ok) {
          const data = (await resp.json()) as BoundaryCollection;
          boundariesRef.current = data;

          map.addSource("kk-boundaries", {
            type: "geojson",
            data: data as unknown as maplibregl.GeoJSONSourceSpecification["data"],
          });

          // Choropleth fill: crisp white province silhouette on clean canvas, translucent when road basemap is ON
          map.addLayer({
            id: "kk-tambon-fill",
            type: "fill",
            source: "kk-boundaries",
            paint: {
              "fill-color": [
                "match",
                ["get", "areaTone"],
                "critical",
                "#FEE2E2",
                "urgent",
                "#FEF3C7",
                "ready",
                "#ECFDF5",
                "#FFFFFF",
              ],
              "fill-opacity": 0.96,
            },
          });

          // Highlight logged-in officer's boundary
          if (user?.role === "tambon_officer" && user.subdistrictCode) {
            map.addLayer({
              id: "kk-user-area-line",
              type: "line",
              source: "kk-boundaries",
              filter: ["==", ["get", "subdistrictCode"], user.subdistrictCode],
              paint: { "line-color": "#0F2942", "line-width": 3 },
            });
          } else if (user?.role === "amphoe_officer" && user.districtCode) {
            map.addLayer({
              id: "kk-user-area-line",
              type: "line",
              source: "kk-boundaries",
              filter: ["==", ["get", "districtCode"], user.districtCode],
              paint: { "line-color": "#0F2942", "line-width": 2.4 },
            });
          }

          // MP Election Constituency overlay (11 constituencies — toggleable for Head Officer)
          map.addLayer({
            id: "kk-constituency-fill",
            type: "fill",
            source: "kk-boundaries",
            layout: { visibility: "none" },
            paint: {
              "fill-color": [
                "match",
                ["get", "constituency"],
                1, "#6366F1",
                2, "#0EA5E9",
                3, "#10B981",
                4, "#F59E0B",
                5, "#EC4899",
                6, "#8B5CF6",
                7, "#14B8A6",
                8, "#F97316",
                9, "#3B82F6",
                10, "#84CC16",
                11, "#E11D48",
                "#94A3B8",
              ],
              "fill-opacity": 0.22,
            },
          });

          // Clean Tambon outlines
          map.addLayer({
            id: "kk-tambon-outline",
            type: "line",
            source: "kk-boundaries",
            paint: {
              "line-color": "#94A3B8",
              "line-width": [
                "interpolate",
                ["linear"],
                ["zoom"],
                7.5,
                0.75,
                10,
                1.2,
                12,
                1.6,
              ],
              "line-opacity": 0.85,
            },
          });

          map.on("mousemove", "kk-tambon-fill", (e) => {
            const props = e.features?.[0]?.properties as
              | { tambonTh?: string; amphoeTh?: string; constituency?: number }
              | undefined;
            if (props?.tambonTh || props?.amphoeTh) {
              const cTag = props.constituency
                ? ` · เขต สส. ${props.constituency}`
                : "";
              setHoverArea(
                `ต.${props.tambonTh || ""} · อ.${props.amphoeTh || ""}${cTag}`,
              );
            }
          });
          map.on("mouseleave", "kk-tambon-fill", () => setHoverArea(""));

          focusUserArea(map, data, false);
          setBoundariesLoaded(true);
        }
      } catch {
        // ignore
      }

      const createArrowImage = (fill: string) => {
        const size = 28;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.beginPath();
          ctx.moveTo(6, 5);
          ctx.lineTo(23, 14);
          ctx.lineTo(6, 23);
          ctx.lineTo(10.5, 14);
          ctx.closePath();
          ctx.lineJoin = "round";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#FFFFFF";
          ctx.stroke();
          ctx.fillStyle = fill;
          ctx.fill();
        }
        return ctx?.getImageData(0, 0, size, size);
      };

      const orangeArrow = createArrowImage("#D97706");
      const greenArrow = createArrowImage("#059669");
      if (orangeArrow && !map.hasImage("arrow-orange")) {
        map.addImage("arrow-orange", orangeArrow, { pixelRatio: 2 });
      }
      if (greenArrow && !map.hasImage("arrow-green")) {
        map.addImage("arrow-green", greenArrow, { pixelRatio: 2 });
      }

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
          "line-width": ["get", "width"],
          "line-dasharray": [3, 2],
          "line-opacity": 0.9,
        },
      });
      map.addLayer({
        id: "connector-arrows-layer",
        type: "symbol",
        source: "connector-lines",
        filter: ["==", ["get", "arrow"], "arrow-orange"],
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 68,
          "icon-image": ["get", "arrow"],
          "icon-size": 0.9,
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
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

  // Update choropleth polygon shading whenever issues/resources change
  useEffect(() => {
    const map = mapRef.current;
    const data = boundariesRef.current;
    if (!map || !data || !mapReadyRef.current) return;
    const src = map.getSource("kk-boundaries") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    const criticalSubs = new Set<string>();
    const urgentSubs = new Set<string>();
    for (const iss of issues) {
      if (iss.status === "resolved") continue;
      if (iss.water_days_remaining < 7) criticalSubs.add(iss.subdistrict_code);
      else if (iss.water_days_remaining <= 15) urgentSubs.add(iss.subdistrict_code);
    }

    const readySubs = new Set<string>();
    const readyDists = new Set<string>();
    for (const r of resources) {
      if (r.status === "available") {
        if (r.current_subdistrict_code) readySubs.add(r.current_subdistrict_code);
        else if (r.current_district_code) readyDists.add(r.current_district_code);
      }
    }

    const updated: BoundaryCollection = {
      type: "FeatureCollection",
      features: data.features.map((f) => {
        const sub = f.properties.subdistrictCode;
        const dist = f.properties.districtCode;
        let areaTone: "critical" | "urgent" | "ready" | "normal" = "normal";
        if (criticalSubs.has(sub)) areaTone = "critical";
        else if (urgentSubs.has(sub)) areaTone = "urgent";
        else if (readySubs.has(sub) || readyDists.has(dist)) areaTone = "ready";
        return {
          ...f,
          properties: { ...f.properties, areaTone },
        };
      }),
    };
    src.setData(updated as unknown as maplibregl.GeoJSONSourceSpecification["data"]);
  }, [issues, resources, boundariesLoaded]);

  // Draw center-to-center flow lines:
  // 1. Active cross-boundary borrows (amber dashed: Owner Hub -> Current Location)
  // 2. Selected Issue -> Top 3 nearest available Hubs (emerald dashed)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const src = map.getSource("connector-lines") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!src) return;

    const features: Array<{
      type: "Feature";
      properties: { color: string; width: number; arrow: string };
      geometry: { type: "LineString"; coordinates: [number, number][] };
    }> = [];

    // Active borrow flow lines (always show for selected issue's borrowed resources; show all when resources layer is ON)
    for (const r of resources) {
      if (!r.is_borrowed) continue;
      if (!showResources && (!selectedIssueId || r.borrowed_issue_id !== selectedIssueId)) {
        continue;
      }
      const fromCenter =
        (r.owner_subdistrict_code
          ? centroids.subCenters.get(r.owner_subdistrict_code)
          : undefined) ||
        (r.owner_district_code
          ? centroids.distCenters.get(r.owner_district_code)
          : undefined);
      const linkedIssue = r.borrowed_issue_id
        ? issues.find((i) => i.id === r.borrowed_issue_id)
        : undefined;
      const toCenter =
        (r.current_subdistrict_code
          ? centroids.subCenters.get(r.current_subdistrict_code)
          : undefined) ||
        (r.current_district_code
          ? centroids.distCenters.get(r.current_district_code)
          : undefined);
      const fromLng = fromCenter?.lng ?? r.owner_lng;
      const fromLat = fromCenter?.lat ?? r.owner_lat;
      const toLng = linkedIssue?.longitude ?? toCenter?.lng ?? r.longitude;
      const toLat = linkedIssue?.latitude ?? toCenter?.lat ?? r.latitude;

      if (
        fromLng !== undefined &&
        fromLat !== undefined &&
        (Math.abs(fromLng - toLng) > 0.005 || Math.abs(fromLat - toLat) > 0.005)
      ) {
        features.push({
          type: "Feature",
          properties: {
            color: "#D97706",
            width: selectedIssueId && r.borrowed_issue_id === selectedIssueId ? 3 : 2.2,
            arrow: "arrow-orange",
          },
          geometry: {
            type: "LineString",
            coordinates: [
              [fromLng, fromLat],
              [toLng, toLat],
            ],
          },
        });
      }
    }

    // Selected issue -> top 3 nearest hubs with available resources (only when resources layer is visible)
    if (selectedIssueId && showResources) {
      const issue = issues.find((i) => i.id === selectedIssueId);
      if (issue) {
        const nearestHubs = hubs
          .filter((h) => h.availableCount > 0)
          .map((h) => ({
            hub: h,
            km: haversineKm(issue.latitude, issue.longitude, h.lat, h.lng),
          }))
          .sort((a, b) => a.km - b.km)
          .slice(0, 3);

        for (const { hub } of nearestHubs) {
          features.push({
            type: "Feature",
            properties: { color: "#059669", width: 2.2, arrow: "" },
            geometry: {
              type: "LineString",
              coordinates: [
                [hub.lng, hub.lat],
                [issue.longitude, issue.latitude],
              ],
            },
          });
        }
      }
    }

    src.setData({ type: "FeatureCollection", features });
  }, [
    selectedIssueId,
    issues,
    resources,
    hubs,
    showResources,
    centroids,
    boundariesLoaded,
  ]);

  // Render Boundary Hub Badges + Fixed Water Sources + Drought Issue Pills
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const selectedIssue = selectedIssueId
      ? issues.find((i) => i.id === selectedIssueId)
      : null;

    const nearestHubDist = new Map<string, number>();
    if (selectedIssue) {
      hubs
        .filter((h) => h.availableCount > 0)
        .map((h) => ({
          key: h.key,
          km: haversineKm(
            selectedIssue.latitude,
            selectedIssue.longitude,
            h.lat,
            h.lng,
          ),
        }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 3)
        .forEach((x) => nearestHubDist.set(x.key, x.km));
    }

    if (showResources) {
      // 1. Clean Boundary Resource Hubs (1 badge per Amphoe/Tambon!)
      for (const hub of hubs) {
        const nearKm = nearestHubDist.get(hub.key);
        const isSel = selectedHubKey === hub.key;
        const hasAvail = hub.availableCount > 0;
        const hasBorrowed = hub.borrowedInCount > 0;

        const el = document.createElement("button");
        el.type = "button";
        el.title = `${hub.label} — พร้อมใช้ ${hub.availableCount} / ทั้งหมด ${hub.resources.length} รายการ`;
        el.style.display = "inline-flex";
        el.style.alignItems = "center";
        el.style.gap = "5px";
        el.style.padding = "4px 9px";
        el.style.borderRadius = "10px";
        el.style.backgroundColor = nearKm !== undefined
          ? "#047857"
          : isSel
            ? "#0F2942"
            : "#FFFFFF";
        el.style.color =
          nearKm !== undefined || isSel ? "#FFFFFF" : "#0F2942";
        el.style.fontSize = "11px";
        el.style.fontWeight = "600";
        el.style.border =
          nearKm !== undefined
            ? "2px solid #FFFFFF"
            : hasBorrowed
              ? "2px solid #D97706"
              : hasAvail
                ? "1.5px solid #059669"
                : "1.5px solid #94A3B8";
        el.style.boxShadow =
          nearKm !== undefined
            ? "0 0 0 3px rgba(5,150,105,0.28), 0 3px 8px rgba(15,23,42,0.28)"
            : "0 2px 6px rgba(15,23,42,0.2)";
        el.style.cursor = "pointer";
        el.style.whiteSpace = "nowrap";

        const badgeColor = hasBorrowed
          ? "#D97706"
          : hasAvail
            ? "#059669"
            : "#64748B";
        const countLabel =
          nearKm !== undefined
            ? `${hub.availableCount} พร้อมใช้ · ${nearKm} กม.`
            : `${hub.availableCount}/${hub.resources.length}`;

        el.innerHTML = `<span style="display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:5px;background:${nearKm !== undefined || isSel ? "rgba(255,255,255,0.2)" : badgeColor};color:#fff;">${HUB_TRUCK_SVG}</span><span>${countLabel}</span>`;

        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectHub?.(hub);
        });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([hub.lng, hub.lat])
          .addTo(map);
        markersRef.current.push(marker);
      }

      // 2. Physical Water Sources (stay at true GPS coordinates, show % remaining!)
      for (const ws of waterSources) {
        if (!Number.isFinite(ws.latitude) || !Number.isFinite(ws.longitude))
          continue;
        const pct = ws.water_percent;
        const bg =
          pct !== null && pct !== undefined
            ? pct < 20
              ? "#DC2626"
              : pct < 50
                ? "#D97706"
                : "#0284C7"
            : "#0284C7";
        const isSel = selectedResourceId === ws.id;
        const el = document.createElement("button");
        el.type = "button";
        const volText =
          ws.water_current_m3 !== null && ws.water_current_m3 !== undefined
            ? `เหลือ ${Number(ws.water_current_m3).toLocaleString()} ลบ.ม.${pct !== null && pct !== undefined ? ` (${pct}%)` : ""}`
            : pct !== null && pct !== undefined
              ? `เหลือ ${pct}%`
              : RESOURCE_STATUS_META[ws.status].label;
        el.title = `${ws.name} — ${volText} · ${ws.owner_name}`;
        el.style.display = "inline-flex";
        el.style.alignItems = "center";
        el.style.gap = "3px";
        el.style.padding = pct !== null && pct !== undefined ? "3px 7px" : "5px";
        el.style.borderRadius = "9999px";
        el.style.backgroundColor = bg;
        el.style.color = "#FFFFFF";
        el.style.fontSize = "11px";
        el.style.fontWeight = "600";
        el.style.border = isSel ? "2.5px solid #0F2942" : "2px solid #FFFFFF";
        el.style.boxShadow = "0 2px 6px rgba(15,23,42,0.3)";
        el.style.cursor = "pointer";
        el.style.whiteSpace = "nowrap";
        el.innerHTML =
          pct !== null && pct !== undefined
            ? `${DROPLET_SVG}<span>${pct}%</span>`
            : DROPLET_SVG;

        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectResource?.(ws);
        });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([ws.longitude, ws.latitude])
          .addTo(map);
        markersRef.current.push(marker);
      }
    }

    // 3. Zoom-Aware Mooban / Tambon Drought Issue Pins
    // Province zoom (< 10.2): group 2+ issues in the same Tambon into 1 Tambon summary pill (click zooms in!)
    // Tambon/Amphoe zoom (>= 10.2): show every individual Mooban pin at its true village GPS
    if (showIssues) {
      const bySub = new Map<string, DroughtIssue[]>();
      for (const issue of issues) {
        if (!Number.isFinite(issue.latitude) || !Number.isFinite(issue.longitude))
          continue;
        const list = bySub.get(issue.subdistrict_code) || [];
        list.push(issue);
        bySub.set(issue.subdistrict_code, list);
      }

      const renderSingleIssue = (issue: DroughtIssue, lng: number, lat: number) => {
        const isResolved = issue.status === "resolved";
        const isPendingVerify =
          !isResolved && (issue.verification_status ?? "pending") === "pending";
        const bg = isResolved
          ? "#059669"
          : issue.water_days_remaining < 7
            ? "#DC2626"
            : issue.water_days_remaining <= 15
              ? "#EA580C"
              : "#EAB308";
        const fg =
          !isResolved && issue.water_days_remaining > 15 ? "#422006" : "#FFFFFF";
        const pendingFg =
          !isResolved && issue.water_days_remaining > 15 ? "#A16207" : bg;

        const isSelected = selectedIssueId === issue.id;
        const mooMatch = issue.village_name.match(/(?:หมู่|ม\.?)\s*\d+/);
        const shortPrefix = mapZoom >= 10.2 && mooMatch ? `${mooMatch[0]} · ` : "";

        const el = document.createElement("button");
        el.type = "button";
        el.title = `${isPendingVerify ? "[รอโทรยืนยัน] " : ""}${issue.village_name ? issue.village_name + " · " : ""}${issue.subdistrict_name} อ.${issue.district_name} — น้ำเหลือ ${issue.water_days_remaining} วัน`;
        el.style.padding = "5px 11px";
        el.style.borderRadius = "9999px";
        el.style.backgroundColor = isPendingVerify ? "#FFFFFF" : bg;
        el.style.color = isPendingVerify ? pendingFg : fg;
        el.style.fontWeight = "700";
        el.style.fontSize = "12px";
        el.style.border = isSelected
          ? "2.5px solid #0F2942"
          : isPendingVerify
            ? `2px dashed ${bg}`
            : "2px solid #FFFFFF";
        el.style.boxShadow = isSelected
          ? "0 0 0 4px rgba(15,41,66,0.25), 0 4px 12px rgba(15,23,42,0.35)"
          : "0 2px 8px rgba(15,23,42,0.26)";
        el.style.cursor = "pointer";
        el.style.whiteSpace = "nowrap";
        el.textContent = isResolved
          ? "แก้ไขแล้ว"
          : isPendingVerify
            ? `รอตรวจ · ${issue.water_days_remaining} วัน`
            : `${shortPrefix}เหลือ ${issue.water_days_remaining} วัน`;

        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectIssue?.(issue);
        });

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([lng, lat])
          .addTo(map);
        markersRef.current.push(marker);
      };

      for (const [subCode, list] of bySub.entries()) {
        if (list.length >= 2 && mapZoom < 10.2) {
          // Cluster multiple Mooban issues into 1 clean Tambon pill at province zoom
          const minDays = Math.min(...list.map((i) => i.water_days_remaining));
          const bg =
            minDays < 7 ? "#DC2626" : minDays <= 15 ? "#EA580C" : "#EAB308";
          const center = centroids.subCenters.get(subCode);
          const avgLng =
            center?.lng ??
            list.reduce((s, i) => s + i.longitude, 0) / list.length;
          const avgLat =
            center?.lat ??
            list.reduce((s, i) => s + i.latitude, 0) / list.length;

          const el = document.createElement("button");
          el.type = "button";
          el.title = `${list[0].subdistrict_name} อ.${list[0].district_name} — ${list.length} หมู่บ้าน (คลิกเพื่อซูมดูรายหมู่บ้าน)`;
          el.style.padding = "5px 11px";
          el.style.borderRadius = "9999px";
          el.style.backgroundColor = bg;
          el.style.color = minDays > 15 ? "#422006" : "#FFFFFF";
          el.style.fontWeight = "600";
          el.style.fontSize = "12px";
          el.style.border = "2px solid #FFFFFF";
          el.style.boxShadow =
            "0 0 0 3px rgba(220,38,38,0.22), 0 3px 10px rgba(15,23,42,0.35)";
          el.style.cursor = "pointer";
          el.style.whiteSpace = "nowrap";
          el.textContent = `${list.length} หมู่บ้าน · ต่ำสุด ${minDays} วัน`;

          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            map.flyTo({ center: [avgLng, avgLat], zoom: 11.6, duration: 550 });
          });

          const marker = new maplibregl.Marker({ element: el })
            .setLngLat([avgLng, avgLat])
            .addTo(map);
          markersRef.current.push(marker);
        } else {
          // Render individual Mooban pins (with tiny offset only if two issues share exact coords)
          const seen = new Map<string, number>();
          for (const issue of list) {
            const cKey = `${issue.latitude.toFixed(4)},${issue.longitude.toFixed(4)}`;
            const dup = seen.get(cKey) || 0;
            seen.set(cKey, dup + 1);
            const offset = dup === 0 ? 0 : 0.003 * dup;
            renderSingleIssue(
              issue,
              issue.longitude + offset,
              issue.latitude + offset * 0.6,
            );
          }
        }
      }
    }
  }, [
    issues,
    hubs,
    waterSources,
    showIssues,
    showResources,
    selectedIssueId,
    selectedResourceId,
    selectedHubKey,
    mapZoom,
    centroids,
    onSelectIssue,
    onSelectResource,
    onSelectHub,
  ]);

  // Toggle boundary visibility dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    const vis = showBoundaries ? "visible" : "none";
    for (const id of ["kk-tambon-fill", "kk-tambon-outline", "kk-user-area-line"]) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", vis);
      }
    }
  }, [showBoundaries, boundariesLoaded]);

  // Toggle road basemap vs ultra-clean Khon Kaen silhouette canvas
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReadyRef.current) return;
    if (map.getLayer("osm-tiles")) {
      map.setLayoutProperty(
        "osm-tiles",
        "visibility",
        showRoadBasemap ? "visible" : "none",
      );
    }
    if (map.getLayer("kk-tambon-fill")) {
      if (showRoadBasemap) {
        map.setPaintProperty("kk-tambon-fill", "fill-color", [
          "match",
          ["get", "areaTone"],
          "critical",
          "#DC2626",
          "urgent",
          "#D97706",
          "ready",
          "#059669",
          "#0F2942",
        ]);
        map.setPaintProperty("kk-tambon-fill", "fill-opacity", [
          "match",
          ["get", "areaTone"],
          "critical",
          0.24,
          "urgent",
          0.18,
          "ready",
          0.12,
          0.03,
        ]);
      } else {
        map.setPaintProperty("kk-tambon-fill", "fill-color", [
          "match",
          ["get", "areaTone"],
          "critical",
          "#FEE2E2",
          "urgent",
          "#FEF3C7",
          "ready",
          "#ECFDF5",
          "#FFFFFF",
        ]);
        map.setPaintProperty("kk-tambon-fill", "fill-opacity", 0.96);
      }
    }
  }, [showRoadBasemap, boundariesLoaded]);

  // Toggle MP Election Constituency overlay + floating เขต 1..11 labels
  useEffect(() => {
    const map = mapRef.current;
    const data = boundariesRef.current;
    constituencyMarkersRef.current.forEach((m) => m.remove());
    constituencyMarkersRef.current = [];
    if (!map || !mapReadyRef.current) return;

    if (map.getLayer("kk-constituency-fill")) {
      map.setLayoutProperty(
        "kk-constituency-fill",
        "visibility",
        showConstituencies ? "visible" : "none",
      );
    }

    if (showConstituencies && data) {
      const byConst = new Map<number, BoundaryFeature[]>();
      for (const f of data.features) {
        const c = f.properties.constituency;
        if (!c) continue;
        const list = byConst.get(c) || [];
        list.push(f);
        byConst.set(c, list);
      }
      for (const [num, feats] of byConst.entries()) {
        const b = computeFeaturesBounds(feats);
        if (!b) continue;
        const center = b.getCenter();
        const el = document.createElement("div");
        el.style.pointerEvents = "none";
        el.style.padding = "2px 8px";
        el.style.borderRadius = "9999px";
        el.style.backgroundColor = "rgba(15, 41, 66, 0.85)";
        el.style.color = "#FFFFFF";
        el.style.fontSize = "11px";
        el.style.fontWeight = "600";
        el.style.border = "1px solid rgba(255,255,255,0.7)";
        el.style.boxShadow = "0 1px 4px rgba(15,23,42,0.25)";
        el.style.whiteSpace = "nowrap";
        el.textContent = `เขต ${num}`;

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([center.lng, center.lat])
          .addTo(map);
        constituencyMarkersRef.current.push(marker);
      }
    }
  }, [showConstituencies, boundariesLoaded]);

  // Smooth pan to selected item, or zoom back out to initial user area when selection is cleared
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const hasAny = Boolean(
      selectedIssueId || selectedHubKey || selectedResourceId,
    );
    if (selectedIssueId) {
      const hit = issues.find((i) => i.id === selectedIssueId);
      if (hit) {
        map.flyTo({
          center: [hit.longitude, hit.latitude],
          zoom: Math.max(map.getZoom(), 9.8),
          duration: 500,
        });
      }
    } else if (selectedHubKey) {
      const hub = hubs.find((h) => h.key === selectedHubKey);
      if (hub) {
        map.flyTo({
          center: [hub.lng, hub.lat],
          zoom: Math.max(map.getZoom(), 10.2),
          duration: 500,
        });
      }
    } else if (selectedResourceId) {
      const res = resources.find((r) => r.id === selectedResourceId);
      if (res && Number.isFinite(res.latitude) && Number.isFinite(res.longitude)) {
        map.flyTo({
          center: [res.longitude, res.latitude],
          zoom: Math.max(map.getZoom(), 11.2),
          duration: 500,
        });
      }
    } else if (!hasAny && hadSelectionRef.current && boundariesRef.current) {
      focusUserArea(map, boundariesRef.current, true);
    }
    hadSelectionRef.current = hasAny;
  }, [selectedIssueId, selectedHubKey, selectedResourceId, issues, hubs, resources]);

  const isLocalOfficer =
    user?.role === "tambon_officer" || user?.role === "amphoe_officer";

  return (
    <div
      className={`w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs ${
        fillHeight ? "flex h-full flex-col" : ""
      }`}
    >
      <div
        className={`relative w-full bg-slate-100 ${
          fillHeight ? "min-h-[420px] flex-1" : heightClass
        }`}
      >
        <div ref={containerRef} className="h-full w-full" />

        {/* Top-Left: Focus Controls + Hover Area Name */}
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

        {/* Top-Right (left of zoom controls): In-Map Layers Control Popover */}
        {(onToggleIssues || onToggleResources) && (
          <div className="absolute top-3 right-12 z-10">
            <button
              type="button"
              onClick={() => setLayersOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur transition ${
                layersOpen
                  ? "border-[#0F2942] bg-[#0F2942] text-white"
                  : "border-slate-200 bg-white/95 text-slate-800 hover:bg-white"
              }`}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="12 2 2 7 12 12 22 7 12 2" />
                <polyline points="2 17 12 22 22 17" />
                <polyline points="2 12 12 17 22 12" />
              </svg>
              <span>ชั้นข้อมูล</span>
            </button>

            {layersOpen && (
              <div className="mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-semibold text-slate-900">
                    เปิด / ปิดชั้นข้อมูลแผนที่
                  </span>
                  <button
                    type="button"
                    onClick={() => setLayersOpen(false)}
                    aria-label="ปิดชั้นข้อมูล"
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>

                {onToggleIssues && (
                  <button
                    type="button"
                    onClick={onToggleIssues}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
                      <span>
                        จุดแจ้งเหตุภัยแล้ง ({activeIssueCount ?? issues.length})
                      </span>
                    </span>
                    <span
                      className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                        showIssues ? "bg-[#0F2942] justify-end" : "bg-slate-200 justify-start"
                      }`}
                    >
                      <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>
                )}

                {onToggleResources && (
                  <button
                    type="button"
                    onClick={onToggleResources}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <span className="h-2.5 w-2.5 rounded bg-emerald-600" />
                      <span>ทรัพยากรและแหล่งน้ำ ({resources.length})</span>
                    </span>
                    <span
                      className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                        showResources ? "bg-[#0F2942] justify-end" : "bg-slate-200 justify-start"
                      }`}
                    >
                      <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>
                )}

                {onToggleResolved && resolvedCount > 0 && (
                  <button
                    type="button"
                    onClick={onToggleResolved}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                      <span>จุดที่แก้ไขแล้ว ({resolvedCount})</span>
                    </span>
                    <span
                      className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                        showResolved ? "bg-emerald-600 justify-end" : "bg-slate-200 justify-start"
                      }`}
                    >
                      <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowConstituencies((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50"
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500" />
                    <span>เขตเลือกตั้ง สส. (11 เขต)</span>
                  </span>
                  <span
                    className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                      showConstituencies
                        ? "bg-indigo-600 justify-end"
                        : "bg-slate-200 justify-start"
                    }`}
                  >
                    <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowRoadBasemap((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50"
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-xs border border-slate-400 bg-slate-200" />
                    <span>แผนที่ถนน (OSM)</span>
                  </span>
                  <span
                    className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                      showRoadBasemap
                        ? "bg-[#0F2942] justify-end"
                        : "bg-slate-200 justify-start"
                    }`}
                  >
                    <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowBoundaries((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50"
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-xs border border-slate-500 bg-slate-100" />
                    <span>ขอบเขตตำบล / อำเภอ</span>
                  </span>
                  <span
                    className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                      showBoundaries ? "bg-[#0F2942] justify-end" : "bg-slate-200 justify-start"
                    }`}
                  >
                    <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Attached Visual Legend Bar (1:1 matching real map symbols + polygon fill colors) */}
      <div className="border-t border-slate-200/80 bg-slate-50/80 px-4 py-2.5 space-y-2">
        {/* Row 1: Polygon Area Fill Colors */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600">
          <span className="font-semibold text-slate-500">สีพื้นที่ตำบล:</span>
          {showConstituencies ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-indigo-700">
              <span className="inline-flex h-3.5 w-3.5 rounded-xs bg-indigo-500/40 border border-indigo-400" />
              กำลังแสดงสีแบ่งตามเขตเลือกตั้ง สส. 1–11
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3.5 w-3.5 rounded-xs border border-red-300 bg-[#FEE2E2]" />
                <span>วิกฤต (&lt;7 วัน)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3.5 w-3.5 rounded-xs border border-amber-300 bg-[#FEF3C7]" />
                <span>เร่งด่วน (7–15 วัน)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3.5 w-3.5 rounded-xs border border-emerald-300 bg-[#ECFDF5]" />
                <span>มีทรัพยากรพร้อมใช้</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3.5 w-3.5 rounded-xs border border-slate-300 bg-white" />
                <span>ปกติ</span>
              </span>
            </>
          )}
        </div>

        {/* Row 2: Markers & Flow Lines */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-200/60 pt-2 text-[11px] text-slate-700">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white">
              &lt;7 วัน
            </span>
            <span className="font-medium">จุดวิกฤต</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center rounded-full bg-orange-600 px-2 py-0.5 text-[10px] font-semibold text-white">
              7–15 วัน
            </span>
            <span className="font-medium">จุดเร่งด่วน</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center rounded-full bg-yellow-400 px-2 py-0.5 text-[10px] font-semibold text-yellow-950">
              &gt;15 วัน
            </span>
            <span className="font-medium">จุดเฝ้าระวัง</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center rounded-full border-2 border-dashed border-amber-600 bg-white px-2 py-0.2 text-[10px] font-bold text-amber-700">
              รอตรวจ
            </span>
            <span className="font-medium">รอโทรยืนยัน</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-600 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#0F2942]">
              <span
                className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-emerald-600 text-white"
                dangerouslySetInnerHTML={{ __html: HUB_TRUCK_SVG }}
              />
              <span>3/5</span>
            </span>
            <span className="font-medium">ศูนย์ทรัพยากร (พร้อมใช้/ทั้งหมด)</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-white bg-sky-600 text-white shadow-xs"
              dangerouslySetInnerHTML={{ __html: DROPLET_SVG }}
            />
            <span className="font-medium">แหล่งน้ำ</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="inline-block w-5 border-t-2 border-dashed border-amber-600" />
            <span className="font-medium">เส้นยืมข้ามพื้นที่</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="inline-block w-5 border-t-2 border-dashed border-emerald-600" />
            <span className="font-medium">ศูนย์ใกล้จุดเกิดเหตุ</span>
          </div>
        </div>
      </div>
    </div>
  );
}
