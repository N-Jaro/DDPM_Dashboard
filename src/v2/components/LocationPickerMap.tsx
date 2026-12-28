import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

interface LocationPickerMapProps {
  latitude?: number;
  longitude?: number;
  fallbackLat?: number;
  fallbackLng?: number;
  onChange: (lat: number, lng: number) => void;
  heightClass?: string;
}

const KK_DEFAULT_LAT = 16.4419;
const KK_DEFAULT_LNG = 102.836;

export function LocationPickerMap({
  latitude,
  longitude,
  fallbackLat,
  fallbackLng,
  onChange,
  heightClass = "h-48",
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const activeLat = latitude ?? fallbackLat ?? KK_DEFAULT_LAT;
  const activeLng = longitude ?? fallbackLng ?? KK_DEFAULT_LNG;
  const hasExplicitPoint =
    typeof latitude === "number" && typeof longitude === "number";

  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap",
          },
        },
        layers: [{ id: "osm-layer", type: "raster", source: "osm" }],
      },
      center: [activeLng, activeLat],
      zoom: hasExplicitPoint ? 14 : fallbackLat ? 12 : 9,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-right",
    );

    const pinEl = document.createElement("div");
    pinEl.style.width = "28px";
    pinEl.style.height = "28px";
    pinEl.style.borderRadius = "9999px";
    pinEl.style.backgroundColor = "#DC2626";
    pinEl.style.border = "3px solid #FFFFFF";
    pinEl.style.boxShadow = "0 3px 10px rgba(15,23,42,0.45)";
    pinEl.style.cursor = "grab";
    pinEl.style.display = "flex";
    pinEl.style.alignItems = "center";
    pinEl.style.justifyContent = "center";
    pinEl.innerHTML =
      '<div style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></div>';

    const marker = new maplibregl.Marker({
      element: pinEl,
      draggable: true,
    })
      .setLngLat([activeLng, activeLat])
      .addTo(map);

    marker.on("dragend", () => {
      const ll = marker.getLngLat();
      onChangeRef.current(
        Number(ll.lat.toFixed(6)),
        Number(ll.lng.toFixed(6)),
      );
    });

    map.on("click", (e) => {
      const nextLat = Number(e.lngLat.lat.toFixed(6));
      const nextLng = Number(e.lngLat.lng.toFixed(6));
      marker.setLngLat([nextLng, nextLat]);
      onChangeRef.current(nextLat, nextLng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      marker.remove();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Keep pin & camera synced when village/GPS/subdistrict changes externally
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    const cur = marker.getLngLat();
    const moved =
      Math.abs(cur.lat - activeLat) > 0.00001 ||
      Math.abs(cur.lng - activeLng) > 0.00001;
    if (moved) {
      marker.setLngLat([activeLng, activeLat]);
      map.easeTo({
        center: [activeLng, activeLat],
        zoom: hasExplicitPoint ? Math.max(map.getZoom(), 14) : Math.max(map.getZoom(), 12),
        duration: 450,
      });
    }
  }, [activeLat, activeLng, hasExplicitPoint]);

  return (
    <div className="space-y-1.5">
      <div
        className={`relative w-full overflow-hidden rounded-xl border border-slate-300 bg-slate-100 ${heightClass}`}
      >
        <div ref={containerRef} className="h-full w-full" />
        <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-[#0F2942]/85 px-2.5 py-1 text-[10px] font-medium text-white shadow-xs backdrop-blur-xs">
          แตะบนแผนที่ หรือลากหมุดสีแดงเพื่อปรับตำแหน่ง
        </div>
      </div>
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>
          พิกัดหมุด:{" "}
          <strong className="font-mono text-slate-700">
            {activeLat.toFixed(5)}, {activeLng.toFixed(5)}
          </strong>
        </span>
        <span className="text-[10px] text-emerald-700">
          {hasExplicitPoint ? "ยืนยันพิกัดแล้ว ✓" : "ตำแหน่งอ้างอิงตำบล"}
        </span>
      </div>
    </div>
  );
}
