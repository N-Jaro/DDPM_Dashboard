import type { FeatureCollection } from "geojson";
import boundaryUrl from "./khon_kaen_boundary.geojson?url";

let boundaryDataPromise: Promise<FeatureCollection> | null = null;

export function loadProvinceBoundary(): Promise<FeatureCollection> {
  if (!boundaryDataPromise) {
    boundaryDataPromise = fetch(boundaryUrl)
      .then((response) => {
        if (!response.ok) {
          throw new Error(
            `Failed to load province boundary: ${response.status}`,
          );
        }

        return response.json() as Promise<unknown>;
      })
      .then((data) => {
        if (
          !data ||
          typeof data !== "object" ||
          !("type" in data) ||
          data.type !== "FeatureCollection" ||
          !("features" in data) ||
          !Array.isArray(data.features)
        ) {
          throw new Error("Invalid province boundary GeoJSON.");
        }

        return data as FeatureCollection;
      })
      .catch((error: unknown) => {
        boundaryDataPromise = null;
        throw error;
      });
  }

  return boundaryDataPromise;
}
