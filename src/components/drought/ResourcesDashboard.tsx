import { useEffect, useMemo, useState } from "react";
import "../../styles/drought-pages.css";
import type {
  DroughtDataMode,
  ResourceItem,
  SupportRequest,
  WaterSourceRecord,
} from "../../types/DroughtDashboard";
import {
  DROUGHT_CONFIG,
  normalizeResourceStatus,
  resourceCategory,
  RESOURCE_STATUS_CONFIG,
  type CanonicalResourceStatus,
} from "../../data/droughtConfig";
import { DataFreshness } from "./DataFreshness";

export interface ResourcesPageProps {
  /** Lists are expected to be scoped by the shared area controls. */
  resources: ResourceItem[];
  waterSources: WaterSourceRecord[];
  supportRequests?: SupportRequest[];
  scopeLabel?: string;
  dataAsOf?: string;
  dataMode?: DroughtDataMode;
}

type StatusGroup = CanonicalResourceStatus;
const priorityOrder = ["P1", "P2", "P3", "P4"] as const;
const statusOrder = Object.keys(
  RESOURCE_STATUS_CONFIG,
) as CanonicalResourceStatus[];

const numberFormat = new Intl.NumberFormat("th-TH", {
  maximumFractionDigits: 1,
});

function statusGroup(status: string): StatusGroup {
  return normalizeResourceStatus(status);
}

function statusLabel(status: string) {
  return RESOURCE_STATUS_CONFIG[normalizeResourceStatus(status)].label;
}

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

export function ResourcesDashboard({
  resources,
  waterSources,
  supportRequests = [],
  scopeLabel = "พื้นที่ทั้งหมด",
  dataAsOf,
  dataMode = "demo",
}: ResourcesPageProps) {
  const [statusFilter, setStatusFilter] = useState("ทั้งหมด");
  const [registerTab, setRegisterTab] = useState<"resources" | "water">(
    "resources",
  );
  const [registerSearch, setRegisterSearch] = useState("");
  const [registerTypeFilter, setRegisterTypeFilter] = useState("ทั้งหมด");
  const [waterVerificationFilter, setWaterVerificationFilter] = useState<
    "ทั้งหมด" | "ยืนยันแล้ว" | "รอยืนยันข้อมูล"
  >("ทั้งหมด");
  const [showAllRegisterItems, setShowAllRegisterItems] = useState(false);
  const [requestPriorityFilter, setRequestPriorityFilter] = useState<
    "ทั้งหมด" | "P1"
  >("ทั้งหมด");
  const [expandedRequestId, setExpandedRequestId] = useState<string | null>(
    null,
  );
  const [ageReferenceTime, setAgeReferenceTime] = useState(0);
  const [resourceDataStale, setResourceDataStale] = useState(false);
  useEffect(() => {
    const updateStaleness = () => {
      setAgeReferenceTime(Date.now());
      const updatedAt = dataAsOf ? Date.parse(dataAsOf) : Number.NaN;
      setResourceDataStale(
        !Number.isFinite(updatedAt) ||
          (Date.now() - updatedAt) / 3_600_000 >
            DROUGHT_CONFIG.dataFreshnessWarningHours,
      );
    };
    updateStaleness();
    const timer = window.setInterval(updateStaleness, 60_000);
    return () => window.clearInterval(timer);
  }, [dataAsOf]);

  const counts = useMemo(() => {
    const groups: Record<StatusGroup, number> = {
      พร้อมใช้: 0,
      จองแล้ว: 0,
      กำลังขนย้าย: 0,
      กำลังปฏิบัติงาน: 0,
      ซ่อมบำรุง: 0,
      รอยืนยันข้อมูล: 0,
    };
    resources.forEach((resource) => {
      groups[statusGroup(resource.status)] += 1;
    });
    return groups;
  }, [resources]);

  const activeRequests = supportRequests
    .filter((request) => request.status !== "ปิดงานแล้ว")
    .slice()
    .sort(
      (a, b) =>
        priorityOrder.indexOf(a.priority) - priorityOrder.indexOf(b.priority) ||
        Date.parse(a.submittedAt) - Date.parse(b.submittedAt),
    );
  const visibleRequests = activeRequests.filter(
    (request) =>
      requestPriorityFilter === "ทั้งหมด" ||
      request.priority === requestPriorityFilter,
  );
  const allocationSummaries = (
    [
      { label: "รถบรรทุกน้ำ", kind: "รถน้ำ", unit: "หน่วย" },
      { label: "เครื่องสูบน้ำ", kind: "เครื่องสูบ", unit: "หน่วย" },
      { label: "ท่อส่งน้ำ", kind: "ท่อส่งน้ำ", unit: "หน่วย" },
      {
        label: "แหล่งน้ำสำรอง",
        kind: "แหล่งน้ำ",
        unit: "ลบ.ม.",
        byVolume: true,
      },
    ] as { label: string; kind: string; unit: string; byVolume?: boolean }[]
  ).map((item) => {
    const items = resources.filter(
      (resource) => resourceCategory(resource.kind) === item.kind,
    );
    const sourceTotal = waterSources.reduce(
      (sum, source) => sum + (source.shareableM3 ?? 0),
      0,
    );
    const total = item.byVolume ? sourceTotal : items.length;
    const ready = item.byVolume
      ? waterSources
          .filter((source) => source.verified)
          .reduce((sum, source) => sum + (source.shareableM3 ?? 0), 0)
      : items.filter((resource) => statusGroup(resource.status) === "พร้อมใช้")
          .length;
    return {
      ...item,
      total,
      ready,
      percent: total ? (ready / total) * 100 : 0,
    };
  });
  const ringCircumference = 2 * Math.PI * 15;
  const ringSegments = statusOrder.reduce<
    Array<{
      group: (typeof statusOrder)[number];
      segmentLength: number;
      offset: number;
    }>
  >((segments, group) => {
    const segmentLength = resources.length
      ? (counts[group] / resources.length) * ringCircumference
      : 0;
    const offset = segments.length
      ? segments[segments.length - 1].offset +
        segments[segments.length - 1].segmentLength
      : 0;
    segments.push({ group, segmentLength, offset });
    return segments;
  }, []);
  const selectedStatus: StatusGroup | null =
    statusFilter === "ทั้งหมด" ? null : statusGroup(statusFilter);
  const selectedStatusConfig = selectedStatus
    ? RESOURCE_STATUS_CONFIG[selectedStatus]
    : null;
  const selectedStatusCount = selectedStatus
    ? counts[selectedStatus]
    : resources.length;
  const renderStatusOption = (group: StatusGroup) => {
    const percent = resources.length
      ? (counts[group] / resources.length) * 100
      : 0;
    const percentText = percent.toFixed(1);
    return (
      <button
        type="button"
        key={group}
        className={`resource-status-row status-${RESOURCE_STATUS_CONFIG[group].className} ${statusFilter === group ? "is-selected" : ""}`}
        aria-label={`กรองรายการ${RESOURCE_STATUS_CONFIG[group].label} ${counts[group]} รายการ ${percentText}%`}
        aria-pressed={statusFilter === group}
        onClick={() =>
          setStatusFilter(statusFilter === group ? "ทั้งหมด" : group)
        }
      >
        <span className="resource-status-row-main">
          <span className="resource-status-row-label">
            <i aria-hidden="true" />
            {RESOURCE_STATUS_CONFIG[group].label}
          </span>
          <span className="resource-status-row-values">
            <strong>{numberFormat.format(counts[group])}</strong>
            <small>{percentText}%</small>
          </span>
        </span>
        <span className="resource-status-track" aria-hidden="true">
          <span
            style={{ width: `${Math.max(percent, resources.length ? 1 : 0)}%` }}
          />
        </span>
      </button>
    );
  };

  const registerSearchTerm = registerSearch.trim().toLocaleLowerCase("th-TH");
  const resourceKinds = [
    ...new Set(resources.map((resource) => resource.kind)),
  ].sort((a, b) => a.localeCompare(b, "th"));
  const waterKinds = [
    ...new Set(waterSources.map((source) => source.type || "แหล่งน้ำ")),
  ].sort((a, b) => a.localeCompare(b, "th"));
  const visibleResources = useMemo(
    () =>
      resources.filter((resource) => {
        const matchesStatus =
          statusFilter === "ทั้งหมด" ||
          statusLabel(resource.status) === statusFilter;
        const matchesType =
          registerTypeFilter === "ทั้งหมด" ||
          resource.kind === registerTypeFilter;
        const matchesSearch =
          !registerSearchTerm ||
          [resource.name, resource.kind, resource.areaName, resource.owner]
            .join(" ")
            .toLocaleLowerCase("th-TH")
            .includes(registerSearchTerm);
        return matchesStatus && matchesType && matchesSearch;
      }),
    [resources, statusFilter, registerTypeFilter, registerSearchTerm],
  );
  const visibleWaterSources = useMemo(
    () =>
      waterSources
        .filter(
          (source) =>
            waterVerificationFilter === "ทั้งหมด" ||
            (waterVerificationFilter === "ยืนยันแล้ว"
              ? source.verified
              : !source.verified),
        )
        .filter(
          (source) =>
            registerTypeFilter === "ทั้งหมด" ||
            (source.type || "แหล่งน้ำ") === registerTypeFilter,
        )
        .filter(
          (source) =>
            !registerSearchTerm ||
            [source.name, source.areaName, source.type]
              .join(" ")
              .toLocaleLowerCase("th-TH")
              .includes(registerSearchTerm),
        )
        .slice()
        .sort((a, b) => (a.name || "").localeCompare(b.name || "", "th")),
    [
      waterSources,
      waterVerificationFilter,
      registerTypeFilter,
      registerSearchTerm,
    ],
  );
  const registerItemCount =
    registerTab === "resources"
      ? visibleResources.length
      : visibleWaterSources.length;

  return (
    <section className="drought-page resources-page">
      <header className="drought-page-header">
        <div className="resources-page-title">
          <p className="drought-eyebrow">WATER SOURCES & RESPONSE RESOURCES</p>
          <h1>สรรพกำลังและแหล่งน้ำ</h1>
          <p className="drought-page-description">
            สถานะสรรพกำลังใน{scopeLabel}
          </p>
        </div>
        <div
          className={`drought-snapshot ${dataMode === "demo" ? "is-demo" : ""}`}
        >
          <span className="drought-live-dot" />
          <span>
            {dataMode === "demo" ? "DEMO · ข้อมูลจำลอง" : "ข้อมูลจากระบบ"}
          </span>
          <DataFreshness value={dataAsOf} />
        </div>
      </header>

      <section className="resource-status-overview" aria-label="สถานะสรรพกำลัง">
        <div
          className={`resource-ready-feature ${resourceDataStale ? "is-stale" : ""} ${selectedStatusConfig ? `is-status-${selectedStatusConfig.className}` : ""} ${selectedStatus ? "is-selected" : ""}`}
        >
          <div className="resource-ready-heading resource-ready-card-heading">
            <b aria-hidden="true">{selectedStatusConfig?.icon || "◉"}</b>
            <span>สถานะสรรพกำลัง</span>
            <small>DEMO · ตัวอย่าง</small>
          </div>
          <div className="resource-ready-chart">
            <svg
              className="resource-status-ring"
              viewBox="0 0 40 40"
              role="group"
              aria-label="เลือกสถานะจากวงแหวน"
            >
              <circle
                className="resource-status-ring-track"
                cx="20"
                cy="20"
                r="15"
                fill="none"
                strokeWidth="4.8"
              />
              {ringSegments.map(({ group, segmentLength, offset }) => (
                <circle
                  key={group}
                  className={`resource-status-ring-segment status-${RESOURCE_STATUS_CONFIG[group].className} ${selectedStatus === group ? "is-active" : selectedStatus ? "is-muted" : ""}`}
                  cx="20"
                  cy="20"
                  r="15"
                  fill="none"
                  strokeWidth={
                    selectedStatus === group
                      ? 6.4
                      : group === "พร้อมใช้" && !selectedStatus
                        ? 6.4
                        : 4.8
                  }
                  strokeDasharray={`${Math.max(0, segmentLength - (segmentLength > 0 ? 1 : 0))} ${ringCircumference}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 20 20)"
                  role="button"
                  tabIndex={0}
                  aria-label={`${RESOURCE_STATUS_CONFIG[group].label} ${numberFormat.format(counts[group])} รายการ`}
                  aria-pressed={selectedStatus === group}
                  onClick={() =>
                    setStatusFilter(statusFilter === group ? "ทั้งหมด" : group)
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setStatusFilter(
                        statusFilter === group ? "ทั้งหมด" : group,
                      );
                    }
                  }}
                />
              ))}
            </svg>
          </div>
          <div className="resource-ready-details">
            <div className="resource-ready-main">
              <span>
                <strong>{numberFormat.format(selectedStatusCount)}</strong>
                <small>
                  {selectedStatus
                    ? `${selectedStatusConfig?.label} จาก ${numberFormat.format(resources.length)} รายการ`
                    : "รายการทั้งหมด"}
                </small>
              </span>
            </div>
            <div className="resource-ready-footer">
              <span className="resource-status-action">
                แตะสีบนวงแหวนหรือเลือกสถานะทางขวา
              </span>
              <DataFreshness value={dataAsOf} />
            </div>
          </div>
        </div>
        <div className="resource-status-groups">
          <div className="resource-status-groups-header">
            <h2>แยกตามสถานะ</h2>
            <span>
              {numberFormat.format(resources.length)} รายการ ·{" "}
              {dataMode === "demo" ? "DEMO" : "LIVE"}
            </span>
          </div>
          <div
            className="resource-status-group"
            aria-label="พร้อมใช้ จองแล้ว กำลังขนย้าย"
          >
            {statusOrder.slice(0, 3).map(renderStatusOption)}
          </div>
          <div
            className="resource-status-group"
            aria-label="กำลังปฏิบัติงาน ซ่อมบำรุง รอยืนยันข้อมูล"
          >
            {statusOrder.slice(3).map(renderStatusOption)}
          </div>
        </div>
      </section>

      <div className="resource-followup-grid">
        <section className="drought-panel resource-requests-panel">
          <div className="drought-panel-heading">
            <div>
              <h2>คิวคำขอช่วยเหลือ</h2>
              <p>
                เรียงตาม Priority จากการประเมิน · {activeRequests.length}{" "}
                งานที่ยังไม่ปิด
              </p>
            </div>
            <div
              className="resource-request-filters"
              aria-label="ตัวกรองคิวคำขอ"
            >
              <button
                type="button"
                className={
                  requestPriorityFilter === "ทั้งหมด" ? "is-active" : ""
                }
                aria-pressed={requestPriorityFilter === "ทั้งหมด"}
                onClick={() => setRequestPriorityFilter("ทั้งหมด")}
              >
                ทั้งหมด {activeRequests.length}
              </button>
              <button
                type="button"
                className={requestPriorityFilter === "P1" ? "is-active" : ""}
                aria-pressed={requestPriorityFilter === "P1"}
                onClick={() => setRequestPriorityFilter("P1")}
              >
                P1 ·{" "}
                {
                  activeRequests.filter((request) => request.priority === "P1")
                    .length
                }
              </button>
            </div>
          </div>
          <div className="resource-request-list">
            {visibleRequests.map((request) => (
              <article
                className={`resource-request-card request-${request.priority.toLowerCase()}`}
                key={request.id}
              >
                <div className="resource-request-priority">
                  <span
                    className={`priority-chip priority-${request.priority.toLowerCase()}`}
                  >
                    {request.priority}
                  </span>
                  <span className="resource-request-status-text">
                    {request.status}
                  </span>
                </div>
                <div className="resource-request-main">
                  <h3>
                    {request.villageName} <small>{request.villageNo}</small>
                  </h3>
                  <p>
                    {request.issueKind} · {formatDate(request.submittedAt)}
                  </p>
                  {expandedRequestId === request.id && (
                    <div className="resource-request-expanded">
                      <p>
                        <strong>พื้นที่:</strong> {request.subdistrictName} · อ.
                        {request.districtName}
                      </p>
                      <p>
                        <strong>เหตุผล:</strong> {request.priorityReason}
                      </p>
                      <p>
                        {request.affectedHouseholds != null &&
                          `${numberFormat.format(request.affectedHouseholds)} ครัวเรือน`}
                        {request.affectedPeople != null &&
                          ` · ${numberFormat.format(request.affectedPeople)} คน`}
                        {request.requestedVolumeM3 != null &&
                          ` · ขอ ${numberFormat.format(request.requestedVolumeM3)} ลบ.ม.`}
                      </p>
                    </div>
                  )}
                </div>
                <div className="resource-request-actions">
                  <span
                    className={`resource-request-age ${request.priority === "P1" ? "is-urgent" : ""}`}
                  >
                    ◷ ค้างมา{" "}
                    {Math.max(
                      0,
                      Math.floor(
                        (ageReferenceTime - Date.parse(request.submittedAt)) /
                          86_400_000,
                      ),
                    )}{" "}
                    วัน
                  </span>
                  <button
                    type="button"
                    aria-expanded={expandedRequestId === request.id}
                    onClick={() =>
                      setExpandedRequestId(
                        expandedRequestId === request.id ? null : request.id,
                      )
                    }
                  >
                    {expandedRequestId === request.id
                      ? "ซ่อนรายละเอียด"
                      : "ดูรายละเอียด"}
                  </button>
                </div>
              </article>
            ))}
            {!visibleRequests.length && (
              <p className="drought-empty-state">ไม่พบคำขอตามตัวกรองนี้</p>
            )}
          </div>
          <p className="drought-data-note">
            แสดง {visibleRequests.length} จาก {activeRequests.length} งาน ·
            Priority เป็นข้อเสนอประกอบการจัดคิว
          </p>
        </section>

        <section className="drought-panel resource-capacity-panel">
          <div className="drought-panel-heading">
            <div>
              <h2>ปริมาณที่จัดสรรได้ตามทะเบียน</h2>
              <p>เทียบกับคำขอในคิวด้านซ้าย</p>
            </div>
          </div>
          <div className="resource-capacity-grid">
            {allocationSummaries.map((item) => (
              <article key={item.kind}>
                <div className="resource-capacity-line">
                  <strong>{item.label}</strong>
                  <span>
                    {item.kind === "แหล่งน้ำ" ? "ยืนยันแบ่งได้" : "พร้อมใช้"}{" "}
                    <b>{numberFormat.format(item.ready)}</b> จาก{" "}
                    {numberFormat.format(item.total)} {item.unit}
                  </span>
                </div>
                <div
                  className="resource-capacity-track"
                  role="img"
                  aria-label={`${item.label}: จัดสรรได้ ${numberFormat.format(item.ready)} จาก ${numberFormat.format(item.total)} ${item.unit}`}
                >
                  <span style={{ width: `${item.percent}%` }} />
                </div>
              </article>
            ))}
          </div>
          <p className="drought-data-note">
            ข้อมูลจำลอง · ตรวจสอบหน่วยและสถานะกับหน่วยงานก่อนจัดสรรจริง
          </p>
        </section>
      </div>

      <section
        className="drought-panel resource-register-panel"
        aria-labelledby="resource-register-title"
      >
        <div className="resource-register-heading">
          <h2 id="resource-register-title">ทะเบียน</h2>
        </div>
        <div
          className="resource-register-tabs"
          role="tablist"
          aria-label="ประเภททะเบียน"
        >
          <button
            type="button"
            role="tab"
            aria-selected={registerTab === "resources"}
            className={registerTab === "resources" ? "is-active" : ""}
            onClick={() => {
              setRegisterTab("resources");
              setShowAllRegisterItems(false);
              setRegisterTypeFilter("ทั้งหมด");
              setRegisterSearch("");
            }}
          >
            ทะเบียนสรรพกำลัง
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={registerTab === "water"}
            className={registerTab === "water" ? "is-active" : ""}
            onClick={() => {
              setRegisterTab("water");
              setShowAllRegisterItems(false);
              setRegisterTypeFilter("ทั้งหมด");
              setRegisterSearch("");
              setWaterVerificationFilter("ทั้งหมด");
            }}
          >
            ทะเบียนแหล่งน้ำ
          </button>
        </div>

        <div className="resource-register-filters">
          <label>
            <span>ค้นหา</span>
            <input
              type="search"
              value={registerSearch}
              onChange={(event) => setRegisterSearch(event.target.value)}
              placeholder="ชื่อ ชนิด หรือพื้นที่"
            />
          </label>
          <label>
            <span>ประเภท</span>
            <select
              value={registerTypeFilter}
              onChange={(event) => setRegisterTypeFilter(event.target.value)}
            >
              <option>ทั้งหมด</option>
              {(registerTab === "resources" ? resourceKinds : waterKinds).map(
                (kind) => (
                  <option key={kind}>{kind}</option>
                ),
              )}
            </select>
          </label>
          <label>
            <span>สถานะ</span>
            {registerTab === "resources" ? (
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option>ทั้งหมด</option>
                {statusOrder.map((group) => (
                  <option key={group}>{group}</option>
                ))}
              </select>
            ) : (
              <select
                value={waterVerificationFilter}
                onChange={(event) =>
                  setWaterVerificationFilter(
                    event.target.value as typeof waterVerificationFilter,
                  )
                }
              >
                <option>ทั้งหมด</option>
                <option>ยืนยันแล้ว</option>
                <option>รอยืนยันข้อมูล</option>
              </select>
            )}
          </label>
        </div>

        {registerTab === "resources" ? (
          <>
            <div
              className="resource-register-statuses"
              role="group"
              aria-label="กรองสถานะสรรพกำลัง"
            >
              <button
                type="button"
                className={statusFilter === "ทั้งหมด" ? "is-active" : ""}
                aria-pressed={statusFilter === "ทั้งหมด"}
                onClick={() => setStatusFilter("ทั้งหมด")}
              >
                ทั้งหมด {numberFormat.format(resources.length)}
              </button>
              {statusOrder.map((group) => (
                <button
                  type="button"
                  key={group}
                  className={statusFilter === group ? "is-active" : ""}
                  aria-pressed={statusFilter === group}
                  onClick={() => setStatusFilter(group)}
                >
                  {RESOURCE_STATUS_CONFIG[group].label}{" "}
                  {numberFormat.format(counts[group])}
                </button>
              ))}
            </div>
            <p className="resource-register-count">
              {statusFilter === "ทั้งหมด" ? "ทั้งหมด" : `รายการ${statusFilter}`}{" "}
              {numberFormat.format(visibleResources.length)} รายการ ·{" "}
              {scopeLabel}
            </p>
            <div className="resource-register-list">
              {visibleResources
                .slice(0, showAllRegisterItems ? visibleResources.length : 3)
                .map((resource) => {
                  const group = statusGroup(resource.status);
                  return (
                    <article
                      className="resource-register-row"
                      key={resource.id}
                    >
                      <div>
                        <strong>{resource.name}</strong>
                        <span>
                          {resource.kind} · {resource.areaName}
                        </span>
                      </div>
                      <span
                        className={`drought-status-pill status-${RESOURCE_STATUS_CONFIG[group].className}`}
                      >
                        <b aria-hidden="true">
                          {RESOURCE_STATUS_CONFIG[group].icon}
                        </b>
                        {statusLabel(resource.status)}
                      </span>
                    </article>
                  );
                })}
              {!visibleResources.length && (
                <p className="drought-empty-state">ไม่พบรายการตามตัวกรอง</p>
              )}
            </div>
          </>
        ) : (
          <>
            <div
              className="resource-register-statuses"
              role="group"
              aria-label="กรองสถานะแหล่งน้ำ"
            >
              {(["ทั้งหมด", "ยืนยันแล้ว", "รอยืนยันข้อมูล"] as const).map(
                (filter) => {
                  const count =
                    filter === "ทั้งหมด"
                      ? waterSources.length
                      : waterSources.filter((source) =>
                          filter === "ยืนยันแล้ว"
                            ? source.verified
                            : !source.verified,
                        ).length;
                  return (
                    <button
                      type="button"
                      key={filter}
                      className={
                        waterVerificationFilter === filter ? "is-active" : ""
                      }
                      aria-pressed={waterVerificationFilter === filter}
                      onClick={() => {
                        setWaterVerificationFilter(filter);
                        setShowAllRegisterItems(false);
                      }}
                    >
                      {filter} {numberFormat.format(count)}
                    </button>
                  );
                },
              )}
            </div>
            <p className="resource-register-count">
              ทั้งหมด {numberFormat.format(visibleWaterSources.length)} แหล่ง ·{" "}
              {scopeLabel}
            </p>
            <div className="resource-register-list">
              {visibleWaterSources
                .slice(0, showAllRegisterItems ? visibleWaterSources.length : 3)
                .map((source) => (
                  <article className="resource-register-row" key={source.id}>
                    <div>
                      <strong>{source.name}</strong>
                      <span>
                        {source.type || "แหล่งน้ำ"} · {source.areaName} ·
                        วัดล่าสุด {formatDate(source.measuredAt)}
                      </span>
                    </div>
                    <span
                      className={`resource-register-verification ${source.verified ? "is-verified" : "is-pending"}`}
                    >
                      {source.verified ? "✓ ยืนยันแล้ว" : "? รอยืนยันข้อมูล"}
                    </span>
                  </article>
                ))}
              {!visibleWaterSources.length && (
                <p className="drought-empty-state">
                  ยังไม่มีข้อมูลทะเบียนแหล่งน้ำ
                </p>
              )}
            </div>
          </>
        )}
        {registerItemCount > 3 && (
          <button
            type="button"
            className="resource-register-show-all"
            aria-expanded={showAllRegisterItems}
            onClick={() => setShowAllRegisterItems(!showAllRegisterItems)}
          >
            {showAllRegisterItems
              ? "แสดง 3 รายการ"
              : `แสดงตัวอย่าง 3 รายการ · ดูทั้งหมด ${numberFormat.format(registerItemCount)}`}
          </button>
        )}
      </section>
    </section>
  );
}
