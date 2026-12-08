import { Fragment, useMemo, useState } from "react";
import type { LocalReport, LocalReportStatus } from "../data/mockReports";
import type { AreaSelection } from "../layout/MainLayout";

interface IncidentCounts {
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
}

interface VillageSummary {
  key: string;
  name: string;
  value: string;
  counts: IncidentCounts;
}

interface SubdistrictSummary {
  key: string;
  province: string;
  district: string;
  subdistrict: string;
  counts: IncidentCounts;
  villages: VillageSummary[];
}

interface SubdistrictAccumulator {
  province: string;
  district: string;
  subdistrict: string;
  villages: Map<
    string,
    {
      name: string;
      value: string;
      reports: LocalReport[];
    }
  >;
}

const STATUS_COLUMNS: Array<{
  key: LocalReportStatus;
  label: string;
  style: string;
}> = [
  {
    key: "pending",
    label: "รอตรวจสอบ",
    style: "text-amber-700",
  },
  {
    key: "inProgress",
    label: "กำลังดำเนินการ",
    style: "text-sky-700",
  },
  {
    key: "completed",
    label: "เสร็จสิ้น",
    style: "text-emerald-700",
  },
];

function normalizeAreaName(value: string): string {
  return value
    .replace(/^(จังหวัด|อำเภอ|ตำบล|หมู่บ้าน|ต\.|อ\.|บ\.|ม\.)\s*/u, "")
    .trim();
}

function createCounts(reports: LocalReport[]): IncidentCounts {
  const counts: IncidentCounts = {
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
  };

  reports.forEach((report) => {
    counts[report.status] += 1;
  });
  counts.total = counts.pending + counts.inProgress + counts.completed;
  return counts;
}

function compareByCountThenName(
  first: { counts: IncidentCounts; name: string },
  second: { counts: IncidentCounts; name: string },
): number {
  return (
    second.counts.total - first.counts.total ||
    first.name.localeCompare(second.name, "th")
  );
}

function getSubdistrictSummaries(reports: LocalReport[]): SubdistrictSummary[] {
  const accumulators = new Map<string, SubdistrictAccumulator>();

  reports.forEach((report) => {
    const province = normalizeAreaName(report.province);
    const district = normalizeAreaName(report.district);
    const subdistrict = normalizeAreaName(report.subdistrict);
    const subdistrictKey = JSON.stringify([province, district, subdistrict]);
    let subdistrictGroup = accumulators.get(subdistrictKey);

    if (!subdistrictGroup) {
      subdistrictGroup = {
        province: report.province,
        district: report.district,
        subdistrict: report.subdistrict,
        villages: new Map(),
      };
      accumulators.set(subdistrictKey, subdistrictGroup);
    }

    const village = normalizeAreaName(report.village);
    const villageKey = JSON.stringify([
      province,
      district,
      subdistrict,
      village || "__missing__",
    ]);
    let villageGroup = subdistrictGroup.villages.get(villageKey);

    if (!villageGroup) {
      villageGroup = {
        name: village || "ไม่ระบุหมู่บ้าน",
        value: report.village,
        reports: [],
      };
      subdistrictGroup.villages.set(villageKey, villageGroup);
    }
    villageGroup.reports.push(report);
  });

  return Array.from(accumulators.entries())
    .map(([key, group]) => {
      const villages = Array.from(group.villages.entries())
        .map(([villageKey, village]) => ({
          key: villageKey,
          name: village.name,
          value: village.value,
          counts: createCounts(village.reports),
        }))
        .sort(compareByCountThenName);
      const counts = villages.reduce<IncidentCounts>(
        (total, village) => ({
          total: total.total + village.counts.total,
          pending: total.pending + village.counts.pending,
          inProgress: total.inProgress + village.counts.inProgress,
          completed: total.completed + village.counts.completed,
        }),
        { total: 0, pending: 0, inProgress: 0, completed: 0 },
      );

      return {
        key,
        province: group.province,
        district: group.district,
        subdistrict: group.subdistrict,
        counts,
        villages,
      };
    })
    .sort((first, second) =>
      compareByCountThenName(
        { counts: first.counts, name: first.subdistrict },
        { counts: second.counts, name: second.subdistrict },
      ),
    );
}

function Chevron({ expanded }: { expanded: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
        expanded ? "rotate-90" : ""
      }`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        d="m9 18 6-6-6-6"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

function CountCells({ counts }: { counts: IncidentCounts }) {
  return (
    <>
      <td className="whitespace-nowrap px-4 py-3 text-center text-lg font-bold tabular-nums text-[#263B50]">
        {counts.total.toLocaleString("th-TH")}
      </td>
      {STATUS_COLUMNS.map((column) => (
        <td
          key={column.key}
          className={`whitespace-nowrap px-4 py-3 text-center text-base tabular-nums ${column.style}`}
        >
          {counts[column.key].toLocaleString("th-TH")}
        </td>
      ))}
    </>
  );
}

function IncidentTableHeader() {
  return (
    <thead className="bg-blue-50/80 text-sm font-semibold text-slate-600">
      <tr>
        <th scope="col" className="min-w-52 px-4 py-3 text-left">
          พื้นที่
        </th>
        <th scope="col" className="min-w-32 px-4 py-3 text-center">
          เหตุการณ์ทั้งหมด
        </th>
        {STATUS_COLUMNS.map((column) => (
          <th
            key={column.key}
            scope="col"
            className={`min-w-32 px-4 py-3 text-center ${column.style}`}
          >
            {column.label}
          </th>
        ))}
      </tr>
    </thead>
  );
}

function AreaIncidentSummary({
  reports,
  selectedSubdistrict,
  onSelectVillage,
}: {
  reports: LocalReport[];
  selectedSubdistrict: string;
  onSelectVillage: (area: AreaSelection) => void;
}) {
  const [page, setPage] = useState(1);
  const subdistricts = useMemo(
    () => getSubdistrictSummaries(reports),
    [reports],
  );
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(subdistricts.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStartIndex = (currentPage - 1) * pageSize;
  const pageSubdistricts = subdistricts.slice(
    pageStartIndex,
    pageStartIndex + pageSize,
  );
  const selectedSubdistrictKey = useMemo(() => {
    const selectedName = normalizeAreaName(selectedSubdistrict);
    if (!selectedName) return null;
    return (
      subdistricts.find(
        (item) => normalizeAreaName(item.subdistrict) === selectedName,
      )?.key ?? null
    );
  }, [selectedSubdistrict, subdistricts]);
  const [expandedSubdistricts, setExpandedSubdistricts] = useState<Set<string>>(
    () => new Set(selectedSubdistrictKey ? [selectedSubdistrictKey] : []),
  );

  const toggleSubdistrict = (key: string) => {
    setExpandedSubdistricts((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <section
      aria-labelledby="area-incident-summary-title"
      className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="mb-4 flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-1 w-1.5 shrink-0 self-stretch rounded-full bg-[#1765a9]"
        />
        <div className="min-w-0">
          <h2
            id="area-incident-summary-title"
            className="text-lg font-semibold text-[#263B50]"
          >
            สรุปสถานการณ์แยกตามพื้นที่
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            แสดงจำนวนเหตุการณ์จำแนกตามตำบลและหมู่บ้าน
            สามารถขยายเพื่อดูรายละเอียดเพิ่มเติมได้
          </p>
        </div>
      </div>

      {subdistricts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
          ยังไม่มีข้อมูลเหตุการณ์ในพื้นที่
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <IncidentTableHeader />
            <tbody className="divide-y divide-slate-100">
              {pageSubdistricts.map((subdistrict, index) => {
                const expanded = expandedSubdistricts.has(subdistrict.key);
                const villageTableId = `area-villages-${pageStartIndex + index}`;
                const subdistrictName =
                  normalizeAreaName(subdistrict.subdistrict) || "ไม่ระบุตำบล";

                return (
                  <Fragment key={subdistrict.key}>
                    <tr className="transition-colors hover:bg-blue-50/50">
                      <th scope="row" className="px-4 py-3 text-left">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={villageTableId}
                          aria-label={`${expanded ? "ยุบ" : "ขยาย"}หมู่บ้านในตำบล${subdistrictName}`}
                          onClick={() => toggleSubdistrict(subdistrict.key)}
                          className="flex items-start gap-2 rounded-md text-left text-[#263B50] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1765a9]"
                        >
                          <Chevron expanded={expanded} />
                          <span>
                            <span className="text-base font-semibold">
                              {subdistrictName}
                            </span>
                            <span className="mt-0.5 block text-sm font-normal text-slate-500">
                              {normalizeAreaName(subdistrict.district)} ·{" "}
                              {normalizeAreaName(subdistrict.province)}
                            </span>
                          </span>
                        </button>
                      </th>
                      <CountCells counts={subdistrict.counts} />
                    </tr>
                    <tr>
                      <td colSpan={5} className="p-0">
                        <div
                          id={villageTableId}
                          aria-hidden={!expanded}
                          inert={!expanded}
                          className="grid transition-[grid-template-rows] duration-300 ease-in-out"
                          style={{
                            gridTemplateRows: expanded ? "1fr" : "0fr",
                          }}
                        >
                          <div className="min-h-0 overflow-hidden">
                            <div className="bg-blue-50/40 py-3 pl-6 pr-3 sm:pl-10">
                              {subdistrict.villages.length === 0 ? (
                                <p className="py-4 text-center text-sm text-slate-500">
                                  ไม่มีข้อมูลหมู่บ้านในตำบลนี้
                                </p>
                              ) : (
                                <div className="overflow-x-auto rounded-lg border border-blue-100 bg-white">
                                  <table className="w-full min-w-[700px] border-collapse text-sm">
                                    <IncidentTableHeader />
                                    <tbody className="divide-y divide-slate-100">
                                      {subdistrict.villages.map((village) => (
                                        <tr
                                          key={village.key}
                                          className="transition-colors hover:bg-blue-50/60"
                                        >
                                          <th
                                            scope="row"
                                            className="px-4 py-3 text-left"
                                          >
                                            {village.value ? (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onSelectVillage({
                                                    province:
                                                      subdistrict.province,
                                                    district:
                                                      subdistrict.district,
                                                    subdistrict:
                                                      subdistrict.subdistrict,
                                                    village: village.value,
                                                  })
                                                }
                                                className="rounded text-base text-[#1765a9] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1765a9]"
                                              >
                                                {village.name}
                                              </button>
                                            ) : (
                                              <span className="text-base text-slate-500">
                                                {village.name}
                                              </span>
                                            )}
                                          </th>
                                          <CountCells counts={village.counts} />
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {subdistricts.length > pageSize && (
        <nav
          aria-label="แบ่งหน้าตารางตำบล"
          className="mt-4 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-xs text-slate-500">
            แสดง {pageStartIndex + 1}–
            {Math.min(pageStartIndex + pageSize, subdistricts.length)} จาก{" "}
            {subdistricts.length} ตำบล
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              ก่อนหน้า
            </button>
            <span className="min-w-20 text-center text-xs tabular-nums text-slate-600">
              หน้า {currentPage} / {pageCount}
            </span>
            <button
              type="button"
              disabled={currentPage === pageCount}
              onClick={() =>
                setPage((current) => Math.min(pageCount, current + 1))
              }
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              ถัดไป
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}

export default AreaIncidentSummary;
