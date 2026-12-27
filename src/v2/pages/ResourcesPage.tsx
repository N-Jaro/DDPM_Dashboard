import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { BorrowResourceModal } from "../components/BorrowResourceModal";
import {
  CATEGORY_LABELS,
  OWNER_LEVEL_LABELS,
  RESOURCE_STATUS_META,
  type DroughtIssue,
  type ResourceCategory,
  type ResourceRecord,
  type ResourceStatus,
} from "../types";

export function ResourcesPage() {
  const { user, canWrite } = useAuth();
  const isLocal =
    user?.role === "amphoe_officer" || user?.role === "tambon_officer";

  const [scope, setScope] = useState<"all" | "my_area">(
    isLocal ? "my_area" : "all",
  );
  const [category, setCategory] = useState<string>("all");
  const [borrowedOnly, setBorrowedOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [issues, setIssues] = useState<DroughtIssue[]>([]);
  const [borrowItem, setBorrowItem] = useState<ResourceRecord | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add resource simple form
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
  }, [category, borrowedOnly, scope, search]);

  useEffect(() => {
    load();
  }, [load]);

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            ทะเบียนทรัพยากรและการยืมใช้งานข้ามพื้นที่
          </h1>
          <p className="text-sm text-slate-600">
            เห็นชัดเจนว่าใครเป็นเจ้าของ (ตำบล/อำเภอ/จังหวัด) และปัจจุบันถูกนำไปใช้งานที่ไหน
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-800"
          >
            + เพิ่มทรัพยากรในสังกัด
          </button>
        )}
      </div>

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

      {/* Resource Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {resources.map((r) => {
          const meta = RESOURCE_STATUS_META[r.status];
          return (
            <div
              key={r.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3"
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
