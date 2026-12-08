import { useCallback, useEffect, useState } from 'react';
import type { DroughtDashboardSnapshot } from '../types/DroughtDashboard';
import { droughtDashboardDataSource } from '../data/droughtDataSource';

export function useDroughtDashboardData() {
  const [snapshot, setSnapshot] = useState<DroughtDashboardSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    droughtDashboardDataSource.load(controller.signal, revision > 0).then((data) => {
      if (!active) return;
      setSnapshot(data);
      setError(null);
    }).catch((loadError: unknown) => {
      if (!active || controller.signal.aborted) return;
      setError(loadError instanceof Error ? loadError.message : 'โหลดข้อมูลไม่สำเร็จ');
    }).finally(() => {
      if (active) setIsLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [revision]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setRevision((value) => value + 1);
  }, []);

  return { snapshot, isLoading, error, reload };
}
