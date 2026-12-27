import { useEffect, useState } from "react";
import { api } from "../api";
import { ROLE_LABELS, type OfficerContact } from "../types";

interface ContactDirectoryModalProps {
  onClose: () => void;
}

export function ContactDirectoryModal({ onClose }: ContactDirectoryModalProps) {
  const [contacts, setContacts] = useState<OfficerContact[]>([]);
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    api
      .getContacts({ search: search.trim() || undefined })
      .then((r) => setContacts(r.contacts))
      .catch(() => {});
  }, [search]);

  const copyPhone = async (c: OfficerContact) => {
    try {
      await navigator.clipboard.writeText(`${c.full_name} (${c.organization}) โทร ${c.phone}`);
      setCopiedId(c.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors on insecure contexts
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-sm">
      <div className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              📞 สมุดติดต่อเจ้าหน้าที่ (จังหวัด / อำเภอ / ตำบล)
            </h2>
            <p className="text-xs text-slate-500">
              โทรประสานงานตรงกับเจ้าหน้าที่พื้นที่ได้ทันทีใน 1 คลิก
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-500 hover:bg-slate-100"
          >
            ปิด
          </button>
        </div>

        <div className="border-b border-slate-100 p-4">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อเจ้าหน้าที่, อำเภอ, ตำบล หรือหน่วยงาน..."
            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {contacts.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-900">
                    {ROLE_LABELS[c.role]}
                  </span>
                  <span className="text-sm font-bold text-slate-900">
                    {c.full_name}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-slate-600">
                  {c.organization}
                  {c.subdistrict_name
                    ? ` · ${c.subdistrict_name} อ.${c.district_name}`
                    : c.district_name
                      ? ` · อ.${c.district_name}`
                      : ""}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {c.phone ? (
                  <>
                    <a
                      href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`}
                      className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      📞 {c.phone}
                    </a>
                    <button
                      type="button"
                      onClick={() => copyPhone(c)}
                      className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {copiedId === c.id ? "✓ คัดลอกแล้ว" : "คัดลอก"}
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-slate-400">ยังไม่มีเบอร์โทร</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
