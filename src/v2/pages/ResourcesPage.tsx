import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import { DroughtMap } from "../components/DroughtMap";
import {
  CATEGORY_LABELS,
  OWNER_LEVEL_LABELS,
  RESOURCE_STATUS_META,
  type DroughtIssue,
  type ResourceCategory,
  type ResourceHistoryItem,
  type ResourceRecord,
  type ResourceStatus,
} from "../types";

export function ResourcesPage() {
  const { user, canWrite } = useAuth();
  const isLocal =
    user?.role === "amphoe_officer" || user?.role === "tambon_officer";

  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [scope, setScope] = useState<"all" | "my_area">(
    isLocal ? "my_area" : "all",
  );
  const [category, setCategory] = useState<string>("all");
  const [borrowedOnly, setBorrowedOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [selectedResource, setSelectedResource] =
    useState<ResourceRecord | null>(null);
  const [borrowItem, setBorrowItem] = useState<ResourceRecord | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<
    Record<string, ResourceHistoryItem[]>
  >({});
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<ResourceCategory>("pump");
  const [newKind, setNewKind] = useState("เครื่องสูบน้ำ");
  const [newSpec, setNewSpec] = useState("");
  const [addError, setAddError] = useState("");

  const load = useCallback(async () => {
    const [resRes, issRes] = await Promise.all([
      api.getResources({
        category,
        borrowedOnly,
        scope,
        search: search.trim() || undefined,
      }),
      api.getIssues({ status: "active" }),
    ]);
    setResources(resRes.resources);
    setIssues(issRes.issues);
    setSelectedResource((prev) =>
      prev ? resRes.resources.find((r) => r.id === prev.id) || null : null,
    );
  }, [category, borrowedOnly, scope, search]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleHistory = async (id: string) => {
    if (openHistoryId === id) {
      setOpenHistoryId(null);
      return;
    }
    setOpenHistoryId(id);
    if (!historyMap[id]) {
      const res = await api.getResourceHistory(id);
      setHistoryMap((prev) => ({ ...prev, [id]: res.history }));
    }
  };

  const handleQuickStatus = async (r: ResourceRecord, status: ResourceStatus) => {
    setBusyId(r.id);
    try {
      await api.updateResourceStatus(r.id, status);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleReturn = async (r: ResourceRecord) => {
    setBusyId(r.id);
    try {
      await api.returnResource(r.id);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError("");
    try {
      const ownerLevel =
        user?.role === "tambon_officer"
          ? "tambon"
          : user?.role === "amphoe_officer"
            ? "amphoe"
            : "province";
      await api.createResource({
        name: newName.trim(),
        category: newCategory,
        kind: newKind.trim() || CATEGORY_LABELS[newCategory],
        spec: newSpec.trim(),
        owner_level: ownerLevel,
        owner_name: user?.organization || "สำนักงาน ปภ. จังหวัดขอนแก่น",
        owner_district_code: user?.districtCode,
        owner_subdistrict_code: user?.subdistrictCode,
      });
      setNewName("");
      setNewSpec("");
      setShowAdd(false);
      load();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "เพิ่มทรัพยากรไม่สำเร็จ");
    }
  };

  const overdueCount = resources.filter((r) => r.is_overdue).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            แผนที่และทะเบียนทรัพยากร / การยืมใช้ข้ามพื้นที่
          </h1>
          <p className="text-sm text-slate-600">
            ดูตำแหน่งจริงบนแผนที่เพื่อเทียบระยะทาง ตรวจสอบเจ้าของสังกัด โทรประสาน และกดส่งไปช่วยพื้นที่อื่นได้ทันที
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold ${
                viewMode === "map"
                  ? "bg-blue-700 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              🗺️ แผนที่ + รายการ
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold ${
                viewMode === "list"
                  ? "bg-blue-700 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              📋 แบบรายการทั้งหมด
            </button>
          </div>

          {canWrite && (
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-800"
            >
              + เพิ่มทรัพยากร
            </button>
          )}
        </div>
      </div>

      {overdueCount > 0 && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          ⏰ แจ้งเตือน: มีทรัพยากรที่ถูกยืมเกินกำหนดส่งคืน {overdueCount} รายการ — กดดูรายละเอียดเพื่อโทรติดตามหรือกดรับคืน
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "all", label: "ทั้งหมด" },
            { id: "water_source", label: "💧 แหล่งน้ำ" },
            { id: "pump", label: "⚙️ เครื่องสูบน้ำ" },
            { id: "vehicle", label: "🚒 รถน้ำ/ยานพาหนะ" },
            { id: "machine", label: "🚜 เครื่องจักรกล" },
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                category === c.id
                  ? "bg-blue-700 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {c.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setBorrowedOnly((v) => !v)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-bold ${
              borrowedOnly
                ? "border-amber-400 bg-amber-100 text-amber-900"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            🔄 เฉพาะที่ถูกยืมไปพื้นที่อื่น
          </button>

          {isLocal && (
            <div className="ml-auto flex gap-1.5">
              <button
                type="button"
                onClick={() => setScope("my_area")}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                  scope === "my_area"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                เขตของฉัน
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                  scope === "all"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                ทั้งจังหวัด
              </button>
            </div>
          )}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหาชื่อเครื่องจักร, รถน้ำ, แหล่งน้ำ, หรือชื่อหน่วยงานเจ้าของ..."
          className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm"
        />
      </div>

      {/* Resource Map Mode */}
      {viewMode === "map" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8">
            <DroughtMap
              issues={issues}
              resources={resources}
              showIssues={true}
              showResources={true}
              selectedResourceId={selectedResource?.id ?? null}
              onSelectResource={(r) => setSelectedResource(r)}
              heightClass="h-[460px]"
            />
          </div>
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm max-h-[460px] overflow-y-auto space-y-2.5">
            <div className="text-sm font-bold text-slate-900">
              รายการทรัพยากรบนแผนที่ ({resources.length})
            </div>
            <p className="text-xs text-slate-500">
              กดเลือกเพื่อซูมดูตำแหน่ง (ถ้าถูกยืม จะมีเส้นประเชื่อมกลับไปยังต้นสังกัด)
            </p>
            {resources.map((r) => {
              const meta = RESOURCE_STATUS_META[r.status];
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedResource(r)}
                  className={`w-full text-left rounded-xl border p-3 transition ${
                    selectedResource?.id === r.id
                      ? "border-blue-500 bg-blue-50/50"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 line-clamp-1">
                      {r.name}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.bg} ${meta.text}`}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600">
                    เจ้าของ: <strong>{r.owner_name}</strong>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    อยู่ปัจจุบัน: {r.current_location_label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Resource Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {resources.map((r) => {
          const meta = RESOURCE_STATUS_META[r.status];
          const history = historyMap[r.id] || [];
          return (
            <div
              key={r.id}
              className={`rounded-2xl border bg-white p-4 shadow-sm flex flex-col justify-between gap-3 ${
                selectedResource?.id === r.id
                  ? "border-blue-500 ring-2 ring-blue-100"
                  : "border-slate-200"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {CATEGORY_LABELS[r.category]}
                      </span>
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                        {OWNER_LEVEL_LABELS[r.owner_level]}
                      </span>
                      {r.is_overdue && (
                        <span className="rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          ⏰ ครบกำหนดส่งคืน
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900">
                      {r.name}
                    </h3>
                    {r.spec && (
                      <p className="text-xs text-slate-500">{r.spec}</p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${meta.bg} ${meta.text}`}
                  >
                    {meta.label}
                  </span>
                </div>

                {/* Clear Ownership vs Current Location Block */}
                <div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">สังกัดเจ้าของ:</span>
                    <span className="font-bold text-slate-900 text-right">
                      {r.owner_name}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">ตำแหน่งปัจจุบัน:</span>
                    <span className="font-semibold text-slate-800 text-right">
                      {r.current_location_label}
                    </span>
                  </div>
                  {r.is_borrowed && (
                    <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-900 font-semibold">
                      🔄 ถูกยืมไปช่วยงานโดย: {r.borrowed_by_org}
                      {r.borrowed_issue_title
                        ? ` (${r.borrowed_issue_title})`
                        : ""}
                    </div>
                  )}
                </div>

                {/* Owner Contact & Audit Trail toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  {r.owner_contact_phone ? (
                    <a
                      href={`tel:${r.owner_contact_phone.replace(/[^0-9+]/g, "")}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      📞 โทรต้นสังกัด: {r.owner_contact_phone}
                    </a>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => toggleHistory(r.id)}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    {openHistoryId === r.id ? "ซ่อนประวัติ" : "📜 ประวัติการยืมใช้"}
                  </button>
                </div>

                {openHistoryId === r.id && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                    <div className="font-bold text-slate-700">
                      ประวัติการเคลื่อนย้ายและยืมใช้:
                    </div>
                    {history.length === 0 ? (
                      <div className="text-slate-400">
                        ยังไม่มีประวัติการเคลื่อนย้าย
                      </div>
                    ) : (
                      history.slice(0, 5).map((h) => (
                        <div
                          key={h.id}
                          className="border-l-2 border-blue-400 pl-2 text-slate-700"
                        >
                          <div className="font-semibold">{h.note}</div>
                          <div className="text-[11px] text-slate-400">
                            {h.actor_name || "เจ้าหน้าที่"} ·{" "}
                            {new Date(h.created_at).toLocaleString("th-TH")}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* 1-Tap Officer Actions */}
              {r.can_manage && (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  {!r.is_borrowed && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { st: "available", label: "✓ พร้อมใช้" },
                          { st: "in_use", label: "ใช้งานในพื้นที่" },
                          { st: "maintenance", label: "ซ่อมบำรุง" },
                        ] as const
                      ).map((btn) => (
                        <button
                          key={btn.st}
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => handleQuickStatus(r, btn.st)}
                          className={`rounded-lg py-2 text-xs font-bold transition ${
                            r.status === btn.st
                              ? "bg-slate-900 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {r.is_borrowed ? (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => handleReturn(r)}
                      className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      ✓ ส่งคืนต้นสังกัด ({r.owner_name})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setBorrowItem(r)}
                      className="w-full rounded-xl bg-amber-600 py-2.5 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      🔄 ส่งไปช่วยพื้นที่อื่น / ให้ยืมใช้งาน
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Resource Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              เพิ่มทรัพยากรใหม่ในสังกัด
            </h3>
            <p className="text-xs text-slate-500">
              สังกัดเจ้าของ: <strong>{user?.organization}</strong>
            </p>
            {addError && (
              <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">
                {addError}
              </div>
            )}
            <form onSubmit={handleCreateResource} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  ประเภททรัพยากร
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => {
                    const c = e.target.value as ResourceCategory;
                    setNewCategory(c);
                    setNewKind(CATEGORY_LABELS[c]);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                >
                  <option value="water_source">แหล่งน้ำ / บ่อบาดาล / ประปา</option>
                  <option value="pump">เครื่องสูบน้ำ</option>
                  <option value="vehicle">รถบรรทุกน้ำ / ยานพาหนะ</option>
                  <option value="machine">เครื่องจักรกล (รถขุด/แบคโฮ)</option>
                  <option value="other">อุปกรณ์อื่นๆ</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  ชื่อทรัพยากร
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="เช่น รถบรรทุกน้ำ 6,000 ลิตร (อบต.ดงเค็ง)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  รายละเอียด / ความจุ (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={newSpec}
                  onChange={(e) => setNewSpec(e.target.value)}
                  placeholder="เช่น ความจุ 6,000 ลิตร พร้อมสายส่ง 100 เมตร"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-700 px-5 py-2 text-sm font-bold text-white"
                >
                  บันทึกทรัพยากร
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {borrowItem && (
        <BorrowResourceModal
          resource={borrowItem}
          issues={issues}
          onClose={() => setBorrowItem(null)}
          onSuccess={load}
        />
      )}
    </div>
  );
}
