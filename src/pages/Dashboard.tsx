import { useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import KPI, { type KPIData } from "../components/KPI";
import type { FilterContextType } from "../layout/MainLayout";
import CommandCenterMap from "../components/map/CommandCenterMap";
import {
  RISK_LEVELS,
  riskVillages,
  type RiskLevelFilter,
  type RiskVillage,
} from "../data/riskArea";

const RISK_PRIORITY: Record<string, number> = {
  พื้นที่เสี่ยงมาก: 0,
  พื้นที่เสี่ยงปานกลาง: 1,
  พื้นที่เฝ้าระวัง: 2,
  ไม่มีความเสี่ยง: 3,
};

const RISK_PRESENTATION = [
  {
    value: "พื้นที่เสี่ยงมาก",
    label: "เสี่ยงมาก",
    badge: "bg-red-50 text-red-700",
    dot: "bg-red-500",
    bar: "bg-red-500",
  },
  {
    value: "พื้นที่เสี่ยงปานกลาง",
    label: "เสี่ยงปานกลาง",
    badge: "bg-amber-50 text-amber-700",
    dot: "bg-amber-500",
    bar: "bg-amber-500",
  },
  {
    value: "พื้นที่เฝ้าระวัง",
    label: "เฝ้าระวัง",
    badge: "bg-yellow-50 text-yellow-700",
    dot: "bg-yellow-500",
    bar: "bg-yellow-500",
  },
  {
    value: "ไม่มีความเสี่ยง",
    label: "ไม่มีความเสี่ยง",
    badge: "bg-green-50 text-green-700",
    dot: "bg-green-600",
    bar: "bg-green-600",
  },
];

const PAGE_SIZE = 12;

function Dashboard() {
  const { province, district, subdistrict, village, filteredFeatures } =
    useOutletContext<FilterContextType>();
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [riskLevelFilter, setRiskLevelFilter] =
    useState<RiskLevelFilter>("all");
  const [selectedVillageState, setSelectedVillageState] =
    useState<RiskVillage | null>(null);

  const filteredRiskVillages = useMemo(
    () =>
      riskVillages.filter(
        (item) =>
          (!province || item.province === province) &&
          (!district || item.district === district) &&
          (!subdistrict || item.subdistrict === subdistrict) &&
          (!village || item.village === village),
      ),
    [province, district, subdistrict, village],
  );

  const kpiData = useMemo<KPIData>(() => {
    const suitability = filteredFeatures.map(
      (feature) => feature.properties.suit,
    );

    return {
      totalAreas: filteredFeatures.length,
      highRisk: suitability.filter((value) => value === "พื้นที่เสี่ยงมาก")
        .length,
      mediumRisk: suitability.filter(
        (value) => value === "พื้นที่เสี่ยงปานกลาง",
      ).length,
      watchAreas: suitability.filter((value) => value === "พื้นที่เฝ้าระวัง")
        .length,
      noRisk: suitability.filter((value) => value === "ไม่มีความเสี่ยง").length,
    };
  }, [filteredFeatures]);

  const riskCounts = useMemo(() => {
    const counts: Record<string, number> = {};

    filteredRiskVillages.forEach((item) => {
      counts[item.suitability] = (counts[item.suitability] ?? 0) + 1;
    });

    return counts;
  }, [filteredRiskVillages]);

  const riskFilteredVillages = useMemo(
    () =>
      riskLevelFilter === "all"
        ? filteredRiskVillages
        : filteredRiskVillages.filter(
            (item) => item.suitability === RISK_LEVELS[riskLevelFilter],
          ),
    [filteredRiskVillages, riskLevelFilter],
  );

  const focusRiskLevel =
    riskLevelFilter === "all" ? RISK_LEVELS.high : RISK_LEVELS[riskLevelFilter];
  const focusRiskLabel =
    RISK_PRESENTATION.find((risk) => risk.value === focusRiskLevel)?.label ??
    focusRiskLevel;
  const hotspotDimension = !district
    ? "อำเภอ"
    : !subdistrict
      ? "ตำบล"
      : "หมู่บ้าน";

  const riskHotspots = useMemo(() => {
    const counts = new Map<string, number>();

    filteredRiskVillages.forEach((item) => {
      if (item.suitability !== focusRiskLevel) return;

      const placeName = !district
        ? item.district
        : !subdistrict
          ? item.subdistrict.replace(/^ต\./, "")
          : item.village.replace(/^บ\./, "");

      if (!placeName) return;
      counts.set(placeName, (counts.get(placeName) ?? 0) + 1);
    });

    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th"))
      .slice(0, 5);
  }, [district, filteredRiskVillages, focusRiskLevel, subdistrict]);
  const maxHotspotCount = riskHotspots[0]?.count ?? 0;
  const totalRiskAreas = filteredRiskVillages.length;
  const followUpRiskCount = [
    "พื้นที่เสี่ยงมาก",
    "พื้นที่เสี่ยงปานกลาง",
    "พื้นที่เฝ้าระวัง",
  ].reduce((total, level) => total + (riskCounts[level] ?? 0), 0);
  const followUpRiskPercentage =
    totalRiskAreas > 0
      ? Math.round((followUpRiskCount / totalRiskAreas) * 100)
      : 0;
  const focusRiskCount = riskCounts[focusRiskLevel] ?? 0;
  const focusRiskPercentage =
    totalRiskAreas > 0
      ? Math.round((focusRiskCount / totalRiskAreas) * 100)
      : 0;
  const maxRiskCount = Math.max(
    1,
    ...RISK_PRESENTATION.map((risk) => riskCounts[risk.value] ?? 0),
  );
  const summaryMessage =
    totalRiskAreas === 0
      ? "ไม่พบข้อมูลพื้นที่ตามตัวกรองปัจจุบัน"
      : riskHotspots.length === 0
        ? `ไม่พบพื้นที่ระดับ “${focusRiskLevel}” ในขอบเขตนี้ สามารถเลือกดูระดับความเสี่ยงอื่นจากตัวกรองได้`
        : `${hotspotDimension}${riskHotspots[0].name} มีพื้นที่ระดับ “${focusRiskLevel}” มากที่สุด (${riskHotspots[0].count.toLocaleString("th-TH")} แห่ง) เลือกรายการพื้นที่ด้านบนเพื่อซูมดูตำแหน่งบนแผนที่`;

  const visibleVillages = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase();

    return riskFilteredVillages
      .filter((item) => {
        if (!query) return true;

        const searchableText = [
          item.suitability,
          item.village,
          item.moo,
          item.subdistrict,
          item.district,
          item.province,
        ]
          .join(" ")
          .toLocaleLowerCase();

        return searchableText.includes(query);
      })
      .sort((a, b) => {
        const riskDifference =
          (RISK_PRIORITY[a.suitability] ?? 4) -
          (RISK_PRIORITY[b.suitability] ?? 4);

        if (riskDifference !== 0) return riskDifference;

        return (
          a.district.localeCompare(b.district, "th") ||
          a.subdistrict.localeCompare(b.subdistrict, "th") ||
          a.village.localeCompare(b.village, "th") ||
          a.moo.localeCompare(b.moo, "th")
        );
      });
  }, [riskFilteredVillages, searchTerm]);

  const pageCount = Math.max(1, Math.ceil(visibleVillages.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageVillages = visibleVillages.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const selectedVillage =
    selectedVillageState && visibleVillages.includes(selectedVillageState)
      ? selectedVillageState
      : null;

  const selectedProvince = province
    ? province.startsWith("จังหวัด")
      ? province
      : `จังหวัด${province}`
    : "ทุกจังหวัด";

  const selectedFilters = [
    selectedProvince,
    district ? `อำเภอ${district}` : "ทุกอำเภอ",
    subdistrict ? `ตำบล${subdistrict}` : "ทุกตำบล",
    village ? `หมู่บ้าน${village}` : "ทุกหมู่บ้าน",
  ].join(" ");

  return (
    <div className="w-full min-w-0 font-kanit">
      <KPI
        kpiData={kpiData}
        isLoading={false}
        error={null}
        selectedFilters={selectedFilters}
      />

      <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <CommandCenterMap
            riskData={filteredRiskVillages}
            province={province}
            district={district}
            subdistrict={subdistrict}
            village={village}
            selectedVillage={selectedVillage}
            riskLevelFilter={riskLevelFilter}
            onRiskLevelFilterChange={(level) => {
              setRiskLevelFilter(level);
              setPage(1);
              setSelectedVillageState(null);
            }}
            zoomKey={[province, district, subdistrict, village].join("|")}
            zoomLevel={9}
          />
        </div>

        <section
          aria-labelledby="risk-details-title"
          className="flex h-[500px] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
        >
          <div className="border-b border-slate-100 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2
                  id="risk-details-title"
                  className="text-lg font-semibold text-[#263B50]"
                >
                  รายละเอียดพื้นที่
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  เรียงตามความเสี่ยง ·{" "}
                  {riskLevelFilter === "all"
                    ? "ทุกระดับ"
                    : RISK_LEVELS[riskLevelFilter]}
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-600">
                {riskFilteredVillages.length.toLocaleString("th-TH")} พื้นที่
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {RISK_PRESENTATION.map((risk) => (
                <span
                  key={risk.value}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${risk.badge}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${risk.dot}`} />
                  {risk.label}
                  <span className="tabular-nums">
                    {(riskCounts[risk.value] ?? 0).toLocaleString("th-TH")}
                  </span>
                </span>
              ))}
            </div>

            <label className="mt-3 block">
              <span className="sr-only">ค้นหาหมู่บ้านหรือตำบล</span>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  setPage(1);
                  setSelectedVillageState(null);
                }}
                placeholder="ค้นหาหมู่บ้าน ตำบล อำเภอ หรือระดับความเสี่ยง"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
              />
            </label>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {pageVillages.length === 0 ? (
              <div className="flex h-full items-center justify-center px-4 text-center text-sm text-slate-500">
                ไม่พบพื้นที่ที่ตรงกับคำค้นหา
              </div>
            ) : (
              <ul className="space-y-2">
                {pageVillages.map((item) => {
                  const riskPresentation = RISK_PRESENTATION.find(
                    (risk) => risk.value === item.suitability,
                  );
                  const isSelected = selectedVillage === item;
                  const hasCoordinates =
                    Number.isFinite(item.lat) && Number.isFinite(item.lng);

                  return (
                    <li
                      key={`${item.subdistrictCode}-${item.moo}-${item.village}-${item.lat}-${item.lng}`}
                    >
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`ซูมไปยังหมู่บ้าน${item.village} หมู่ ${item.moo} ตำบล${item.subdistrict} อำเภอ${item.district} จังหวัด${item.province}`}
                        onClick={() =>
                          setSelectedVillageState((current) =>
                            current === item ? null : item,
                          )
                        }
                        className={`w-full rounded-lg border p-3 text-left transition duration-200 ${
                          isSelected
                            ? "border-blue-300 bg-blue-50 shadow-sm"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="break-words font-medium text-slate-800">
                              {item.village || "ไม่ระบุชื่อหมู่บ้าน"}
                              <span className="ml-1 text-sm font-normal text-slate-500">
                                หมู่ {item.moo || "-"}
                              </span>
                            </p>
                            <p className="mt-1 break-words text-xs text-slate-500">
                              ตำบล{item.subdistrict} · อำเภอ{item.district} ·
                              จังหวัด{item.province.replace(/^จังหวัด/, "")}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                              riskPresentation?.badge ??
                              "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {riskPresentation?.label ?? item.suitability}
                          </span>
                        </div>
                        <p className="mt-2 text-xs text-slate-400">
                          {hasCoordinates
                            ? `พิกัด ${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`
                            : "ไม่มีข้อมูลพิกัด"}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>
              {visibleVillages.length === 0
                ? "0 รายการ"
                : `${((currentPage - 1) * PAGE_SIZE + 1).toLocaleString("th-TH")}-${Math.min(
                    currentPage * PAGE_SIZE,
                    visibleVillages.length,
                  ).toLocaleString(
                    "th-TH",
                  )} จาก ${visibleVillages.length.toLocaleString("th-TH")} รายการ`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => {
                  setPage((current) => Math.max(1, current - 1));
                  setSelectedVillageState(null);
                }}
                className="rounded-md border border-slate-200 px-2.5 py-1.5 font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ก่อนหน้า
              </button>
              <span className="tabular-nums">
                {currentPage}/{pageCount}
              </span>
              <button
                type="button"
                disabled={currentPage >= pageCount}
                onClick={() => {
                  setPage((current) => Math.min(pageCount, current + 1));
                  setSelectedVillageState(null);
                }}
                className="rounded-md border border-slate-200 px-2.5 py-1.5 font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ถัดไป
              </button>
            </div>
          </div>
        </section>

      </div>

      <section aria-labelledby="risk-analysis-title" className="mt-5 min-w-0">
        <div className="mb-3 flex min-w-0 items-stretch gap-3">
          <span
            aria-hidden="true"
            className="mt-1 w-1.5 shrink-0 self-stretch rounded-full bg-[#1765a9]"
          />
          <div className="min-w-0">
            <h2
              id="risk-analysis-title"
              className="text-xl font-semibold text-[#263B50]"
            >
              วิเคราะห์ภาพรวมพื้นที่
            </h2>
            <p className="text-sm text-slate-500">
              สัดส่วนความเสี่ยงและจัดอันดับพื้นที่ตามระดับ “{focusRiskLevel}”
            </p>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-stretch gap-3">
                <div className="min-w-0">
                  <h3 className="text-xl font-semibold text-slate-800">
                    สัดส่วนระดับความเสี่ยง
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    ความยาวแท่งเทียบกับระดับที่มีจำนวนมากที่สุด
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full shadow-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-600">
                {totalRiskAreas.toLocaleString("th-TH")} พื้นที่
              </span>
            </div>

            <div
              role="group"
              aria-label="กราฟแท่งแนวนอนสัดส่วนระดับความเสี่ยง"
              className="mt-6"
            >
              <div className="mb-2 flex items-center justify-end gap-3 pr-1 text-[10px] text-slate-400">
                <span className="w-10 text-right text-sm">จำนวน</span>
                <span className="w-9 text-right text-sm">สัดส่วน</span>
              </div>
              <ul className="space-y-4">
                {RISK_PRESENTATION.map((risk) => {
                  const count = riskCounts[risk.value] ?? 0;
                  const percentage =
                    totalRiskAreas > 0
                      ? Math.round((count / totalRiskAreas) * 100)
                      : 0;
                  const barWidth =
                    maxRiskCount > 0 ? (count / maxRiskCount) * 100 : 0;

                  return (
                    <li
                      key={risk.value}
                      className="flex items-center gap-2.5 sm:gap-3"
                    >
                      <span className="flex w-[6.5rem] shrink-0 items-center gap-2 text-xs text-slate-600 sm:w-28 sm:text-sm">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${risk.dot}`}
                        />
                        <span className="truncate">{risk.label}</span>
                      </span>
                      <div
                        role="progressbar"
                        aria-label={risk.label}
                        aria-valuemin={0}
                        aria-valuemax={maxRiskCount}
                        aria-valuenow={count}
                        className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100"
                      >
                        <div
                          className={`h-full rounded-full transition-[width] duration-500 ease-out ${risk.bar}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                      <span className="w-10 text-right text-xs font-semibold tabular-nums text-slate-700 sm:text-sm">
                        {count.toLocaleString("th-TH")}
                      </span>
                      <span className="w-9 text-right text-xs tabular-nums text-slate-400">
                        {percentage}%
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>

          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-xl text-slate-800">
                  พื้นที่ที่พบมากที่สุด
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  จัดอันดับตาม{hotspotDimension} · ระดับ{focusRiskLevel}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
                {riskLevelFilter === "all" ? "เน้นเสี่ยงมาก" : focusRiskLabel}
              </span>
            </div>

            {riskHotspots.length === 0 ? (
              <div className="mt-5 rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                ไม่พบพื้นที่ระดับ “{focusRiskLevel}” ในตัวกรองนี้
              </div>
            ) : (
              <ol className="mt-5 space-y-3 pb-2">
                {riskHotspots.map((item, index) => {
                  const percentage =
                    maxHotspotCount > 0
                      ? (item.count / maxHotspotCount) * 100
                      : 0;

                  return (
                    <li
                      key={item.name}
                      className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-3"
                    >
                      <span className="text-xs font-medium tabular-nums text-slate-400">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-slate-700">
                            {item.name}
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={`${hotspotDimension}${item.name}`}
                          aria-valuemin={0}
                          aria-valuemax={maxHotspotCount}
                          aria-valuenow={item.count}
                          className="h-2 overflow-hidden rounded-full bg-slate-100"
                        >
                          <div
                            className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                              RISK_PRESENTATION.find(
                                (risk) => risk.value === focusRiskLevel,
                              )?.bar ?? "bg-slate-400"
                            }`}
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                      </div>
                      <span className="min-w-10 text-right text-sm font-semibold tabular-nums text-slate-700">
                        {item.count.toLocaleString("th-TH")}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </section>

      <section
        aria-labelledby="risk-summary-title"
        className="mt-4 w-full min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2
              id="risk-summary-title"
              className="text-lg font-semibold text-[#263B50]"
            >
              สรุปสถานการณ์และจุดที่ควรติดตาม
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              สรุปตามพื้นที่และตัวกรองความเสี่ยงปัจจุบัน
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            {selectedFilters}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-4">
            <p className="text-sm text-slate-500">พื้นที่ในขอบเขต</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-[#263B50]">
              {totalRiskAreas.toLocaleString("th-TH")}
            </p>
            <p className="mt-1 text-xs text-slate-400">พื้นที่ประเมินทั้งหมด</p>
          </div>

          <div className="rounded-lg bg-amber-50/70 p-4">
            <p className="text-sm text-amber-800">พื้นที่มีความเสี่ยง/เฝ้าระวัง</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-900">
              {followUpRiskCount.toLocaleString("th-TH")}
            </p>
            <p className="mt-1 text-xs text-amber-700">
              {followUpRiskPercentage}% ของพื้นที่ในขอบเขต
            </p>
          </div>

          <div className="rounded-lg bg-blue-50/70 p-4">
            <p className="text-sm text-blue-800">
              {riskLevelFilter === "all"
                ? "พื้นที่เสี่ยงมาก"
                : `ระดับ${focusRiskLabel}`}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-blue-900">
              {focusRiskCount.toLocaleString("th-TH")}
            </p>
            <p className="mt-1 text-xs text-blue-700">
              {focusRiskPercentage}% ของพื้นที่ในขอบเขต
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-lg border border-blue-100 bg-blue-50/60 p-4">
          <span
            aria-hidden="true"
            className="mt-0.5 h-5 w-1 shrink-0 rounded-full bg-[#0F3A60]"
          />
          <p aria-live="polite" className="text-sm leading-6 text-slate-700">
            {summaryMessage}
          </p>
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
