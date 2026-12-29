import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import {
  ROLE_LABELS,
  type DistrictItem,
  type OfficerContact,
  type UserRole,
} from "../types";
import {
  IconCheck,
  IconClipboard,
  IconMapPin,
  IconPhone,
  IconSearch,
  IconX,
} from "./Icons";

interface ContactDirectoryModalProps {
  onClose: () => void;
}

type LevelTab = "all" | "province" | "amphoe" | "tambon";

function cleanDisplayName(fullName: string): string {
  // Remove redundant parenthetical role suffix like "(เจ้าหน้าที่อำเภอบ้านไผ่)"
  return fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

function getLevel(role: UserRole): "province" | "amphoe" | "tambon" {
  if (role === "tambon_officer") return "tambon";
  if (role === "amphoe_officer") return "amphoe";
  return "province";
}

function getInitials(name: string): string {
  const cleaned = cleanDisplayName(name)
    .replace(/^(นาย|นางสาว|นาง|ว่าที่ ร\.ต\.|ดร\.)\s*/, "")
    .trim();
  return cleaned.slice(0, 2) || "ปภ";
}

const LEVEL_META: Record<
  "province" | "amphoe" | "tambon",
  { title: string; badge: string; avatarBg: string }
> = {
  province: {
    title: "ระดับจังหวัด (ศูนย์บัญชาการ / ผู้บริหาร)",
    badge: "bg-[#0F2942]/10 text-[#0F2942]",
    avatarBg: "bg-[#0F2942] text-white",
  },
  amphoe: {
    title: "ระดับอำเภอ (ที่ทำการปกครองอำเภอ)",
    badge: "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
    avatarBg: "bg-sky-700 text-white",
  },
  tambon: {
    title: "ระดับตำบล (อปท. / เทศบาล / อบต.)",
    badge: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
    avatarBg: "bg-emerald-700 text-white",
  },
};

export function ContactDirectoryModal({ onClose }: ContactDirectoryModalProps) {
  const [contacts, setContacts] = useState<OfficerContact[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [levelTab, setLevelTab] = useState<LevelTab>("all");
  const [districtCode, setDistrictCode] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    api
      .getDistricts()
      .then((r) => setDistricts(r.districts))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api
      .getContacts({
        districtCode: districtCode === "all" ? undefined : districtCode,
        search: search.trim() || undefined,
      })
      .then((r) => setContacts(r.contacts))
      .catch(() => {});
  }, [districtCode, search]);

  const filtered = useMemo(() => {
    if (levelTab === "all") return contacts;
    return contacts.filter((c) => getLevel(c.role) === levelTab);
  }, [contacts, levelTab]);

  const grouped = useMemo(() => {
    const groups: Record<"province" | "amphoe" | "tambon", OfficerContact[]> = {
      province: [],
      amphoe: [],
      tambon: [],
    };
    for (const c of filtered) {
      groups[getLevel(c.role)].push(c);
    }
    return groups;
  }, [filtered]);

  const counts = useMemo(
    () => ({
      all: contacts.length,
      province: contacts.filter((c) => getLevel(c.role) === "province").length,
      amphoe: contacts.filter((c) => getLevel(c.role) === "amphoe").length,
      tambon: contacts.filter((c) => getLevel(c.role) === "tambon").length,
    }),
    [contacts],
  );

  const copyPhone = async (c: OfficerContact) => {
    try {
      const parts = [
        `${cleanDisplayName(c.full_name)} (${c.organization})`,
        c.phone ? `โทร ${c.phone}` : "",
        c.line_id ? `LINE: ${c.line_id}` : "",
      ].filter(Boolean);
      await navigator.clipboard.writeText(parts.join(" "));
      setCopiedId(c.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const renderGroup = (level: "province" | "amphoe" | "tambon") => {
    const items = grouped[level];
    if (items.length === 0) return null;
    const meta = LEVEL_META[level];

    return (
      <section key={level} className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {meta.title}
          </h3>
          <span className="text-[11px] font-medium text-slate-400">
            {items.length} คน
          </span>
        </div>

        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
          {items.map((c) => {
            const name = cleanDisplayName(c.full_name);
            const areaText = c.subdistrict_name
              ? `${c.subdistrict_name} อ.${c.district_name}`
              : c.district_name
                ? `อ.${c.district_name}`
                : "จังหวัดขอนแก่น (26 อำเภอ)";
            // Avoid repeating district/subdistrict if already inside organization string
            const showAreaSeparate = !c.organization.includes(
              c.subdistrict_name?.replace(/^ต\./, "") ||
                c.district_name ||
                "ขอนแก่น",
            );

            return (
              <div
                key={c.id}
                className="flex flex-col gap-3 p-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-semibold ${meta.avatarBg}`}
                  >
                    {getInitials(c.full_name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {name}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${meta.badge}`}
                      >
                        {ROLE_LABELS[c.role]}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600 truncate">
                      {c.organization}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                      <IconMapPin size={12} />
                      <span>
                        {showAreaSeparate ? areaText : `เขตความรับผิดชอบ: ${areaText}`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Consistently aligned action column */}
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pl-3">
                  {c.phone && (
                    <a
                      href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-medium tabular-nums text-white shadow-xs transition hover:bg-[#173a5c]"
                    >
                      <IconPhone size={13} />
                      <span>{c.phone}</span>
                    </a>
                  )}
                  {c.line_id && (
                    <a
                      href={`https://line.me/ti/p/~${encodeURIComponent(c.line_id.replace(/^@/, ""))}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#06C755]/12 px-3 py-2 text-xs font-semibold text-[#048C3C] ring-1 ring-[#06C755]/30 transition hover:bg-[#06C755] hover:text-white"
                    >
                      <span>LINE: {c.line_id}</span>
                    </a>
                  )}
                  {c.phone || c.line_id ? (
                    <button
                      type="button"
                      onClick={() => copyPhone(c)}
                      title="คัดลอกชื่อ เบอร์โทร และ LINE"
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                    >
                      {copiedId === c.id ? (
                        <IconCheck size={14} className="text-emerald-600" />
                      ) : (
                        <IconClipboard size={14} />
                      )}
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">ยังไม่มีข้อมูลติดต่อ</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#F4F6F9] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              สมุดติดต่อเจ้าหน้าที่
            </h2>
            <p className="text-xs text-slate-500">
              แยกตามระดับจังหวัด อำเภอ และตำบล — กดเบอร์เพื่อโทรประสานได้ทันที
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 transition hover:bg-red-600 hover:text-white"
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Search + District + Level Tabs */}
        <div className="border-b border-slate-200/80 bg-white px-6 py-3.5 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="relative sm:col-span-8">
              <IconSearch
                size={16}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อ, ตำบล, อำเภอ หรือหน่วยงาน..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-4 pl-10 text-sm focus:border-[#0F2942] focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={districtCode}
              onChange={(e) => setDistrictCode(e.target.value)}
              className="sm:col-span-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#0F2942] focus:bg-white focus:outline-none"
            >
              <option value="all">ทุกอำเภอ (26 อำเภอ)</option>
              {districts.map((d) => (
                <option key={d.code} value={d.code}>
                  อ.{d.name_th}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: `ทั้งหมด (${counts.all})` },
                { id: "province", label: `ระดับจังหวัด (${counts.province})` },
                { id: "amphoe", label: `ระดับอำเภอ (${counts.amphoe})` },
                { id: "tambon", label: `ระดับตำบล (${counts.tambon})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLevelTab(t.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  levelTab === t.id
                    ? "bg-[#0F2942] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Grouped Contact List */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              ไม่พบรายชื่อเจ้าหน้าที่ตามเงื่อนไขที่ค้นหา
            </div>
          ) : (
            <>
              {renderGroup("province")}
              {renderGroup("amphoe")}
              {renderGroup("tambon")}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
