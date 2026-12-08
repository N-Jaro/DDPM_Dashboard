import type { DroughtDashboardSnapshot } from '../types/DroughtDashboard';

export interface DroughtAreaScope {
  province: string;
  district: string;
  subdistrict: string;
  village: string;
}

const administrativePrefixes = ['จังหวัด', 'จ.', 'อ.', 'ต.', 'บ.', 'บ้าน', 'ม.'];

export function normalizeAreaName(value: string): string {
  let normalized = value.trim();
  let changed = true;
  while (changed) {
    changed = false;
    for (const prefix of administrativePrefixes) {
      if (normalized.startsWith(prefix)) {
        normalized = normalized.slice(prefix.length).trim();
        changed = true;
        break;
      }
    }
  }
  return normalized.replace(/\s+/g, '').toLocaleLowerCase('th-TH');
}

function includesSelection(value: string, selection: string): boolean {
  return !selection || normalizeAreaName(value).includes(normalizeAreaName(selection));
}

function matchesAreaText(value: string, scope: DroughtAreaScope): boolean {
  return includesSelection(value, scope.district)
    && includesSelection(value, scope.subdistrict)
    && includesSelection(value, scope.village);
}

export function filterDroughtDashboard(
  snapshot: DroughtDashboardSnapshot,
  scope: DroughtAreaScope,
): DroughtDashboardSnapshot {
  return {
    ...snapshot,
    riskPoints: snapshot.riskPoints.filter((point) =>
      includesSelection(point.provinceName, scope.province)
      && includesSelection(point.districtName, scope.district)
      && includesSelection(point.subdistrictName, scope.subdistrict)
      && includesSelection(point.villageName, scope.village)),
    resources: snapshot.resources.filter((resource) =>
      matchesAreaText(`${resource.areaName} ${resource.name}`, scope)),
    waterMeasurements: snapshot.waterMeasurements.filter((row) =>
      matchesAreaText(`${row.areaName} ${row.sourceName ?? ''}`, scope)),
    rainMeasurements: snapshot.rainMeasurements.filter((row) => matchesAreaText(row.areaName, scope)),
    waterSources: snapshot.waterSources.filter((source) =>
      matchesAreaText(`${source.areaName} ${source.name}`, scope)),
    supportRequests: snapshot.supportRequests.filter((request) =>
      includesSelection(request.districtName, scope.district)
      && includesSelection(request.subdistrictName, scope.subdistrict)
      && includesSelection(request.villageName, scope.village)),
    floodReports: snapshot.floodReports?.filter((report) =>
      includesSelection(report.districtName, scope.district)
      && includesSelection(report.subdistrictName, scope.subdistrict)
      && includesSelection(report.villageName, scope.village)),
  };
}

export function droughtScopeLabel(scope: DroughtAreaScope): string {
  const parts = [scope.village, scope.subdistrict, scope.district, scope.province].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'พื้นที่ทั้งหมด';
}
