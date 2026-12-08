import { useOutletContext } from 'react-router-dom';
import type { AreaSelection, FilterContextType } from '../layout/MainLayout';
import { droughtScopeLabel, filterDroughtDashboard, normalizeAreaName } from '../data/droughtArea';
import { WaterSituationDashboard } from '../components/drought/WaterSituationDashboard';
import { useDroughtDashboardData } from '../hooks/useDroughtDashboardData';

function WaterManagement() {
  const { province, district, subdistrict, village, filteredFeatures, selectArea } =
    useOutletContext<FilterContextType>();
  const { snapshot, isLoading, error, reload } = useDroughtDashboardData();

  if (isLoading && !snapshot) {
    return null;
  }
  if (error || !snapshot) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-6 text-red-700" role="alert">
        <p>{error || 'ไม่พบข้อมูลสถานการณ์น้ำ'}</p>
        <button type="button" className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-white" onClick={reload}>ลองโหลดอีกครั้ง</button>
      </div>
    );
  }

  const scope = { province, district, subdistrict, village };
  const data = filterDroughtDashboard(snapshot, scope);
  const onVillageSelect = (point: (typeof snapshot.riskPoints)[number]) => {
    const matchedFeature = filteredFeatures.find((feature) => {
      const properties = feature.properties;
      return normalizeAreaName(properties.pname ?? '') === normalizeAreaName(point.provinceName)
        && normalizeAreaName(properties.AMPHOE_TH ?? '') === normalizeAreaName(point.districtName)
        && normalizeAreaName(properties.adm3_th ?? '') === normalizeAreaName(point.subdistrictName)
        && normalizeAreaName(properties.name_b ?? '') === normalizeAreaName(point.villageName);
    });
    const properties = matchedFeature?.properties;
    const selection: AreaSelection = {
      province: properties?.pname || point.provinceName,
      district: properties?.AMPHOE_TH || point.districtName,
      subdistrict: properties?.adm3_th || point.subdistrictName,
      village: properties?.name_b || point.villageName,
    };
    selectArea(selection);
  };

  return (
    <WaterSituationDashboard
      riskPoints={data.riskPoints}
      waterMeasurements={data.waterMeasurements}
      rainMeasurements={data.rainMeasurements}
      resources={data.resources}
      waterSources={data.waterSources}
      supportRequests={data.supportRequests}
      floodReports={data.floodReports}
      scopeLabel={droughtScopeLabel(scope)}
      dataAsOf={data.dataAsOf}
      dataMode="demo"
      onVillageSelect={onVillageSelect}
    />
  );
}

export default WaterManagement;
