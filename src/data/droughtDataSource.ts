import type { DroughtDashboardSnapshot } from '../types/DroughtDashboard';
import { demoDroughtSupplementalData } from './droughtSupplementalDemoData';
import { parseResourceDataset, parseVillageRiskDataset } from './droughtDataAdapter';

export interface DroughtDashboardDataSource {
  load(signal?: AbortSignal, forceRefresh?: boolean): Promise<DroughtDashboardSnapshot>;
}

async function loadDemoDashboard(signal?: AbortSignal): Promise<DroughtDashboardSnapshot> {
  const [villageResponse, resourceResponse] = await Promise.all([
    fetch('/data/village-risk-points.json', { signal }),
    fetch('/data/equipment-register-demo.json', { signal }),
  ]);
  if (!villageResponse.ok) {
    throw new Error(`โหลดข้อมูลหมู่บ้าน Demo ไม่สำเร็จ (${villageResponse.status})`);
  }
  if (!resourceResponse.ok) {
    throw new Error(`โหลดทะเบียนสรรพกำลัง Demo ไม่สำเร็จ (${resourceResponse.status})`);
  }

  const [villagePayload, resourcePayload] = await Promise.all([
    villageResponse.json() as Promise<unknown>,
    resourceResponse.json() as Promise<unknown>,
  ]);

  return {
    schemaVersion: 1,
    dataMode: 'demo',
    ...demoDroughtSupplementalData,
    riskPoints: parseVillageRiskDataset(villagePayload),
    resources: parseResourceDataset(resourcePayload),
  };
}

let cachedSnapshot: DroughtDashboardSnapshot | null = null;
let pendingLoad: Promise<DroughtDashboardSnapshot> | null = null;

function loadDashboard(
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<DroughtDashboardSnapshot> {
  if (forceRefresh) {
    cachedSnapshot = null;
    pendingLoad = null;
  }
  if (cachedSnapshot) return Promise.resolve(cachedSnapshot);
  if (pendingLoad) return pendingLoad;

  const request = loadDemoDashboard(signal)
    .then((snapshot) => {
      cachedSnapshot = snapshot;
      return snapshot;
    })
    .catch((error: unknown) => {
      if (pendingLoad === request) pendingLoad = null;
      throw error;
    });
  pendingLoad = request;
  return request;
}

export const droughtDashboardDataSource: DroughtDashboardDataSource = {
  load: loadDashboard,
};
