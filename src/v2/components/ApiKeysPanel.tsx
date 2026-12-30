import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type {
  ApiAccessLogRecord,
  ApiKeyRecord,
  ApiKeyScope,
  DistrictItem,
} from "../types";
import { IconCheck, IconClipboard, IconPlus, IconShield, IconX } from "./Icons";

interface ApiKeysPanelProps {
  districts: DistrictItem[];
  onFlash: (msg: string) => void;
}

const SCOPE_META: Record<
  ApiKeyScope,
  { label: string; desc: string; sensitive?: boolean }
> = {
  "summary:read": {
    label: "summary:read",
    desc: "สรุปตัวเลข KPI ภาพรวมจังหวัด/อำเภอ",
  },
  "areas:read": {
    label: "areas:read",
    desc: "รายชื่อ 26 อำเภอ และ 199 ตำบลพร้อมพิกัด",
  },
  "issues:read": {
    label: "issues:read",
    desc: "จุดแจ้งเหตุภัยแล้ง สถานะ และทรัพยากรที่ส่งช่วย",
  },
  "resources:read": {
    label: "resources:read",
    desc: "ข้อมูลรถน้ำ เครื่องสูบน้ำ เครื่องจักร และแหล่งน้ำดิบ",
  },
  "pii:read": {
    label: "pii:read (PDPA)",
    desc: "รวมเบอร์โทรและ LINE ID ผู้แจ้ง/ผู้ดูแล (ปกติจะถูกปิดซ่อน)",
    sensitive: true,
  },
};

const ALL_SCOPES: ApiKeyScope[] = [
  "summary:read",
  "areas:read",
  "issues:read",
  "resources:read",
  "pii:read",
];

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function ApiKeysPanel({ districts, onFlash }: ApiKeysPanelProps) {
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Create Modal
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [scopes, setScopes] = useState<ApiKeyScope[]>([
    "summary:read",
    "areas:read",
    "issues:read",
    "resources:read",
  ]);
  const [allowedDistrict, setAllowedDistrict] = useState("");
  const [rateLimit, setRateLimit] = useState(60);
  const [expiresDays, setExpiresDays] = useState<string>("365");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // One-time revealed key after creation
  const [revealedKey, setRevealedKey] = useState<{
    name: string;
    rawKey: string;
  } | null>(null);
  const [copiedRaw, setCopiedRaw] = useState(false);

  // Logs modal
  const [logsTarget, setLogsTarget] = useState<ApiKeyRecord | null>(null);
  const [logs, setLogs] = useState<ApiAccessLogRecord[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getApiKeys();
      setKeys(res.api_keys);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleScope = (s: ApiKeyScope) => {
    setScopes((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s],
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scopes.length === 0) {
      setCreateError("กรุณาเลือกสิทธิ์ (Scope) อย่างน้อย 1 รายการ");
      return;
    }
    setCreateError("");
    setCreating(true);
    try {
      const exp = expiresDays.trim() ? Number(expiresDays) : null;
      const res = await api.createApiKey({
        name: name.trim(),
        organization: organization.trim(),
        scopes,
        allowed_district_code: allowedDistrict || null,
        rate_limit_per_min: rateLimit,
        expires_days: exp && exp > 0 ? exp : null,
      });
      setShowCreate(false);
      setRevealedKey({ name: res.api_key_record.name, rawKey: res.raw_api_key });
      setCopiedRaw(false);
      onFlash(`สร้าง API Key "${res.api_key_record.name}" เรียบร้อยแล้ว`);
      await load();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "สร้าง API Key ไม่สำเร็จ",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (k: ApiKeyRecord) => {
    try {
      await api.updateApiKey(k.id, { is_active: !k.is_active });
      onFlash(
        k.is_active
          ? `ระงับการใช้งาน API Key "${k.name}" แล้ว`
          : `เปิดใช้งาน API Key "${k.name}" อีกครั้งแล้ว`,
      );
      await load();
    } catch (err) {
      onFlash(err instanceof Error ? err.message : "เปลี่ยนสถานะไม่สำเร็จ");
    }
  };

  const handleDelete = async (k: ApiKeyRecord) => {
    if (
      !window.confirm(
        `ยืนยันลบ API Key "${k.name}" ถาวร? ระบบภายนอกที่ใช้คีย์นี้จะเชื่อมต่อไม่ได้ทันที`,
      )
    ) {
      return;
    }
    try {
      await api.deleteApiKey(k.id);
      onFlash(`ลบ API Key "${k.name}" เรียบร้อยแล้ว`);
      await load();
    } catch (err) {
      onFlash(err instanceof Error ? err.message : "ลบ API Key ไม่สำเร็จ");
    }
  };

  const openLogs = async (k: ApiKeyRecord) => {
    setLogsTarget(k);
    setLogsLoading(true);
    try {
      const res = await api.getApiKeyLogs(k.id);
      setLogs(res.logs);
    } finally {
      setLogsLoading(false);
    }
  };

  const baseUrl = window.location.origin;

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <IconShield size={16} className="text-[#0F2942]" />
            <span>ควบคุมสิทธิ์การเชื่อมต่อ External Data API (v1)</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            ออก API Key สำหรับระบบภายนอก กำหนด Scope ข้อมูล, จำกัดเขตอำเภอ, Rate Limit และตรวจสอบประวัติการเรียกใช้งาน
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api-docs/API_DOCS.md"
            download="DDPM_KhonKaen_API_DOCS.md"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <IconClipboard size={14} />
            <span>ดาวน์โหลดเอกสาร API</span>
          </a>
          <button
            type="button"
            onClick={() => {
              setName("");
              setOrganization("");
              setScopes([
                "summary:read",
                "areas:read",
                "issues:read",
                "resources:read",
              ]);
              setAllowedDistrict("");
              setRateLimit(60);
              setExpiresDays("365");
              setCreateError("");
              setShowCreate(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#173a5c]"
          >
            <IconPlus size={14} />
            <span>สร้าง API Key ใหม่</span>
          </button>
        </div>
      </div>

      {/* One-time Key Reveal Banner */}
      {revealedKey && (
        <div className="space-y-2.5 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-amber-900">
                คัดลอก API Key นี้เก็บไว้ทันที — ระบบจะแสดงคีย์เต็มเพียงครั้งเดียวเท่านั้น
              </div>
              <div className="text-xs text-amber-800">
                ชื่อคีย์: <strong>{revealedKey.name}</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRevealedKey(null)}
              className="rounded-lg p-1 text-amber-800 hover:bg-amber-200/60"
            >
              <IconX size={15} />
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="flex-1 overflow-x-auto rounded-xl border border-amber-300 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 select-all">
              {revealedKey.rawKey}
            </code>
            <button
              type="button"
              onClick={async () => {
                const ok = await copyText(revealedKey.rawKey);
                if (ok) {
                  setCopiedRaw(true);
                  window.setTimeout(() => setCopiedRaw(false), 2500);
                }
              }}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-bold text-white hover:bg-[#173a5c]"
            >
              {copiedRaw ? <IconCheck size={14} /> : <IconClipboard size={14} />}
              <span>{copiedRaw ? "คัดลอกแล้ว" : "คัดลอก API Key"}</span>
            </button>
          </div>
          <div className="rounded-xl bg-slate-900 px-3 py-2 font-mono text-[11px] text-emerald-300 overflow-x-auto">
            curl -H "X-API-Key: {revealedKey.rawKey}" {baseUrl}/api/v1/summary
          </div>
        </div>
      )}

      {/* Keys List */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
          กำลังโหลดรายการ API Keys...
        </div>
      ) : keys.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          ยังไม่มี API Key — กด <strong>"สร้าง API Key ใหม่"</strong> เพื่อเปิดสิทธิ์ให้ระบบภายนอกดึงข้อมูล
        </div>
      ) : (
        <div className="space-y-3">
          {keys.map((k) => {
            const isExpired =
              k.expires_at && new Date(k.expires_at).getTime() <= Date.now();
            return (
              <div
                key={k.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {k.name}
                    </span>
                    {k.organization && (
                      <span className="text-xs text-slate-500">
                        ({k.organization})
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        !k.is_active
                          ? "bg-red-100 text-red-700"
                          : isExpired
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {!k.is_active
                        ? "ระงับใช้งาน"
                        : isExpired
                          ? "หมดอายุแล้ว"
                          : "เปิดใช้งาน"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                      {k.key_prefix}••••••••
                    </code>
                    <span>
                      เขตข้อมูล:{" "}
                      <strong className="text-slate-700">
                        {k.allowed_district_name
                          ? `เฉพาะ อ.${k.allowed_district_name}`
                          : "ทั้งจังหวัดขอนแก่น"}
                      </strong>
                    </span>
                    <span>· {k.rate_limit_per_min} req/นาที</span>
                    <span>· เรียกแล้ว {k.request_count.toLocaleString()} ครั้ง</span>
                    {k.last_used_at && (
                      <span>
                        · ล่าสุด{" "}
                        {new Date(k.last_used_at).toLocaleString("th-TH", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {k.scopes.map((sc) => (
                      <span
                        key={sc}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          sc === "pii:read"
                            ? "border-amber-300 bg-amber-50 text-amber-900"
                            : "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        {sc}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openLogs(k)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    ประวัติเรียกใช้
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(k)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                      k.is_active
                        ? "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
                        : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    }`}
                  >
                    {k.is_active ? "ระงับชั่วคราว" : "เปิดใช้งาน"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(k)}
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    ลบถาวร
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create API Key Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                สร้าง API Key สำหรับระบบภายนอก
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5 p-5 text-xs">
              {createError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {createError}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    ชื่อระบบ / API Key *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="เช่น Khon Kaen BI Dashboard"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    หน่วยงานผู้ขอเชื่อมต่อ
                  </label>
                  <input
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="เช่น สำนักงานจังหวัดขอนแก่น"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-semibold text-slate-700">
                  สิทธิ์การเข้าถึงข้อมูล (Scopes) *
                </label>
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  {ALL_SCOPES.map((sc) => {
                    const meta = SCOPE_META[sc];
                    return (
                      <label
                        key={sc}
                        className="flex cursor-pointer items-start gap-2.5 rounded-lg p-1.5 hover:bg-white"
                      >
                        <input
                          type="checkbox"
                          checked={scopes.includes(sc)}
                          onChange={() => toggleScope(sc)}
                          className="mt-0.5"
                        />
                        <div>
                          <div
                            className={`font-mono font-bold ${
                              meta.sensitive ? "text-amber-800" : "text-slate-900"
                            }`}
                          >
                            {meta.label}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {meta.desc}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  จำกัดขอบเขตพื้นที่ข้อมูล (ไม่บังคับ)
                </label>
                <select
                  value={allowedDistrict}
                  onChange={(e) => setAllowedDistrict(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">ทั้งจังหวัดขอนแก่น (ทุกอำเภอ)</option>
                  {districts.map((d) => (
                    <option key={d.code} value={d.code}>
                      เฉพาะ อ.{d.name_th}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Rate Limit (ครั้ง/นาที)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={6000}
                    value={rateLimit}
                    onChange={(e) => setRateLimit(Number(e.target.value) || 60)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    อายุคีย์ (วัน — เว้นว่าง = ไม่หมดอายุ)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={expiresDays}
                    onChange={(e) => setExpiresDays(e.target.value)}
                    placeholder="365"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-[#0F2942] px-5 py-2 font-bold text-white hover:bg-[#173a5c] disabled:opacity-50"
                >
                  {creating ? "กำลังสร้าง..." : "สร้าง API Key"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Audit Logs Modal */}
      {logsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  ประวัติการเรียกใช้งาน API — {logsTarget.name}
                </h2>
                <div className="text-xs text-slate-500">
                  แสดง 50 รายการล่าสุด ({logsTarget.key_prefix}••••••••)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLogsTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 hover:bg-red-600 hover:text-white"
              >
                <IconX size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {logsLoading ? (
                <div className="py-8 text-center text-sm text-slate-400">
                  กำลังโหลดประวัติ...
                </div>
              ) : logs.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  ยังไม่มีประวัติการเรียกใช้งาน API Key นี้
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">เวลา</th>
                      <th className="py-2 pr-3">Endpoint</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">IP</th>
                      <th className="py-2 text-right">เวลาตอบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td className="whitespace-nowrap py-2 pr-3 text-slate-500">
                          {new Date(l.created_at).toLocaleString("th-TH", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-slate-800">
                          <span className="mr-1 font-bold text-[#0F2942]">
                            {l.method}
                          </span>
                          {l.path}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                              l.status_code < 300
                                ? "bg-emerald-100 text-emerald-800"
                                : l.status_code < 500
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-red-100 text-red-700"
                            }`}
                          >
                            {l.status_code}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">
                          {l.ip_address || "—"}
                        </td>
                        <td className="py-2 text-right tabular-nums text-slate-500">
                          {l.response_ms} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
