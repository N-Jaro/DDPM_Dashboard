import { useEffect, useState } from "react";
import { api } from "../api";
import { ROLE_LABELS, type OfficerContact } from "../types";
import { IconCheck, IconPhone, IconSearch, IconX } from "./Icons";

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
      await navigator.clipboard.writeText(
        `${c.full_name} (${c.organization}) โทร ${c.phone}`,
      );
      setCopiedId(c.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              สมุดติดต่อเจ้าหน้าที่ (จังหวัด / อำเภอ / ตำบล)
            </h2>
            <p className="text-xs text-slate-500">
              โทรประสานงานตรงกับเจ้าหน้าที่พื้นที่ได้ทันทีใน 1 คลิก
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <IconX size={18} />
          </button>
        </div>

        <div className="border-b border-slate-100 p-4">
          <div className="relative">
            <IconSearch
              size={16}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อเจ้าหน้าที่, อำเภอ, ตำบล หรือหน่วยงาน..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-sm focus:border-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-4">
          {contacts.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {ROLE_LABELS[c.role]}
                  </span>
                  <span className="text-sm font-medium text-slate-900">
                    {c.full_name}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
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
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-2 text-xs font-medium text-white hover:bg-[#173a5c]"
                    >
                      <IconPhone size={13} />
                      <span>{c.phone}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => copyPhone(c)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copiedId === c.id ? (
                        <>
                          <IconCheck size={13} className="text-emerald-600" />
                          <span>คัดลอกแล้ว</span>
                        </>
                      ) : (
                        <span>คัดลอก</span>
                      )}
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
