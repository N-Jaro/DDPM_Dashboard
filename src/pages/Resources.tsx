import { useOutletContext } from 'react-router-dom';
import type { FilterContextType } from '../layout/MainLayout';
import { droughtScopeLabel, filterDroughtDashboard } from '../data/droughtArea';
import { ResourcesDashboard } from '../components/drought/ResourcesDashboard';
import { useDroughtDashboardData } from '../hooks/useDroughtDashboardData';

function Resources() {
  const { province, district, subdistrict, village } = useOutletContext<FilterContextType>();
  const { snapshot, isLoading, error, reload } = useDroughtDashboardData();

  if (isLoading && !snapshot) {
    return null;
  }
  if (error || !snapshot) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-6 text-red-700" role="alert">
        <p>{error || 'ไม่พบข้อมูลสรรพกำลังและแหล่งน้ำ'}</p>
        <button type="button" className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-white" onClick={reload}>ลองโหลดอีกครั้ง</button>
      </div>
    );
  }

  const scope = { province, district, subdistrict, village };
  const data = filterDroughtDashboard(snapshot, scope);

  return (
    <ResourcesDashboard
      resources={data.resources}
      waterSources={data.waterSources}
      supportRequests={data.supportRequests}
      scopeLabel={droughtScopeLabel(scope)}
      dataAsOf={data.dataAsOf}
      dataMode="demo"
    />
  );
}

export default Resources;
