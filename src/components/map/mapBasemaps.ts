const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY;

export const BASEMAPS = {
  Streets: `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}`,
  Satellite: `https://api.maptiler.com/maps/hybrid/style.json?key=${MAPTILER_KEY}`,
} as const;

export type BasemapType = keyof typeof BASEMAPS;
