import { useEffect, useState } from 'react';
import { DROUGHT_CONFIG } from '../../data/droughtConfig';

function relativeAge(value: string, now: number) {
  const updatedAt = Date.parse(value);
  if (!Number.isFinite(updatedAt)) return { text: 'ไม่ทราบเวลาอัปเดต', hours: Number.POSITIVE_INFINITY };
  const difference = Math.max(0, now - updatedAt);
  const minutes = Math.floor(difference / 60_000);
  const hours = Math.floor(difference / 3_600_000);
  const days = Math.floor(hours / 24);
  if (minutes < 1) return { text: 'อัปเดตเมื่อไม่ถึง 1 นาทีที่แล้ว', hours };
  if (minutes < 60) return { text: `อัปเดตเมื่อ ${minutes} นาทีที่แล้ว`, hours };
  if (hours < 24) return { text: `อัปเดตเมื่อ ${hours} ชม. ที่แล้ว`, hours };
  if (days < 30) return { text: `อัปเดตเมื่อ ${days} วันที่แล้ว`, hours };
  return { text: `อัปเดตเมื่อ ${Math.floor(days / 30)} เดือนที่แล้ว`, hours };
}

export function DataFreshness({ value }: { value?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  if (!value) return <span className="data-freshness is-unknown">ไม่พบเวลาอัปเดต</span>;
  const age = relativeAge(value, now);
  const warning = age.hours > DROUGHT_CONFIG.dataFreshnessWarningHours;
  return (
    <span
      className={`data-freshness ${warning ? 'is-stale' : 'is-fresh'}`}
      title={`เวลาข้อมูลล่าสุด ${new Date(value).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}`}
      aria-label={`${age.text}${warning ? ' · ข้อมูลเก่าเกินเกณฑ์เตือน' : ''}`}
    >
      {age.text}{warning ? ' · ควรตรวจสอบ' : ''}
    </span>
  );
}
