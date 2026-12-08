export interface KPIData {
  totalAreas?: number;
  highRisk?: number;
  mediumRisk?: number;
  watchAreas?: number;
  noRisk?: number;
}

interface KPISectionProps {
  kpiData: KPIData | null;
  isLoading: boolean;
  error: string | null;
  selectedFilters: string;
}

function KPI_DDPMSection({
  kpiData,
  isLoading,
  error,
  selectedFilters,
}: KPISectionProps) {
  const kpis = [
    {
      title: "พื้นที่ประเมินทั้งหมด",
      value: kpiData?.totalAreas,
      description: "จำนวนพื้นที่ที่มีข้อมูลประเมิน",
      icon: "▦",
      accent: "border-l-sky-500",
      iconColor: "text-sky-600",
      iconBg: "bg-sky-100",
    },
    {
      title: "พื้นที่เสี่ยงมาก",
      value: kpiData?.highRisk,
      description: "พื้นที่ที่มีความเสี่ยงระดับสูง",
      icon: "!",
      accent: "border-l-red-500",
      iconColor: "text-red-600",
      iconBg: "bg-red-100",
    },
    {
      title: "พื้นที่เสี่ยงปานกลาง",
      value: kpiData?.mediumRisk,
      description: "พื้นที่ที่มีความเสี่ยงระดับปานกลาง",
      icon: "≋",
      accent: "border-l-amber-500",
      iconColor: "text-amber-600",
      iconBg: "bg-amber-100",
    },
    {
      title: "พื้นที่เฝ้าระวัง",
      value: kpiData?.watchAreas,
      description: "พื้นที่ที่ควรติดตามสถานการณ์",
      icon: "◉",
      accent: "border-l-yellow-600",
      iconColor: "text-yellow-600",
      iconBg: "bg-yellow-100",
    },
    {
      title: "พื้นที่ไม่มีความเสี่ยง",
      value: kpiData?.noRisk,
      description: "พื้นที่ที่ไม่มีความเสี่ยงภัยแล้ง",
      icon: "✓",
      accent: "border-l-green-600",
      iconColor: "text-green-600",
      iconBg: "bg-green-100",
    },
  ];

  return (
    <section className="w-full min-w-0">
      <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex min-w-0 items-stretch gap-3">
            <span
              aria-hidden="true"
              className="mt-1 w-1.5 shrink-0 self-stretch rounded-full bg-[#1765a9]"
            />
            <div className="min-w-0">
              <h3 className="text-xl font-semibold text-[#263B50]">
                ภาพรวมพื้นที่เสี่ยงภัยแล้ง
              </h3>
              <p aria-live="polite" className="break-words text-slate-500">
                {selectedFilters}
              </p>
            </div>
          </div>

          {/* <p className="text-sm text-slate-500">
            สรุปจำนวนพื้นที่จำแนกตามระดับความเสี่ยง
          </p> */}
        </div>

        {/* <span className="text-xs text-slate-500">
          {isLoading ? "กำลังโหลดข้อมูล..." : "ข้อมูลตามพื้นที่ที่เลือก"}
        </span> */}
      </div>

      {error ? (
        <div className="bg-white border border-red-200 rounded-2xl p-5 text-red-600 text-sm">
          {error}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 sm:gap-4">
          {kpis.map((item) => (
            <div
              key={item.title}
              className={`min-w-0 rounded-2xl border border-slate-200 border-l-[5px] ${item.accent} bg-white p-3 shadow-sm transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lg sm:p-4`}
            >
              <div className="flex min-w-0 items-start justify-between gap-2">
                <p className="min-w-0 break-words text-sm font-medium leading-5 text-slate-600">
                  {item.title}
                </p>

                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-lg font-bold sm:h-10 sm:w-10 sm:text-xl ${item.iconBg} ${item.iconColor}`}
                >
                  {item.icon}
                </div>
              </div>

              <div className="mt-3">
                <p className="break-all text-2xl font-bold text-[#263B50] tabular-nums sm:text-3xl">
                  {isLoading
                    ? "..."
                    : item.value === undefined
                      ? "-"
                      : item.value.toLocaleString("th-TH")}
                </p>

                <p className="mt-2 break-words text-xs text-slate-500">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default KPI_DDPMSection;
