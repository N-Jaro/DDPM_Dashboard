import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import "../../styles/drought-pages.css";
import RiskMap from "./DroughtRiskMap";
import type {
  DroughtDataMode,
  FloodReport,
  RainMeasurementRecord,
  ResourceItem,
  SupportRequest,
  VillageRiskLevel,
  VillageRiskPoint,
  WaterMeasurementRecord,
  WaterSourceRecord,
} from "../../types/DroughtDashboard";
import {
  DROUGHT_CONFIG,
  normalizeResourceStatus,
  resourceCategory,
  RISK_PRIORITY_CONFIG,
} from "../../data/droughtConfig";

export interface WaterSituationPageProps {
  /** Data already scoped by the shared province/district/subdistrict controls. */
  riskPoints: VillageRiskPoint[];
  waterMeasurements: WaterMeasurementRecord[];
  rainMeasurements: RainMeasurementRecord[];
  resources: ResourceItem[];
  waterSources: WaterSourceRecord[];
  supportRequests: SupportRequest[];
  floodReports?: FloodReport[];
  scopeLabel?: string;
  dataAsOf?: string;
  dataMode?: DroughtDataMode;
  onVillageSelect?: (point: VillageRiskPoint) => void;
}

const riskOrder: VillageRiskLevel[] = [
  "พื้นที่เสี่ยงมาก",
  "พื้นที่เสี่ยงปานกลาง",
  "พื้นที่เฝ้าระวัง",
  "ไม่มีความเสี่ยง",
];

const rainfallBands = [
  { key: "light", label: "ฝนเล็กน้อย", range: "น้อยกว่า 10 มม." },
  { key: "moderate", label: "ฝนปานกลาง", range: "10 ถึงน้อยกว่า 35 มม." },
  { key: "heavy", label: "ฝนหนัก", range: "35 ถึง 90 มม." },
  { key: "extreme", label: "ฝนหนักมาก", range: "มากกว่า 90 มม." },
] as const;

function rainfallBandFor(value: number) {
  if (value < 10) return rainfallBands[0];
  if (value < 35) return rainfallBands[1];
  if (value <= 90) return rainfallBands[2];
  return rainfallBands[3];
}

const riskClass: Record<VillageRiskLevel, string> = {
  พื้นที่เสี่ยงมาก: "risk-high",
  พื้นที่เสี่ยงปานกลาง: "risk-medium",
  พื้นที่เฝ้าระวัง: "risk-watch",
  ไม่มีความเสี่ยง: "risk-none",
};

const numberFormat = new Intl.NumberFormat("th-TH", {
  maximumFractionDigits: 1,
});

function formatDate(value?: string) {
  if (!value) return "ไม่ระบุ";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "ไม่ระบุ"
    : date.toLocaleString("th-TH", {
        timeZone: "Asia/Bangkok",
        dateStyle: "short",
        timeStyle: "short",
      });
}

function latestBy<T>(
  rows: T[],
  key: (row: T) => string,
  date: (row: T) => string,
) {
  const latest = new Map<string, T>();
  for (const row of rows) {
    const existing = latest.get(key(row));
    if (!existing || Date.parse(date(row)) > Date.parse(date(existing)))
      latest.set(key(row), row);
  }
  return [...latest.values()].sort(
    (a, b) => Date.parse(date(b)) - Date.parse(date(a)),
  );
}

function normalizeVillageName(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("th-TH")
    .replace(/^(?:บ\.|บ้าน)\s*/, "")
    .replace(/\s+/g, "");
}

interface MapAreaSelection {
  districtName: string;
  subdistrictName?: string;
}

interface ReportDraft {
  issueKind: SupportRequest["issueKind"];
  reporterName: string;
  reporterRole: string;
  reporterContact: string;
  occurredAt: string;
  affectedHouseholds: string;
  affectedPeople: string;
  vulnerablePeople: string;
  situationDetails: string;
  requestedResources: string;
  requestedVolumeM3: string;
}

function newReportDraft(): ReportDraft {
  return {
    issueKind: "ขาดแคลนน้ำ",
    reporterName: "",
    reporterRole: "",
    reporterContact: "",
    occurredAt: "",
    affectedHouseholds: "",
    affectedPeople: "",
    vulnerablePeople: "",
    situationDetails: "",
    requestedResources: "",
    requestedVolumeM3: "",
  };
}

function MeasurementTrend({
  rows,
  kind,
}: {
  rows: Array<{ measuredAt: string; value: number; label: string }>;
  kind: "water" | "rain";
}) {
  const [svgElement, setSvgElement] = useState<SVGSVGElement | null>(null);
  const [chartWidth, setChartWidth] = useState(640);
  useEffect(() => {
    if (!svgElement) return;
    const observer = new ResizeObserver(([entry]) => {
      setChartWidth(Math.max(1, Math.round(entry.contentRect.width)));
    });
    observer.observe(svgElement);
    return () => observer.disconnect();
  }, [svgElement]);

  const data = [...rows]
    .sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt))
    .slice(-8);
  if (data.length < 2) {
    return (
      <div className="drought-trend-empty">
        ข้อมูลยังไม่พอแสดงแนวโน้ม · ต้องมีผลวัดอย่างน้อย 2 ครั้ง
      </div>
    );
  }

  const width = chartWidth;
  const height = 178;
  const left = 46;
  const right = 14;
  const top = 14;
  const bottom = 34;
  const values = data.map((row) => row.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const pad = Math.max((rawMax - rawMin) * 0.22, rawMax * 0.06, 1);
  const min = kind === "rain" ? Math.min(0, rawMin) : Math.max(0, rawMin - pad);
  const max = rawMax + pad;
  const start = Date.parse(data[0].measuredAt);
  const end = Date.parse(data[data.length - 1].measuredAt);
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const xFor = (index: number) =>
    end === start
      ? left + (plotWidth * index) / (data.length - 1)
      : left +
        ((Date.parse(data[index].measuredAt) - start) / (end - start)) *
          plotWidth;
  const yFor = (value: number) =>
    top + ((max - value) / (max - min || 1)) * plotHeight;
  const points = data
    .map((row, index) => `${xFor(index)},${yFor(row.value)}`)
    .join(" ");
  const ticks = [0, 1, 2].map((index) => max - ((max - min) * index) / 2);
  const unit = kind === "water" ? "ลบ.ม." : "มม.";
  const valueFormat = new Intl.NumberFormat("th-TH", {
    maximumFractionDigits: 1,
  });

  return (
    <div className="drought-trend-chart">
      <svg
        ref={setSvgElement}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`แนวโน้ม${kind === "water" ? "ปริมาณน้ำใช้ได้" : "ปริมาณฝน"} ${data.length} ครั้งล่าสุด`}
      >
        <title>{`แนวโน้ม${kind === "water" ? "ปริมาณน้ำใช้ได้" : "ปริมาณฝน"} ${data.length} ครั้งล่าสุด`}</title>
        {ticks.map((tick, index) => {
          const y = top + (plotHeight * index) / 2;
          return (
            <g key={index}>
              <line
                x1={left}
                x2={width - right}
                y1={y}
                y2={y}
                className="drought-trend-gridline"
              />
              <text
                x={left - 8}
                y={y + 4}
                textAnchor="end"
                className="drought-trend-tick"
              >
                {valueFormat.format(tick)}
              </text>
            </g>
          );
        })}
        <polyline points={points} className={`drought-trend-line ${kind}`} />
        {data.map((row, index) => (
          <g key={`${row.measuredAt}-${index}`}>
            <circle
              cx={xFor(index)}
              cy={yFor(row.value)}
              r="4"
              className={`drought-trend-point ${kind}`}
            >
              <title>{`${row.label} · ${formatDate(row.measuredAt)} · ${valueFormat.format(row.value)} ${unit}`}</title>
            </circle>
            <text
              x={xFor(index)}
              y={height - 8}
              textAnchor={
                index === 0
                  ? "start"
                  : index === data.length - 1
                    ? "end"
                    : "middle"
              }
              className="drought-trend-date"
            >
              {new Date(row.measuredAt).toLocaleDateString("th-TH", {
                day: "numeric",
                month: "short",
                timeZone: "Asia/Bangkok",
              })}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function WaterSituationDashboard({
  riskPoints,
  waterMeasurements,
  rainMeasurements,
  resources,
  waterSources,
  supportRequests,
  floodReports = [],
  scopeLabel = "พื้นที่ทั้งหมด",
  dataAsOf,
  dataMode = "demo",
  onVillageSelect,
}: WaterSituationPageProps) {
  const [riskFilter, setRiskFilter] = useState<"ทั้งหมด" | VillageRiskLevel>(
    "ทั้งหมด",
  );
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
  const [selectedMapArea, setSelectedMapArea] =
    useState<MapAreaSelection | null>(null);
  const [isMapDetailClosed, setIsMapDetailClosed] = useState(false);
  const [trendKind, setTrendKind] = useState<"water" | "rain">("water");
  const [trendSourceId, setTrendSourceId] = useState("");
  const [detailRisk, setDetailRisk] = useState<VillageRiskLevel | null>(null);
  const [detailSearch, setDetailSearch] = useState("");
  const [visibleVillageCount, setVisibleVillageCount] = useState(20);
  const [showAllWaterSources, setShowAllWaterSources] = useState(false);
  const [showAllMapWaterSources, setShowAllMapWaterSources] = useState(false);
  const [dialogView, setDialogView] = useState<
    "villages" | "water" | "case" | null
  >(null);
  const [selectedVillage, setSelectedVillage] =
    useState<VillageRiskPoint | null>(null);
  const [demoOpenedCase, setDemoOpenedCase] = useState<SupportRequest | null>(
    null,
  );
  const [isEditingReport, setIsEditingReport] = useState(false);
  const [reportDraft, setReportDraft] = useState<ReportDraft>(newReportDraft);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialogView && dialog && !dialog.open) dialog.showModal();
    if (!dialogView && dialog?.open) dialog.close();
  }, [dialogView]);

  const filteredPoints = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("th-TH");
    return riskPoints.filter((point) => {
      const matchesRisk = riskFilter === "ทั้งหมด" || point.risk === riskFilter;
      const text = [
        point.villageName,
        point.villageNo,
        point.subdistrictName,
        point.districtName,
      ]
        .join(" ")
        .toLocaleLowerCase("th-TH");
      return matchesRisk && (!query || text.includes(query));
    });
  }, [riskPoints, riskFilter, search]);

  const selectedPoint = isMapDetailClosed
    ? undefined
    : (filteredPoints.find((point) => point.id === selectedId) ??
      filteredPoints[0]);
  const mapAreaResourceMatch =
    selectedMapArea?.subdistrictName?.replace(/^ต\./, "") ||
    selectedMapArea?.districtName ||
    selectedPoint?.subdistrictName.replace(/^ต\./, "") ||
    selectedPoint?.districtName;
  const mapAreaPoints = selectedMapArea
    ? filteredPoints.filter(
        (point) =>
          point.districtName === selectedMapArea.districtName &&
          (!selectedMapArea.subdistrictName ||
            point.subdistrictName === selectedMapArea.subdistrictName),
      )
    : selectedPoint
      ? filteredPoints.filter(
          (point) =>
            point.subdistrictName === selectedPoint.subdistrictName &&
            point.districtName === selectedPoint.districtName,
        )
      : [];
  const mapAreaRiskCounts = riskOrder.map((risk) => ({
    risk,
    count: mapAreaPoints.filter((point) => point.risk === risk).length,
  }));
  const mapAreaTopRisk =
    mapAreaRiskCounts.find((item) => item.count > 0)?.risk ||
    selectedPoint?.risk;
  const mapAreaRisk =
    mapAreaTopRisk || selectedPoint?.risk || "ไม่มีความเสี่ยง";
  const mapAreaGaugeValue = Math.round(
    ((riskOrder.length - riskOrder.indexOf(mapAreaRisk)) / riskOrder.length) *
      100,
  );
  const mapAreaResources =
    selectedMapArea || selectedPoint
      ? resources.filter(
          (resource) =>
            normalizeResourceStatus(resource.status) === "พร้อมใช้" &&
            ["เครื่องสูบ", "รถน้ำ"].includes(resourceCategory(resource.kind)) &&
            resource.areaName.includes(mapAreaResourceMatch || ""),
        )
      : [];
  const areaPopulation =
    mapAreaPoints.length &&
    mapAreaPoints.every((point) => point.population != null)
      ? mapAreaPoints.reduce((sum, point) => sum + (point.population ?? 0), 0)
      : null;
  const areaVulnerablePeople =
    mapAreaPoints.length &&
    mapAreaPoints.every((point) => point.vulnerablePeople != null)
      ? mapAreaPoints.reduce(
          (sum, point) => sum + (point.vulnerablePeople ?? 0),
          0,
        )
      : null;
  const areaWaterDays =
    mapAreaPoints.length &&
    mapAreaPoints.every((point) => point.waterDaysRemaining != null)
      ? Math.min(
          ...mapAreaPoints.map(
            (point) => point.waterDaysRemaining ?? Number.POSITIVE_INFINITY,
          ),
        )
      : null;
  const mapDetailAreaName =
    selectedMapArea?.subdistrictName ||
    selectedMapArea?.districtName ||
    selectedPoint?.subdistrictName ||
    "พื้นที่";
  const mapDetailDistrictName =
    selectedMapArea?.districtName || selectedPoint?.districtName || "";
  const latestWater = useMemo(
    () =>
      latestBy(
        waterMeasurements,
        (row) => row.waterSourceId,
        (row) => row.measuredAt,
      ),
    [waterMeasurements],
  );
  const mapAreaWaterSources =
    selectedPoint && mapAreaResourceMatch
      ? waterSources
          .filter((source) => source.areaName.includes(mapAreaResourceMatch))
          .sort((a, b) => (b.shareableM3 ?? -1) - (a.shareableM3 ?? -1))
      : [];
  const visibleMapWaterSources = showAllMapWaterSources
    ? mapAreaWaterSources
    : mapAreaWaterSources.slice(0, 3);
  const latestRain = useMemo(
    () =>
      latestBy(
        rainMeasurements,
        (row) => row.stationId,
        (row) => row.measuredAt,
      ),
    [rainMeasurements],
  );
  const rawRiskCounts = riskOrder.map((risk) => ({
    risk,
    count: riskPoints.filter((point) => point.risk === risk).length,
  }));
  const riskPercentTenths = rawRiskCounts.map(({ count }) =>
    riskPoints.length ? (count / riskPoints.length) * 1000 : 0,
  );
  const roundedRiskPercentTenths = riskPercentTenths.map(Math.floor);
  let remainingPercentTenths = riskPoints.length
    ? Math.max(
        0,
        1000 - roundedRiskPercentTenths.reduce((sum, value) => sum + value, 0),
      )
    : 0;
  const largestRemainders = riskPercentTenths
    .map((value, index) => ({
      index,
      remainder: value - roundedRiskPercentTenths[index],
    }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of largestRemainders) {
    if (remainingPercentTenths <= 0) break;
    roundedRiskPercentTenths[index] += 1;
    remainingPercentTenths -= 1;
  }
  const riskCounts = rawRiskCounts.map((row, index) => ({
    ...row,
    percent: roundedRiskPercentTenths[index] / 10,
  }));
  const lowWaterSources = latestWater
    .flatMap((row) => {
      const daysRemaining =
        row.estimatedDays ??
        (row.demandM3PerDay > 0 ? row.usableM3 / row.demandM3PerDay : null);
      return daysRemaining !== null && Number.isFinite(daysRemaining)
        ? [{ ...row, daysRemaining }]
        : [];
    })
    .sort((a, b) => a.daysRemaining - b.daysRemaining);
  const visibleLowWaterSources = showAllWaterSources
    ? lowWaterSources
    : lowWaterSources.slice(0, 3);
  const floodInProgress = floodReports.filter(
    (report) => !["คลี่คลายแล้ว", "ปิดงานแล้ว"].includes(report.status),
  );
  const sevenDayEnd = Date.parse(
    dataAsOf || latestRain[0]?.measuredAt || new Date().toISOString(),
  );
  const sevenDayStart = sevenDayEnd - 7 * 24 * 60 * 60 * 1000;
  const sevenDayRainByStation = new Map<
    string,
    { name: string; areaName: string; totalMm: number }
  >();
  for (const row of rainMeasurements) {
    const measuredAt = Date.parse(row.measuredAt);
    if (
      measuredAt < sevenDayStart ||
      measuredAt > sevenDayEnd ||
      row.accumulationHours > 24
    )
      continue;
    const station = sevenDayRainByStation.get(row.stationId) ?? {
      name: row.stationName || row.stationId,
      areaName: row.areaName,
      totalMm: 0,
    };
    station.totalMm += row.rainMm;
    sevenDayRainByStation.set(row.stationId, station);
  }
  const highestSevenDayRain = [...sevenDayRainByStation.values()].sort(
    (a, b) => b.totalMm - a.totalMm,
  )[0];
  const currentRainfallBand = highestSevenDayRain
    ? rainfallBandFor(highestSevenDayRain.totalMm)
    : null;
  const shownRiskVillages = detailRisk
    ? riskPoints.filter((point) => {
        if (point.risk !== detailRisk) return false;
        const query = detailSearch.trim().toLocaleLowerCase("th-TH");
        return (
          !query ||
          [
            point.villageName,
            point.villageNo,
            point.subdistrictName,
            point.districtName,
          ]
            .join(" ")
            .toLocaleLowerCase("th-TH")
            .includes(query)
        );
      })
    : [];
  const selectedVillageRequests = selectedVillage
    ? supportRequests.filter(
        (request) =>
          request.villageId === selectedVillage.id ||
          (normalizeVillageName(request.villageName) ===
            normalizeVillageName(selectedVillage.villageName) &&
            request.subdistrictName === selectedVillage.subdistrictName),
      )
    : [];
  const saveReportDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedVillage) return;
    const mapping = RISK_PRIORITY_CONFIG[selectedVillage.risk];
    const toOptionalNumber = (value: string) =>
      value.trim() ? Number(value) : undefined;
    const remainingDays =
      selectedVillage.waterDaysRemaining == null
        ? "ยังไม่มีข้อมูลจำนวนวันน้ำ"
        : `น้ำใช้ได้ประมาณ ${numberFormat.format(selectedVillage.waterDaysRemaining)} วัน`;
    setDemoOpenedCase({
      id: `CASE-DRAFT-${Date.now()}`,
      villageId: selectedVillage.id,
      villageName: selectedVillage.villageName,
      villageNo: selectedVillage.villageNo,
      subdistrictName: selectedVillage.subdistrictName,
      districtName: selectedVillage.districtName,
      issueKind: reportDraft.issueKind,
      priority: mapping.code,
      priorityReason: `${mapping.label} · ${remainingDays}`,
      affectedHouseholds: toOptionalNumber(reportDraft.affectedHouseholds),
      affectedPeople: toOptionalNumber(reportDraft.affectedPeople),
      requestedVolumeM3: toOptionalNumber(reportDraft.requestedVolumeM3),
      submittedAt: new Date().toISOString(),
      status: "ร่างรายงาน",
      reporterRole: reportDraft.reporterRole.trim() || undefined,
      reporterName: reportDraft.reporterName.trim(),
      reporterContact: reportDraft.reporterContact.trim() || undefined,
      occurredAt: reportDraft.occurredAt || undefined,
      situationDetails: reportDraft.situationDetails.trim(),
      vulnerablePeople: toOptionalNumber(reportDraft.vulnerablePeople),
      requestedResources: reportDraft.requestedResources.trim(),
    });
    setIsEditingReport(false);
  };
  const printReportDraft = () => {
    if (!isEditingReport) {
      setIsEditingReport(true);
      window.setTimeout(() => window.print(), 200);
      return;
    }
    window.print();
  };
  const selectedVillageWaterSources = selectedVillage
    ? waterSources.filter(
        (source) =>
          source.areaName.includes(
            selectedVillage.subdistrictName.replace(/^ต\./, ""),
          ) || source.areaName.includes(selectedVillage.districtName),
      )
    : [];
  const activeTrendSourceId =
    trendSourceId ||
    (trendKind === "water"
      ? waterMeasurements[0]?.waterSourceId
      : rainMeasurements[0]?.stationId) ||
    "";
  const trendRows =
    trendKind === "water"
      ? waterMeasurements
          .filter((row) => row.waterSourceId === activeTrendSourceId)
          .map((row) => ({
            measuredAt: row.measuredAt,
            value: row.usableM3,
            label: row.sourceName || row.waterSourceId,
          }))
      : rainMeasurements
          .filter((row) => row.stationId === activeTrendSourceId)
          .map((row) => ({
            measuredAt: row.measuredAt,
            value: row.rainMm,
            label: row.stationName || row.stationId,
          }));
  const trendSources =
    trendKind === "water"
      ? [
          ...new Map(
            waterMeasurements.map((row) => [
              row.waterSourceId,
              {
                id: row.waterSourceId,
                name: row.sourceName || row.waterSourceId,
              },
            ]),
          ).values(),
        ]
      : [
          ...new Map(
            rainMeasurements.map((row) => [
              row.stationId,
              { id: row.stationId, name: row.stationName || row.stationId },
            ]),
          ).values(),
        ];
  const mapWaterSourcePanel = (
    <section
      className="drought-map-water-sources"
      aria-label="แหล่งน้ำสำหรับช่วยเหลือในพื้นที่"
    >
      <div className="drought-map-water-heading">
        <div>
          <span
            className="drought-section-icon drought-section-icon-water"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24">
              <path d="M12 2.8S5.5 10.2 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10.2 12 2.8 12 2.8Z" />
              <path d="M9 15.2a3.1 3.1 0 0 0 3.1 3.1" />
            </svg>
          </span>
          <strong>แหล่งน้ำสำหรับช่วยเหลือ</strong>
        </div>
        <span>{numberFormat.format(mapAreaWaterSources.length)} แหล่ง</span>
      </div>
      {mapAreaWaterSources.some((source) => !source.verified) && (
        <p className="drought-map-water-warning">
          <b aria-hidden="true">ⓘ</b> ข้อมูลยังรอยืนยัน
        </p>
      )}
      {visibleMapWaterSources.length ? (
        <div className="drought-map-water-list">
          <div className="drought-map-water-table-head">
            <span>แหล่งน้ำ</span>
            <span>
              น้ำใช้ได้
              <br />
              (ลบ.ม.)
            </span>
            <span>
              แบ่งช่วยได้
              <br />
              (ลบ.ม.)
            </span>
          </div>
          {visibleMapWaterSources.map((source) => {
            const measurement = latestWater.find(
              (row) => row.waterSourceId === source.id,
            );
            const usableVolume = measurement?.usableM3 ?? source.latestVolumeM3;
            const measuredAt = measurement?.measuredAt ?? source.measuredAt;
            return (
              <article className="drought-map-water-row" key={source.id}>
                <div>
                  <strong>{source.name}</strong>
                  <small>
                    {source.type || "แหล่งน้ำ"} · วัดล่าสุด{" "}
                    {formatDate(measuredAt)}
                  </small>
                </div>
                <strong className="drought-map-water-value">
                  {usableVolume == null
                    ? "—"
                    : numberFormat.format(usableVolume)}
                </strong>
                <strong className="drought-map-water-share">
                  {source.shareableM3 == null
                    ? "—"
                    : numberFormat.format(source.shareableM3)}
                </strong>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="drought-map-water-empty">
          ยังไม่มีข้อมูลแหล่งน้ำที่เชื่อมกับพื้นที่นี้
        </p>
      )}
      {mapAreaWaterSources.length > 3 && (
        <button
          type="button"
          className="drought-low-water-all"
          onClick={() => setShowAllMapWaterSources((showAll) => !showAll)}
        >
          {showAllMapWaterSources
            ? "แสดง 3 แหล่ง"
            : `ดูทั้งหมด ${mapAreaWaterSources.length} แหล่ง`}
        </button>
      )}
    </section>
  );

  return (
    <section className="drought-page water-situation-page grid min-w-0 !gap-4 bg-transparent p-0 font-kanit">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-stretch gap-3">
          <span
            aria-hidden="true"
            className="mt-1 w-1.5 shrink-0 self-stretch rounded-full bg-[#1765a9]"
          />
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-[#263B50]">
              สถานการณ์ภัยแล้งและน้ำท่วม
            </h1>
            <p className="text-sm text-slate-500">
              ภาพรวมความเสี่ยง แหล่งน้ำ ฝน และน้ำท่วมขังใน{scopeLabel}
            </p>
          </div>
        </div>
      </header>

      <section
        className="grid grid-cols-[minmax(190px,0.88fr)_minmax(190px,0.88fr)_minmax(190px,0.88fr)_minmax(400px,1.9fr)] gap-3.5 max-[980px]:grid-cols-2 max-[680px]:grid-cols-1"
        aria-label="สรุปเหตุการณ์น้ำ ฝน และพื้นที่"
      >
        <article className="group flex min-h-[120px] min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 border-t-4 border-t-amber-500 bg-white p-3 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-medium text-slate-600">
                รายงานน้ำท่วมขังที่กำลังติดตาม
              </h3>
              <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-[#263B50]">
                {numberFormat.format(floodInProgress.length)}{" "}
                <small className="text-xs font-medium text-slate-500">เรื่อง</small>
              </p>
            </div>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 sm:h-10 sm:w-10">
              <svg
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M3 15.5c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 3-1.5" />
                <path d="M3 20c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 3-1.5" />
                <path d="M12 2.5S8.5 6.8 8.5 9.5a3.5 3.5 0 0 0 7 0C15.5 6.8 12 2.5 12 2.5Z" />
              </svg>
            </span>
          </div>
          <p className="mt-2 min-h-5 text-xs text-slate-500">
            {floodInProgress
              .slice(0, 2)
              .map((report) => report.villageName)
              .join(" · ") || "ไม่มีรายงานที่กำลังติดตาม"}
          </p>
        </article>
        <article className="group flex min-h-[120px] min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 border-t-4 border-t-[#1765a9] bg-white p-3 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-medium text-slate-600">
                จำนวนจุดหมู่บ้าน
              </h3>
              <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-[#263B50]">
                {numberFormat.format(filteredPoints.length)}{" "}
                <small className="text-xs font-medium text-slate-500">จุด</small>
              </p>
            </div>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1765a9] sm:h-10 sm:w-10">
              <svg
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M12 21s7-5.3 7-11.5a7 7 0 1 0-14 0C5 15.7 12 21 12 21Z" />
                <circle cx="12" cy="9.5" r="2.2" />
              </svg>
            </span>
          </div>
          <p className="mt-2 min-h-5 text-xs text-slate-500">
            ตามตัวกรองปัจจุบัน
          </p>
        </article>
        <article
          className={`group flex min-h-[120px] min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 border-t-4 border-t-sky-500 bg-white p-3 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-4${currentRainfallBand ? ` rain-level-${currentRainfallBand.key}` : ""}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-medium text-slate-600">
                ฝนสะสม 7 วันสูงสุด
              </h3>
              <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-[#263B50]">
                {highestSevenDayRain
                  ? numberFormat.format(highestSevenDayRain.totalMm)
                  : "—"}{" "}
                <small className="text-xs font-medium text-slate-500">มม.</small>
              </p>
            </div>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 sm:h-10 sm:w-10">
              <svg
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M7 14a4 4 0 1 1 .7-7.9A5.5 5.5 0 0 1 18 8a3 3 0 0 1-.2 6H7Z" />
                <path d="m9 17-1 3m6-3-1 3m6-3-1 3" />
              </svg>
            </span>
          </div>
          <p className="mt-2 min-h-5 text-xs text-slate-500">
            {highestSevenDayRain
              ? `${highestSevenDayRain.name} · ${highestSevenDayRain.areaName}`
              : "ยังไม่มีข้อมูลสะสมครบช่วง"}
          </p>
          {currentRainfallBand && (
            <span className="drought-rain-level-badge mt-2 self-start">
              <b aria-hidden="true">●</b>
              {currentRainfallBand.label}
            </span>
          )}
        </article>
        <section
          className="drought-risk-summary flex min-h-[100px] flex-col justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 max-[980px]:col-span-full max-[680px]:col-auto max-[680px]:px-3"
          aria-label="สัดส่วนพื้นที่ตามระดับความเสี่ยง"
        >
          <div className="drought-risk-summary-heading">
            <div>
              <strong>สัดส่วนพื้นที่ตามระดับความเสี่ยง</strong>
              <small>
                ทั้งหมด {numberFormat.format(riskPoints.length)} หมู่บ้าน
              </small>
            </div>
            <div className="flex items-center justify-end gap-2">
              <span className="drought-risk-summary-badge">
                เสี่ยงมาก {numberFormat.format(riskCounts[0]?.count ?? 0)}
              </span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 sm:h-10 sm:w-10">
                <svg
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M10.3 4.1 2.9 17a1.8 1.8 0 0 0 1.6 2.7h15a1.8 1.8 0 0 0 1.6-2.7L13.7 4.1a2 2 0 0 0-3.4 0Z" />
                  <path d="M12 9v4m0 3h.01" />
                </svg>
              </span>
            </div>
          </div>
          <div
            className="drought-risk-summary-bar"
            aria-label="สัดส่วนหมู่บ้านในแต่ละระดับความเสี่ยง"
          >
            {riskCounts.map(({ risk, count, percent }) => (
              <button
                key={risk}
                type="button"
                className={`drought-risk-summary-segment ${riskClass[risk]}`}
                style={{
                  flexGrow: Math.max(percent, count ? 1 : 0),
                  minWidth: count ? "10px" : 0,
                }}
                aria-label={`${risk} ${numberFormat.format(count)} หมู่บ้าน ${numberFormat.format(percent)} เปอร์เซ็นต์`}
                aria-pressed={riskFilter === risk}
                onClick={() => {
                  setRiskFilter(risk);
                  setDetailRisk(risk);
                  setDetailSearch("");
                  setVisibleVillageCount(20);
                  setDialogView("villages");
                }}
              />
            ))}
          </div>
          <div className="drought-risk-summary-legend">
            {riskCounts.map(({ risk, count, percent }) => (
              <button
                key={risk}
                type="button"
                className={`drought-risk-summary-item ${riskClass[risk]}`}
                aria-pressed={riskFilter === risk}
                onClick={() => {
                  setRiskFilter(risk);
                  setDetailRisk(risk);
                  setDetailSearch("");
                  setVisibleVillageCount(20);
                  setDialogView("villages");
                }}
              >
                <span>
                  <i aria-hidden="true" />
                  {risk}
                </span>
                <strong>{numberFormat.format(count)}</strong>
                <small>{numberFormat.format(percent)}%</small>
              </button>
            ))}
          </div>
        </section>
      </section>

      <section className="min-w-0">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="drought-map-layout">
            <RiskMap
              points={filteredPoints}
              selectedId={selectedPoint?.id}
              riskFilter={riskFilter}
              onRiskFilterChange={(risk) => {
                setRiskFilter(risk);
                setSelectedId(undefined);
                setSelectedMapArea(null);
                setIsMapDetailClosed(false);
              }}
              onSelect={(id, area, isCluster) => {
                setSelectedId(id);
                setSelectedMapArea(area);
                setIsMapDetailClosed(false);
                const selected = filteredPoints.find(
                  (point) => point.id === id,
                );
                if (selected && !isCluster) onVillageSelect?.(selected);
              }}
              resources={resources}
            />
            <div className="drought-map-side">
            <section
              className="grid gap-[9px] rounded-xl border border-[#B8CDE2] bg-[#F6FAFF] p-3.5"
              aria-label="ตัวกรองแผนที่"
            >
              <div className="flex items-center justify-between">
                <strong className="text-sm text-[#102B4A]">
                  ตัวกรองพื้นที่
                </strong>
                <small className="text-[11px] text-[#49627D]">
                  ปรับตัวกรองแผนที่
                </small>
              </div>
              <div className="grid gap-[7px]">
                <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-slate-600">
                  <span>ค้นหาหมู่บ้าน</span>
                  <input
                    className="min-h-9 w-full rounded-lg border border-[#B8CDE2] bg-white px-2.5 py-[7px] text-xs text-[#102B4A] outline-none focus:border-[#1875C9] focus:ring-2 focus:ring-[#E1F0FF]"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setSelectedId(undefined);
                      setSelectedMapArea(null);
                      setIsMapDetailClosed(false);
                    }}
                    placeholder="⌕  ค้นหาชื่อหมู่บ้านหรือเลขหมู่"
                  />
                </label>
              </div>
            </section>
            <aside
              className="drought-village-detail"
              aria-label="สรุปพื้นที่และแหล่งน้ำที่เลือก"
              aria-live="polite"
              tabIndex={0}
            >
              {selectedPoint ? (
                <>
                  <header
                    className={`drought-map-detail-hero ${riskClass[mapAreaRisk]}`}
                  >
                    <div className="drought-map-detail-title">
                      <h3>{mapDetailAreaName}</h3>
                      <p>
                        อ.{mapDetailDistrictName} · บ.
                        {selectedPoint.villageName} ม.{selectedPoint.villageNo}
                      </p>
                    </div>
                    <div
                      className={`drought-map-risk-gauge ${riskClass[mapAreaRisk]}`}
                      aria-label={`${mapAreaRisk} ${numberFormat.format(mapAreaPoints.length)} หมู่บ้าน`}
                    >
                      <svg
                        className="drought-map-risk-gauge-dial"
                        viewBox="0 0 64 36"
                        aria-hidden="true"
                      >
                        <path
                          className="drought-map-risk-gauge-track"
                          d="M 6 32 A 26 26 0 0 1 58 32"
                        />
                        <path
                          className="drought-map-risk-gauge-arc"
                          d="M 6 32 A 26 26 0 0 1 58 32"
                          pathLength="100"
                          strokeDasharray={`${mapAreaGaugeValue} 100`}
                        />
                        <line
                          className="drought-map-risk-gauge-needle"
                          x1="32"
                          y1="32"
                          x2={
                            32 +
                            22 *
                              Math.cos(
                                Math.PI + (mapAreaGaugeValue / 100) * Math.PI,
                              )
                          }
                          y2={
                            32 +
                            22 *
                              Math.sin(
                                Math.PI + (mapAreaGaugeValue / 100) * Math.PI,
                              )
                          }
                        />
                        <circle
                          className="drought-map-risk-gauge-pivot"
                          cx="32"
                          cy="32"
                          r="2.5"
                        />
                      </svg>
                      <strong>{mapAreaRisk}</strong>
                      <small>
                        {numberFormat.format(mapAreaPoints.length)} หมู่บ้าน
                      </small>
                    </div>
                    <button
                      className="drought-map-detail-close"
                      type="button"
                      aria-label="ปิดสรุปพื้นที่"
                      onClick={() => {
                        setIsMapDetailClosed(true);
                        setSelectedMapArea(null);
                        setSelectedId(undefined);
                      }}
                    >
                      ×
                    </button>
                  </header>
                  <div className="drought-map-detail-content">
                    <section
                      className="drought-area-status"
                      aria-label="สถานการณ์ในพื้นที่"
                    >
                      <div className="drought-area-status-heading">
                        <span
                          className="drought-section-icon drought-section-icon-water"
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 24 24">
                            <path d="M12 21s7-5.3 7-11.5a7 7 0 1 0-14 0C5 15.7 12 21 12 21Z" />
                            <circle cx="12" cy="9.5" r="2.2" />
                          </svg>
                        </span>
                        <strong>สถานการณ์ในพื้นที่</strong>
                      </div>
                      <div className="drought-area-status-metrics">
                        <article>
                          <span>น้ำเหลือน้อยสุด</span>
                          <strong>
                            {areaWaterDays == null
                              ? "—"
                              : numberFormat.format(areaWaterDays)}{" "}
                            <small>{areaWaterDays == null ? "" : "วัน"}</small>
                          </strong>
                        </article>
                        <article>
                          <span>ประชากร</span>
                          <strong>
                            {areaPopulation == null
                              ? "—"
                              : numberFormat.format(areaPopulation)}{" "}
                            <small>{areaPopulation == null ? "" : "คน"}</small>
                          </strong>
                        </article>
                        <article>
                          <span>กลุ่มเปราะบาง</span>
                          <strong>
                            {areaVulnerablePeople == null
                              ? "—"
                              : numberFormat.format(areaVulnerablePeople)}{" "}
                            <small>
                              {areaVulnerablePeople == null ? "" : "คน"}
                            </small>
                          </strong>
                        </article>
                      </div>
                      <div className="drought-area-resource-summary">
                        <div className="drought-area-resource-heading">
                          <strong>สรรพกำลังพร้อมใช้</strong>
                          <b>
                            {numberFormat.format(mapAreaResources.length)} หน่วย
                          </b>
                        </div>
                        <div className="drought-area-resource-row">
                          <span>รถน้ำ</span>
                          <span>
                            {numberFormat.format(
                              mapAreaResources.filter(
                                (resource) =>
                                  resourceCategory(resource.kind) === "รถน้ำ",
                              ).length,
                            )}
                          </span>
                        </div>
                        <div className="drought-area-resource-row">
                          <span>เครื่องสูบ</span>
                          <span>
                            {numberFormat.format(
                              mapAreaResources.filter(
                                (resource) =>
                                  resourceCategory(resource.kind) ===
                                  "เครื่องสูบ",
                              ).length,
                            )}
                          </span>
                        </div>
                      </div>
                      {dataMode === "demo" && (
                        <p className="drought-area-demo-note">
                          ข้อมูลประชากร กลุ่มเปราะบาง
                          และวันคงเหลือไม่มีในไฟล์ต้นทาง
                        </p>
                      )}
                    </section>
                    {mapWaterSourcePanel}
                  </div>
                  <footer className="drought-map-detail-footer">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVillage(selectedPoint);
                        setDialogView("water");
                      }}
                    >
                      ⌕ ค้นหาแหล่งน้ำ
                    </button>
                    <button
                      type="button"
                      className="is-primary"
                      onClick={() => {
                        setSelectedVillage(selectedPoint);
                        setDemoOpenedCase(null);
                        setReportDraft(newReportDraft());
                        setIsEditingReport(true);
                        setDialogView("case");
                      }}
                    >
                      ▤ เปิดเรื่อง
                    </button>
                  </footer>
                </>
              ) : (
                <div className="drought-map-detail-empty">
                  เลือกหมู่บ้านบนแผนที่เพื่อดูสรุปพื้นที่
                </div>
              )}
            </aside>
          </div>
        </div>
        </div>

        <p className="drought-data-note">
          ควรยืนยันวันที่ประเมินและเกณฑ์จัดระดับกับหน่วยงานก่อนใช้ข้อมูลนี้ส่งคำเตือนจริง
        </p>
      </section>

      <div className="drought-overview-grid">
        <section
          className="drought-low-water-panel min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          aria-label="แหล่งน้ำที่คาดว่าจะเหลือใช้ได้น้อยที่สุด"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="drought-heading-with-icon">
              <span
                className="drought-section-icon drought-section-icon-water"
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24">
                  <path d="M12 2.8S5.5 10.2 5.5 14.6a6.5 6.5 0 0 0 13 0C18.5 10.2 12 2.8 12 2.8Z" />
                  <path d="M9 15.2a3.1 3.1 0 0 0 3.1 3.1" />
                </svg>
              </span>
              <div>
                <div className="border-l-4 border-[#1765a9] pl-2.5">
                  <h2 className="m-0 text-lg font-semibold text-[#263B50]">
                    แหล่งน้ำที่ควรติดตาม
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    เรียงตามจำนวนวันที่คาดว่าน้ำจะใช้ได้
                  </p>
                </div>
              </div>
            </div>
            <span className="drought-count-pill">
              {lowWaterSources.length} แหล่ง
            </span>
          </div>
          {lowWaterSources.length ? (
            <div className="drought-low-water-table-wrap">
              <table className="drought-low-water-table">
                <thead>
                  <tr>
                    <th scope="col">แหล่งน้ำ / พื้นที่</th>
                    <th scope="col">เหลือใช้</th>
                    <th scope="col">น้ำใช้ได้</th>
                    <th scope="col">สถานะ / วันที่วัด</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLowWaterSources.map((source) => {
                    const daysClass =
                      source.daysRemaining <
                      DROUGHT_CONFIG.waterRemainingDays.redBelow
                        ? "is-critical"
                        : source.daysRemaining <=
                            DROUGHT_CONFIG.waterRemainingDays.yellowThrough
                          ? "is-warning"
                          : "is-safe";
                    const daysLabel =
                      daysClass === "is-critical"
                        ? "วิกฤต"
                        : daysClass === "is-warning"
                          ? "ใกล้หมด"
                          : "เพียงพอ";
                    const waterSource = waterSources.find(
                      (item) => item.id === source.waterSourceId,
                    );
                    const isVerified =
                      waterSource?.verified === true ||
                      ["VERIFIED", "ยืนยันแล้ว"].includes(
                        source.verificationStatus || "",
                      );
                    return (
                      <tr key={source.waterSourceId}>
                        <td data-label="แหล่งน้ำ / พื้นที่">
                          <strong>
                            {source.sourceName || source.waterSourceId}
                          </strong>
                          <small>{source.areaName}</small>
                        </td>
                        <td data-label="เหลือใช้">
                          <span
                            className={`drought-days-remaining ${daysClass}`}
                          >
                            <strong>
                              {numberFormat.format(source.daysRemaining)}
                            </strong>
                            <small>วัน · {daysLabel}</small>
                          </span>
                        </td>
                        <td data-label="น้ำใช้ได้">
                          <strong className="drought-low-water-volume-value">
                            {numberFormat.format(source.usableM3)}{" "}
                            <small>ลบ.ม.</small>
                          </strong>
                        </td>
                        <td data-label="สถานะ / วันที่วัด">
                          <span
                            className={`drought-water-verification ${isVerified ? "is-verified" : "is-unverified"}`}
                          >
                            <b aria-hidden="true">{isVerified ? "✓" : "?"}</b>
                            {isVerified ? "ยืนยันแล้ว" : "รอยืนยันข้อมูล"}
                          </span>
                          <small className="drought-low-water-measured">
                            {formatDate(source.measuredAt)}
                          </small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="drought-low-water-empty">
              ยังไม่มีข้อมูลปริมาณน้ำใช้ได้และอัตราการใช้ต่อวัน
            </div>
          )}
          {lowWaterSources.length > 3 && (
            <button
              type="button"
              className="drought-low-water-all"
              onClick={() => setShowAllWaterSources((visible) => !visible)}
            >
              {showAllWaterSources
                ? "แสดง 3 รายการ"
                : `ดูทั้งหมด ${lowWaterSources.length} แหล่ง`}
            </button>
          )}
          <p className="drought-low-water-note">
            จำนวนวัน = น้ำใช้ได้ ÷ ปริมาณใช้ต่อวัน
          </p>
        </section>
      </div>

      <section className="grid min-w-0 gap-3.5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-lg font-semibold text-[#263B50]">
              แนวโน้มและประวัติการตรวจวัดล่าสุด
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              เลือกประเภทและจุดวัดเพื่อดูกราฟย้อนหลัง
              พร้อมตารางค่าล่าสุดของทุกจุด
            </p>
          </div>
          <div
            className="drought-trend-controls"
            role="group"
            aria-label="เลือกชนิดข้อมูลที่ต้องการดู"
          >
            <button
              type="button"
              className={trendKind === "water" ? "is-active" : ""}
              aria-pressed={trendKind === "water"}
              onClick={() => {
                setTrendKind("water");
                setTrendSourceId("");
              }}
            >
              <span aria-hidden="true">≈</span> ระดับน้ำ
            </button>
            <button
              type="button"
              className={trendKind === "rain" ? "is-active" : ""}
              aria-pressed={trendKind === "rain"}
              onClick={() => {
                setTrendKind("rain");
                setTrendSourceId("");
              }}
            >
              <span aria-hidden="true">☂</span> ปริมาณฝน
            </button>
          </div>
        </div>
        <div className="drought-trend-toolbar">
          <label className="drought-field">
            <span>
              {trendKind === "water"
                ? "เลือกแหล่งน้ำสำหรับดูแนวโน้ม"
                : "เลือกสถานีสำหรับดูแนวโน้ม"}
            </span>
            <select
              value={activeTrendSourceId}
              onChange={(event) => setTrendSourceId(event.target.value)}
            >
              {trendSources.map((source) => (
                <option value={source.id} key={source.id}>
                  {source.name}
                </option>
              ))}
              {!trendSources.length && <option value="">ไม่มีจุดวัด</option>}
            </select>
          </label>
          {trendRows.length > 0 && (
            <div className="drought-trend-current">
              <small>ค่าล่าสุด</small>
              <strong>
                {numberFormat.format(
                  trendRows
                    .slice()
                    .sort(
                      (a, b) =>
                        Date.parse(b.measuredAt) - Date.parse(a.measuredAt),
                    )[0].value,
                )}{" "}
                <span>{trendKind === "water" ? "ลบ.ม." : "มม."}</span>
              </strong>
            </div>
          )}
        </div>
        <MeasurementTrend rows={trendRows} kind={trendKind} />
        <div className="drought-history-table-heading">
          <strong>
            {trendKind === "water"
              ? "ค่าล่าสุดของทุกแหล่งน้ำ"
              : "ปริมาณฝนล่าสุดของทุกสถานี"}
          </strong>
          <span>
            {trendKind === "water"
              ? `${latestWater.length} แหล่งน้ำ`
              : `${latestRain.length} จุดวัด`}
          </span>
        </div>
        <div className="drought-table-wrap">
          {trendKind === "water" ? (
            <table className="drought-table">
              <thead>
                <tr>
                  <th>แหล่งน้ำ / พื้นที่</th>
                  <th>น้ำใช้ได้</th>
                  <th>วันที่วัด</th>
                </tr>
              </thead>
              <tbody>
                {latestWater.slice(0, 8).map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.sourceName || row.waterSourceId}</strong>
                      <small>{row.areaName}</small>
                    </td>
                    <td>{numberFormat.format(row.usableM3)} ลบ.ม.</td>
                    <td>{formatDate(row.measuredAt)}</td>
                  </tr>
                ))}
                {!latestWater.length && (
                  <tr>
                    <td colSpan={3} className="drought-empty-state">
                      ยังไม่มีประวัติการวัดน้ำ
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="drought-table">
              <thead>
                <tr>
                  <th>สถานี / พื้นที่</th>
                  <th>ฝนสะสม</th>
                  <th>วันที่วัด</th>
                </tr>
              </thead>
              <tbody>
                {latestRain.slice(0, 8).map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.stationName || row.stationId}</strong>
                      <small>
                        {row.areaName} · สะสม {row.accumulationHours} ชม.
                      </small>
                    </td>
                    <td>{numberFormat.format(row.rainMm)} มม.</td>
                    <td>{formatDate(row.measuredAt)}</td>
                  </tr>
                ))}
                {!latestRain.length && (
                  <tr>
                    <td colSpan={3} className="drought-empty-state">
                      ยังไม่มีประวัติฝน
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <dialog
        ref={dialogRef}
        className="drought-detail-dialog"
        aria-labelledby="drought-dialog-title"
        onCancel={(event) => {
          event.preventDefault();
          setDialogView(null);
        }}
        onClose={() => setDialogView(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setDialogView(null);
        }}
      >
        <div className="drought-dialog-content">
          <header className="drought-dialog-header">
            <div>
              {dialogView === "villages" && (
                <>
                  <p className="drought-eyebrow">
                    รายการหมู่บ้าน{dataMode === "demo" ? " · DEMO" : ""}
                  </p>
                  <h2 id="drought-dialog-title">
                    {detailRisk
                      ? `${detailRisk} · ${RISK_PRIORITY_CONFIG[detailRisk].code} ${RISK_PRIORITY_CONFIG[detailRisk].label}`
                      : "รายชื่อหมู่บ้าน"}
                  </h2>
                  <p>เลือกหมู่บ้านเพื่อค้นหาแหล่งน้ำหรือเปิดดูเรื่อง</p>
                </>
              )}
              {dialogView === "water" && (
                <>
                  <p className="drought-eyebrow">
                    แหล่งน้ำในพื้นที่{dataMode === "demo" ? " · DEMO" : ""}
                  </p>
                  <h2 id="drought-dialog-title">
                    ค้นหาแหล่งน้ำ · {selectedVillage?.villageName}
                  </h2>
                  <p>
                    {selectedVillage?.subdistrictName} · อ.
                    {selectedVillage?.districtName}
                  </p>
                </>
              )}
              {dialogView === "case" && (
                <>
                  <p className="drought-eyebrow">
                    {isEditingReport
                      ? "แบบรายงานเหตุภัยด้านน้ำ"
                      : `รายละเอียดเรื่อง · ${dataMode === "demo" ? "DEMO" : "ระบบกลาง"}`}
                  </p>
                  <h2 id="drought-dialog-title">
                    {isEditingReport
                      ? "ร่างรายงานเหตุและขอรับความช่วยเหลือ"
                      : `เรื่องของ ${selectedVillage?.villageName}`}
                  </h2>
                  <p>
                    {selectedVillage?.villageName} ·{" "}
                    {selectedVillage?.subdistrictName} · อ.
                    {selectedVillage?.districtName} ·{" "}
                    {selectedVillage
                      ? RISK_PRIORITY_CONFIG[selectedVillage.risk].code
                      : ""}
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              className="drought-dialog-close"
              aria-label="ปิดหน้าต่าง"
              onClick={() => setDialogView(null)}
            >
              ปิด
            </button>
          </header>

          {dialogView === "villages" && (
            <>
              <label className="drought-field drought-dialog-search">
                <span>ค้นหาหมู่บ้าน ตำบล หรืออำเภอ</span>
                <input
                  autoFocus
                  value={detailSearch}
                  onChange={(event) => {
                    setDetailSearch(event.target.value);
                    setVisibleVillageCount(20);
                  }}
                  placeholder="พิมพ์ชื่อหรือพื้นที่"
                />
              </label>
              <div className="drought-village-list" aria-live="polite">
                {shownRiskVillages
                  .slice(0, visibleVillageCount)
                  .map((point) => {
                    const mapping = RISK_PRIORITY_CONFIG[point.risk];
                    return (
                      <article
                        className={`drought-village-risk-row ${riskClass[point.risk]}`}
                        key={point.id}
                      >
                        <div className="drought-village-risk-title">
                          <strong>{point.villageName}</strong>
                          <span>
                            {point.villageNo} · {point.subdistrictName} · อ.
                            {point.districtName}
                          </span>
                          <span
                            className={`drought-priority-badge ${mapping.code.toLowerCase()}`}
                          >
                            <b aria-hidden="true">
                              {mapping.code === "P1"
                                ? "▲"
                                : mapping.code === "P2"
                                  ? "◆"
                                  : mapping.code === "P3"
                                    ? "●"
                                    : "✓"}
                            </b>
                            {mapping.code} · {mapping.label}
                          </span>
                        </div>
                        <p>
                          น้ำใช้ได้ประมาณ{" "}
                          <b>
                            {point.waterDaysRemaining == null
                              ? "ไม่ระบุ"
                              : `${numberFormat.format(point.waterDaysRemaining)} วัน`}
                          </b>{" "}
                          · ประชากร{" "}
                          <b>
                            {point.population == null
                              ? "ไม่ระบุ"
                              : `${numberFormat.format(point.population)} คน`}
                          </b>{" "}
                          · กลุ่มเปราะบาง{" "}
                          <b>
                            {point.vulnerablePeople == null
                              ? "ไม่ระบุ"
                              : `${numberFormat.format(point.vulnerablePeople)} คน`}
                          </b>
                        </p>
                        <div className="drought-village-risk-actions">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedVillage(point);
                              setDialogView("water");
                            }}
                          >
                            ⌕ ค้นหาแหล่งน้ำ
                          </button>
                          <button
                            type="button"
                            className="is-primary"
                            onClick={() => {
                              setSelectedVillage(point);
                              setDemoOpenedCase(null);
                              setReportDraft(newReportDraft());
                              setIsEditingReport(true);
                              setDialogView("case");
                            }}
                          >
                            ▤ เปิดเรื่อง
                          </button>
                        </div>
                      </article>
                    );
                  })}
                {!shownRiskVillages.length && (
                  <div className="drought-empty-state">
                    ไม่พบหมู่บ้านตามคำค้นหา
                  </div>
                )}
              </div>
              {shownRiskVillages.length > visibleVillageCount && (
                <button
                  type="button"
                  className="drought-dialog-more"
                  onClick={() => setVisibleVillageCount((count) => count + 20)}
                >
                  แสดงเพิ่มอีก 20 หมู่บ้าน
                </button>
              )}
              {dataMode === "demo" && (
                <p className="drought-demo-data-note">
                  ข้อมูลประชากร กลุ่มเปราะบาง และจำนวนวันคงเหลือไม่มีในไฟล์ JSON
                  ต้นทาง จึงแสดงเป็นไม่ระบุ
                </p>
              )}
            </>
          )}

          {dialogView === "water" && (
            <div className="drought-dialog-records">
              {selectedVillageWaterSources.map((source) => {
                const measurement = latestWater.find(
                  (row) => row.waterSourceId === source.id,
                );
                const volume = measurement?.usableM3 ?? source.latestVolumeM3;
                const demand =
                  measurement?.demandM3PerDay ?? source.demandM3PerDay;
                const days =
                  measurement?.estimatedDays ??
                  (volume != null && demand && demand > 0
                    ? volume / demand
                    : null);
                return (
                  <article key={source.id}>
                    <span
                      className="drought-section-icon drought-section-icon-water"
                      aria-hidden="true"
                    >
                      ≈
                    </span>
                    <div>
                      <strong>{source.name}</strong>
                      <small>
                        {source.areaName} · {source.type || "แหล่งน้ำ"}
                      </small>
                      <small>
                        น้ำใช้ได้{" "}
                        {volume == null
                          ? "ไม่ระบุ"
                          : `${numberFormat.format(volume)} ลบ.ม.`}
                        {days == null
                          ? ""
                          : ` · คาดว่าใช้ได้ ${numberFormat.format(days)} วัน`}
                      </small>
                    </div>
                    <span
                      className={`drought-verification-label ${source.verified ? "is-verified" : "is-unverified"}`}
                    >
                      <b aria-hidden="true">{source.verified ? "✓" : "?"}</b>
                      {source.verified ? "ยืนยันแล้ว" : "รอยืนยันข้อมูล"}
                    </span>
                  </article>
                );
              })}
              {!selectedVillageWaterSources.length && (
                <div className="drought-empty-state">
                  ยังไม่มีแหล่งน้ำที่เชื่อมโยงกับพื้นที่นี้ในชุดข้อมูล
                </div>
              )}
            </div>
          )}

          {dialogView === "case" &&
            (isEditingReport && selectedVillage ? (
              <form className="drought-report-form" onSubmit={saveReportDraft}>
                <div className="drought-report-paper">
                  <header className="drought-report-heading">
                    <span>ศูนย์จัดการภัยด้านน้ำ · จังหวัดขอนแก่น</span>
                    <h3>แบบรายงานเหตุและขอรับความช่วยเหลือ</h3>
                    <small>
                      {dataMode === "demo"
                        ? "ร่างรายงาน · DEMO"
                        : "ร่างรายงาน · ยังไม่ส่งเข้าระบบกลาง"}
                    </small>
                  </header>
                  <div className="drought-report-reference">
                    <span>เลขที่ร่าง: DRAFT-{selectedVillage.id}</span>
                    <span>
                      จัดทำเมื่อ {formatDate(new Date().toISOString())}
                    </span>
                    <span>
                      ระดับแนะนำ:{" "}
                      <b>
                        {RISK_PRIORITY_CONFIG[selectedVillage.risk].code} ·{" "}
                        {RISK_PRIORITY_CONFIG[selectedVillage.risk].label}
                      </b>
                    </span>
                  </div>
                  <p className="drought-report-subject">
                    <strong>เรื่อง</strong>{" "}
                    ขอรายงานสถานการณ์ภัยด้านน้ำและขอรับการสนับสนุน
                  </p>
                  <p className="drought-report-recipient">
                    <strong>เรียน</strong> ผู้อำนวยการศูนย์จัดการภัยด้านน้ำ
                    จังหวัดขอนแก่น
                  </p>
                  <p className="drought-report-intro">
                    ข้าพเจ้าขอรายงานสถานการณ์ในพื้นที่ตามข้อมูลและรายละเอียดต่อไปนี้
                  </p>

                  <div className="drought-report-location">
                    <span>พื้นที่ที่เลือกจากแผนที่</span>
                    <strong>
                      {selectedVillage.villageName} ·{" "}
                      {selectedVillage.villageNo}
                    </strong>
                    <small>
                      {selectedVillage.subdistrictName} · อ.
                      {selectedVillage.districtName} ·{" "}
                      {selectedVillage.latitude.toFixed(5)},{" "}
                      {selectedVillage.longitude.toFixed(5)}
                    </small>
                  </div>

                  <div className="drought-report-fields">
                    <label className="drought-report-field">
                      <span>ประเภทเหตุ</span>
                      <select
                        value={reportDraft.issueKind}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            issueKind: event.target
                              .value as SupportRequest["issueKind"],
                          }))
                        }
                      >
                        <option value="ขาดแคลนน้ำ">ขาดแคลนน้ำ</option>
                        <option value="น้ำท่วมขัง">น้ำท่วมขัง</option>
                        <option value="ระบบประปาขัดข้อง">
                          ระบบประปาขัดข้อง
                        </option>
                        <option value="อื่นๆ">อื่น ๆ</option>
                      </select>
                    </label>
                    <label className="drought-report-field">
                      <span>เริ่มเกิดเหตุเมื่อ</span>
                      <input
                        type="datetime-local"
                        value={reportDraft.occurredAt}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            occurredAt: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="drought-report-field">
                      <span>
                        ผู้รายงาน <b>*</b>
                      </span>
                      <input
                        required
                        value={reportDraft.reporterName}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            reporterName: event.target.value,
                          }))
                        }
                        placeholder="ชื่อและนามสกุล"
                      />
                    </label>
                    <label className="drought-report-field">
                      <span>ตำแหน่ง / หน่วยงาน</span>
                      <input
                        value={reportDraft.reporterRole}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            reporterRole: event.target.value,
                          }))
                        }
                        placeholder="เช่น ผู้ใหญ่บ้าน / อบต."
                      />
                    </label>
                    <label className="drought-report-field">
                      <span>เบอร์ติดต่อ</span>
                      <input
                        type="tel"
                        value={reportDraft.reporterContact}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            reporterContact: event.target.value,
                          }))
                        }
                        placeholder="กรอกหมายเลขโทรศัพท์"
                      />
                    </label>
                    <label className="drought-report-field">
                      <span>ครัวเรือนที่ได้รับผลกระทบ</span>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={reportDraft.affectedHouseholds}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            affectedHouseholds: event.target.value,
                          }))
                        }
                        placeholder="จำนวนครัวเรือน"
                      />
                    </label>
                    <label className="drought-report-field">
                      <span>ประชาชนที่ได้รับผลกระทบ</span>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={reportDraft.affectedPeople}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            affectedPeople: event.target.value,
                          }))
                        }
                        placeholder="จำนวนคน"
                      />
                    </label>
                    <label className="drought-report-field">
                      <span>กลุ่มเปราะบางที่ได้รับผลกระทบ</span>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={reportDraft.vulnerablePeople}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            vulnerablePeople: event.target.value,
                          }))
                        }
                        placeholder="จำนวนคน (ถ้ามี)"
                      />
                    </label>
                    <label className="drought-report-field">
                      <span>ปริมาณน้ำที่ขอรับ (ลบ.ม.)</span>
                      <input
                        type="number"
                        min="0"
                        inputMode="decimal"
                        value={reportDraft.requestedVolumeM3}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            requestedVolumeM3: event.target.value,
                          }))
                        }
                        placeholder="ระบุเมื่อทราบ"
                      />
                    </label>
                    <label className="drought-report-field is-wide">
                      <span>
                        รายละเอียดสถานการณ์ <b>*</b>
                      </span>
                      <textarea
                        required
                        rows={3}
                        value={reportDraft.situationDetails}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            situationDetails: event.target.value,
                          }))
                        }
                        placeholder="เขียนสิ่งที่เกิดขึ้น ระยะเวลา และผลกระทบที่พบ"
                      />
                    </label>
                    <label className="drought-report-field is-wide">
                      <span>
                        ความช่วยเหลือที่ต้องการ <b>*</b>
                      </span>
                      <textarea
                        required
                        rows={2}
                        value={reportDraft.requestedResources}
                        onChange={(event) =>
                          setReportDraft((draft) => ({
                            ...draft,
                            requestedResources: event.target.value,
                          }))
                        }
                        placeholder="เช่น ขอรถบรรทุกน้ำ 2 คัน หรือเครื่องสูบน้ำ 1 เครื่อง"
                      />
                    </label>
                  </div>

                  {dataMode === "demo" && (
                    <p className="drought-report-warning">
                      ไฟล์ JSON ไม่มีข้อมูลจำนวนวันน้ำ ประชากร และกลุ่มเปราะบาง
                      กรุณาตรวจสอบข้อมูลเหล่านี้กับผู้รายงานก่อนใช้จริง
                    </p>
                  )}
                  <footer className="drought-report-signature">
                    <span>
                      ผู้รายงาน{" "}
                      <strong>
                        {reportDraft.reporterName ||
                          "................................................"}
                      </strong>
                    </span>
                    <span>
                      วันที่จัดทำ{" "}
                      <strong>{formatDate(new Date().toISOString())}</strong>
                    </span>
                  </footer>
                </div>
                <div className="drought-report-actions">
                  <button
                    type="button"
                    className="drought-dialog-close"
                    onClick={() => setIsEditingReport(false)}
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    className="drought-report-print"
                    onClick={printReportDraft}
                  >
                    พิมพ์ / บันทึก PDF · A4
                  </button>
                  <button type="submit" className="is-primary">
                    บันทึกร่างรายงาน
                  </button>
                </div>
                <p className="drought-demo-data-note">
                  พิมพ์แล้วเลือก “บันทึกเป็น PDF” และกระดาษ A4 ·
                  บันทึกไว้ชั่วคราวในหน้าจอนี้เท่านั้น
                  ยังไม่ได้ส่งไปยังหน่วยงานหรือระบบ LINE
                </p>
              </form>
            ) : (
              <div className="drought-dialog-records">
                {selectedVillageRequests.map((request) => (
                  <article key={request.id}>
                    <span
                      className={`drought-priority-badge ${request.priority.toLowerCase()}`}
                    >
                      <b aria-hidden="true">
                        {request.priority === "P1"
                          ? "▲"
                          : request.priority === "P2"
                            ? "◆"
                            : request.priority === "P3"
                              ? "●"
                              : "✓"}
                      </b>
                      {request.priority}
                    </span>
                    <div>
                      <strong>
                        {request.issueKind} · {request.status}
                      </strong>
                      <small>{request.priorityReason}</small>
                      <small>
                        ประชาชน{" "}
                        {numberFormat.format(request.affectedPeople ?? 0)} คน ·
                        ส่งเรื่อง {formatDate(request.submittedAt)}
                      </small>
                      {request.situationDetails && (
                        <small>รายละเอียด: {request.situationDetails}</small>
                      )}
                      {request.requestedResources && (
                        <small>
                          ขอรับการช่วยเหลือ: {request.requestedResources}
                        </small>
                      )}
                    </div>
                  </article>
                ))}
                {demoOpenedCase &&
                  demoOpenedCase.villageId === selectedVillage?.id && (
                    <article>
                      <span
                        className={`drought-priority-badge ${demoOpenedCase.priority.toLowerCase()}`}
                      >
                        {demoOpenedCase.priority}
                      </span>
                      <div>
                        <strong>
                          {demoOpenedCase.issueKind} · {demoOpenedCase.status}
                        </strong>
                        <small>{demoOpenedCase.priorityReason}</small>
                        {demoOpenedCase.reporterName && (
                          <small>
                            ผู้รายงาน: {demoOpenedCase.reporterName}
                            {demoOpenedCase.reporterRole
                              ? ` · ${demoOpenedCase.reporterRole}`
                              : ""}
                          </small>
                        )}
                        {demoOpenedCase.situationDetails && (
                          <small>
                            รายละเอียด: {demoOpenedCase.situationDetails}
                          </small>
                        )}
                        {demoOpenedCase.requestedResources && (
                          <small>
                            ขอรับการช่วยเหลือ:{" "}
                            {demoOpenedCase.requestedResources}
                          </small>
                        )}
                        <small>
                          ประชาชน{" "}
                          {numberFormat.format(
                            demoOpenedCase.affectedPeople ?? 0,
                          )}{" "}
                          คน · {formatDate(demoOpenedCase.submittedAt)}
                        </small>
                        <button
                          type="button"
                          className="drought-report-print"
                          onClick={printReportDraft}
                        >
                          พิมพ์ / บันทึก PDF · A4
                        </button>
                      </div>
                    </article>
                  )}
                {!selectedVillageRequests.length &&
                  demoOpenedCase?.villageId !== selectedVillage?.id && (
                    <div className="drought-no-case">
                      <strong>ยังไม่มีเรื่องที่เชื่อมกับหมู่บ้านนี้</strong>
                      <p>
                        เริ่มกรอกร่างรายงานสถานการณ์และคำขอรับความช่วยเหลือได้เลย
                      </p>
                      <button
                        type="button"
                        className="is-primary"
                        onClick={() => {
                          setReportDraft(newReportDraft());
                          setIsEditingReport(true);
                        }}
                      >
                        เริ่มกรอกรายงาน
                      </button>
                    </div>
                  )}
                {(selectedVillageRequests.length > 0 ||
                  (demoOpenedCase &&
                    demoOpenedCase.villageId === selectedVillage?.id)) &&
                  selectedVillage && (
                    <button
                      type="button"
                      className="drought-dialog-more"
                      onClick={() => {
                        setReportDraft(newReportDraft());
                        setIsEditingReport(true);
                      }}
                    >
                      ร่างรายงานฉบับใหม่
                    </button>
                  )}
                {selectedVillage && (
                  <p className="drought-demo-data-note">
                    ขั้นต่อไป: ตรวจทานและส่งรายงานให้หน่วยงานยืนยัน
                    ก่อนนำเลขที่รายงานไปใช้ขอสรรพกำลัง ·
                    ร่างนี้ยังอยู่ในหน้าจอชั่วคราว
                  </p>
                )}
              </div>
            ))}
        </div>
      </dialog>
    </section>
  );
}
