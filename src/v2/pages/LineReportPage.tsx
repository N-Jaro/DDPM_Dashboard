import { useEffect, useState } from "react";
import { IconCamera, IconCheck, IconMapPin, IconShield } from "../components/Icons";
import { LocationPickerMap } from "../components/LocationPickerMap";
import type { VillageItem } from "../types";
import { compressImageToDataUrl } from "../utils/geo";

interface PublicDistrict {
  code: string;
  name_th: string;
  center_lat?: number;
  center_lng?: number;
}

interface PublicSubdistrict {
  code: string;
  district_code: string;
  name_th: string;
  center_lat?: number;
  center_lng?: number;
}

const STORAGE_KEY = "ddpm_line_reporter_profile_v1";

interface SavedProfile {
  reporterName: string;
  reporterPhone: string;
  reporterLineId: string;
  districtCode: string;
  subdistrictCode: string;
}

function loadSavedProfile(): Partial<SavedProfile> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<SavedProfile>) : {};
  } catch {
    return {};
  }
}

export function LineReportPage() {
  const saved = loadSavedProfile();

  const [districts, setDistricts] = useState<PublicDistrict[]>([]);
  const [subdistricts, setSubdistricts] = useState<PublicSubdistrict[]>([]);
  const [villages, setVillages] = useState<VillageItem[]>([]);

  const [districtCode, setDistrictCode] = useState(saved.districtCode || "");
  const [subdistrictCode, setSubdistrictCode] = useState(
    saved.subdistrictCode || "",
  );
  const [selectedVillageId, setSelectedVillageId] = useState("");
  const [villageName, setVillageName] = useState("");
  const [lat, setLat] = useState<number | undefined>(undefined);
  const [lng, setLng] = useState<number | undefined>(undefined);
  const [gpsText, setGpsText] = useState("");

  const [waterDays, setWaterDays] = useState("");
  const [households, setHouseholds] = useState("");
  const [people, setPeople] = useState("");
  const [fragile, setFragile] = useState("");
  const [description, setDescription] = useState("");
  const [photoData, setPhotoData] = useState<string | null>(null);

  const [reporterName, setReporterName] = useState(saved.reporterName || "");
  const [reporterPhone, setReporterPhone] = useState(saved.reporterPhone || "");
  const [reporterLineId, setReporterLineId] = useState(
    saved.reporterLineId || "",
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [doneResult, setDoneResult] = useState<{
    issueId: number;
    districtName: string;
    subdistrictName: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/public/districts")
      .then((r) => r.json())
      .then((d: { districts: PublicDistrict[] }) => setDistricts(d.districts || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!districtCode) {
      setSubdistricts([]);
      setSubdistrictCode("");
      return;
    }
    fetch(`/api/public/subdistricts?districtCode=${encodeURIComponent(districtCode)}`)
      .then((r) => r.json())
      .then((d: { subdistricts: PublicSubdistrict[] }) => {
        const list = d.subdistricts || [];
        setSubdistricts(list);
        if (!list.some((s) => s.code === subdistrictCode)) {
          setSubdistrictCode("");
        }
      })
      .catch(() => {});
  }, [districtCode]);

  useEffect(() => {
    if (!subdistrictCode) {
      setVillages([]);
      setSelectedVillageId("");
      return;
    }
    fetch(`/api/public/villages?subdistrictCode=${encodeURIComponent(subdistrictCode)}`)
      .then((r) => r.json())
      .then((d: { villages: VillageItem[] }) => {
        setVillages(d.villages || []);
        setSelectedVillageId("");
      })
      .catch(() => setVillages([]));
  }, [subdistrictCode]);

  const handleVillageChange = (vid: string) => {
    setSelectedVillageId(vid);
    if (vid === "__whole_tambon") {
      setVillageName("ทั้งตำบล");
      setLat(undefined);
      setLng(undefined);
      setGpsText("ใช้พิกัดกลางตำบล (ครอบคลุมทั้งตำบล)");
      return;
    }
    const v = villages.find((item) => item.id === vid);
    if (v) {
      setVillageName(`${v.villageName} ${v.villageNo}`.trim());
      setLat(v.latitude);
      setLng(v.longitude);
      setGpsText(`ใช้พิกัดจริงของ ${v.villageName} ${v.villageNo} อัตโนมัติ ✓`);
    } else if (vid === "") {
      setVillageName("");
      setLat(undefined);
      setLng(undefined);
      setGpsText("");
    }
  };

  const handleGps = () => {
    if (!navigator.geolocation) {
      setGpsText("อุปกรณ์ไม่รองรับ GPS (จะใช้พิกัดหมู่บ้าน/ตำบลให้อัตโนมัติ)");
      return;
    }
    setGpsText("กำลังดึงพิกัด GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setGpsText("บันทึกพิกัด GPS ปัจจุบันแล้ว ✓");
      },
      () => setGpsText("ไม่สามารถดึง GPS ได้ (จะใช้พิกัดหมู่บ้าน/ตำบลให้อัตโนมัติ)"),
      { timeout: 8000 },
    );
  };

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressImageToDataUrl(file);
      setPhotoData(url);
    } catch {
      setError("ไม่สามารถอ่านไฟล์รูปภาพได้");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!districtCode || !subdistrictCode || !villageName.trim()) {
      setError("กรุณาเลือกอำเภอ ตำบล และหมู่บ้าน");
      return;
    }
    if (waterDays === "") {
      setError("กรุณาระบุจำนวนวันน้ำคงเหลือ");
      return;
    }
    if (!reporterName.trim()) {
      setError("กรุณาระบุชื่อผู้แจ้งเหตุ");
      return;
    }
    const phoneDigits = reporterPhone.replace(/\D/g, "");
    if (phoneDigits.length < 9) {
      setError("กรุณาระบุเบอร์โทรศัพท์ติดต่อกลับให้ครบถ้วน (อย่างน้อย 9 หลัก)");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/public/line-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          district_code: districtCode,
          subdistrict_code: subdistrictCode,
          village_name: villageName.trim(),
          water_days_remaining: Math.max(0, Number(waterDays) || 0),
          affected_households: Math.max(0, Number(households) || 0),
          affected_people: Math.max(0, Number(people) || 0),
          fragile_population: Math.max(0, Number(fragile) || 0),
          description: description.trim(),
          reporter_name: reporterName.trim(),
          reporter_phone: reporterPhone.trim(),
          reporter_line_id: reporterLineId.trim().replace(/^@/, ""),
          latitude: lat,
          longitude: lng,
          photo_data: photoData,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "ส่งข้อมูลไม่สำเร็จ");
      }

      // Save reporter profile locally for 15-second repeat reports
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            reporterName: reporterName.trim(),
            reporterPhone: reporterPhone.trim(),
            reporterLineId: reporterLineId.trim().replace(/^@/, ""),
            districtCode,
            subdistrictCode,
          }),
        );
      } catch {
        // ignore storage errors
      }

      setDoneResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งแจ้งเหตุไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  };

  if (doneResult) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-4">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <IconCheck size={28} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              ส่งแจ้งปัญหาภัยแล้งเรียบร้อยแล้ว
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              หมายเลขเรื่อง{" "}
              <strong className="text-[#0F2942]">#{doneResult.issueId}</strong> ·{" "}
              {villageName} {doneResult.subdistrictName} อ.
              {doneResult.districtName}
            </p>
            <p className="mt-1.5 text-xs text-amber-800">
              สถานะ: รอเจ้าหน้าที่ ปภ. โทรตรวจสอบและประสานจัดส่งทรัพยากร
            </p>
          </div>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setDoneResult(null);
                setSelectedVillageId("");
                setVillageName("");
                setWaterDays("");
                setHouseholds("");
                setPeople("");
                setFragile("");
                setDescription("");
                setPhotoData(null);
              }}
              className="w-full rounded-xl bg-[#0F2942] py-3 text-sm font-semibold text-white"
            >
              แจ้งเหตุหมู่บ้านอื่นต่อ
            </button>
            <button
              type="button"
              onClick={() => window.close()}
              className="w-full rounded-xl border border-slate-200 py-2.5 text-xs font-medium text-slate-600"
            >
              ปิดหน้านี้กลับสู่แชท LINE
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] pb-10">
      {/* Navy Header */}
      <header className="sticky top-0 z-20 bg-[#0F2942] px-4 py-3.5 text-white shadow-md">
        <div className="mx-auto flex max-w-md items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950">
            <IconShield size={18} />
          </div>
          <div>
            <div className="text-sm font-bold leading-tight">
              แจ้งปัญหาภัยแล้ง · ปภ. ขอนแก่น
            </div>
            <div className="text-[11px] text-amber-300">
              ไม่ต้องเข้าสู่ระบบ · ข้อมูลส่งตรงศูนย์สั่งการทันที
            </div>
          </div>
        </div>
      </header>

      <form
        onSubmit={handleSubmit}
        className="mx-auto max-w-md space-y-4 p-4"
      >
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {/* Section 1: Location */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-sm font-bold text-slate-900">
            1. พื้นที่ประสบภัยแล้ง
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              อำเภอ *
            </label>
            <select
              required
              value={districtCode}
              onChange={(e) => setDistrictCode(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
            >
              <option value="">— เลือกอำเภอ —</option>
              {districts.map((d) => (
                <option key={d.code} value={d.code}>
                  อ.{d.name_th}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              ตำบล *
            </label>
            <select
              required
              disabled={!districtCode}
              value={subdistrictCode}
              onChange={(e) => setSubdistrictCode(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100"
            >
              <option value="">— เลือกตำบล —</option>
              {subdistricts.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name_th}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              หมู่บ้าน *
            </label>
            {villages.length > 0 && (
              <select
                value={selectedVillageId}
                onChange={(e) => handleVillageChange(e.target.value)}
                className="mb-2 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
              >
                <option value="">
                  — เลือกหมู่บ้าน ({villages.length} หมู่บ้าน) —
                </option>
                <option value="__whole_tambon">
                  ทั้งตำบล (กระทบหลายหมู่บ้าน)
                </option>
                {villages.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.villageNo} {v.villageName}
                  </option>
                ))}
                <option value="__custom">อื่นๆ (พิมพ์ชื่อเอง)</option>
              </select>
            )}
            {(villages.length === 0 || selectedVillageId === "__custom") && (
              <input
                type="text"
                required
                value={villageName}
                onChange={(e) => setVillageName(e.target.value)}
                placeholder="เช่น บ้านโนนชาด หมู่ 5"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            )}
          </div>

          <div className="space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 truncate">
                {gpsText || "แตะบนแผนที่หรือกด GPS เพื่อปรับตำแหน่ง"}
              </span>
              <button
                type="button"
                onClick={handleGps}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
              >
                <IconMapPin size={12} />
                <span>ใช้ GPS</span>
              </button>
            </div>
            <LocationPickerMap
              latitude={lat}
              longitude={lng}
              fallbackLat={
                subdistricts.find((s) => s.code === subdistrictCode)?.center_lat ??
                districts.find((d) => d.code === districtCode)?.center_lat
              }
              fallbackLng={
                subdistricts.find((s) => s.code === subdistrictCode)?.center_lng ??
                districts.find((d) => d.code === districtCode)?.center_lng
              }
              onChange={(nextLat, nextLng) => {
                setLat(nextLat);
                setLng(nextLng);
                setGpsText("ปรับพิกัดบนแผนที่เรียบร้อย ✓");
              }}
              heightClass="h-44"
            />
          </div>
        </div>

        {/* Section 2: Water & Impact */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-sm font-bold text-slate-900">
            2. น้ำคงเหลือและผลกระทบ
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              น้ำคงเหลือใช้ได้อีกกี่วัน? *
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {[2, 5, 7, 14, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setWaterDays(String(d))}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    waterDays === String(d)
                      ? "border-[#0F2942] bg-[#0F2942] text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  {d} วัน
                </button>
              ))}
            </div>
            <input
              type="number"
              min={0}
              max={365}
              required
              placeholder="หรือกรอกจำนวนวัน..."
              value={waterDays}
              onChange={(e) => setWaterDays(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-bold"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                ครัวเรือน
              </label>
              <input
                type="number"
                min={0}
                placeholder="ไม่ทราบเว้นว่าง"
                value={households}
                onChange={(e) => setHouseholds(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                ประชากร (คน)
              </label>
              <input
                type="number"
                min={0}
                placeholder="ไม่ทราบเว้นว่าง"
                value={people}
                onChange={(e) => setPeople(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-red-700">
                เปราะบาง (คน)
              </label>
              <input
                type="number"
                min={0}
                placeholder="0"
                value={fragile}
                onChange={(e) => setFragile(e.target.value)}
                className="w-full rounded-xl border border-red-200 bg-red-50/40 px-2.5 py-2 text-sm font-semibold text-red-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              รายละเอียดเพิ่มเติม (ไม่บังคับ)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="เช่น ต้องการรถบรรทุกน้ำด่วน / บ่อบาดาลสูบไม่ขึ้น"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <IconCamera size={15} className="text-slate-500" />
              <span>แนบภาพถ่ายหน้างาน (ไม่บังคับ)</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-2 text-xs font-semibold text-white">
                <IconCamera size={14} />
                <span>ถ่ายรูป</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhoto}
                  className="hidden"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
                <span>อัปโหลดรูป</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhoto}
                  className="hidden"
                />
              </label>
            </div>
            {photoData && (
              <div className="relative">
                <img
                  src={photoData}
                  alt="ภาพถ่ายหน้างาน"
                  className="h-36 w-full rounded-xl border border-slate-200 object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPhotoData(null)}
                  className="absolute top-2 right-2 rounded-lg bg-slate-900/75 px-2.5 py-1 text-xs font-bold text-white"
                >
                  ลบรูป
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Section 3: Reporter Contact (auto-remembered!) */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-slate-900">
              3. ข้อมูลติดต่อกลับผู้แจ้ง
            </div>
            {saved.reporterPhone && (
              <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                เติมอัตโนมัติจากครั้งก่อน ✓
              </span>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              ชื่อผู้แจ้ง / ตำแหน่ง *
            </label>
            <input
              type="text"
              required
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              placeholder="เช่น นายสมชาย (ผญบ. หมู่ 5)"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                เบอร์โทรศัพท์ *
              </label>
              <input
                type="tel"
                required
                value={reporterPhone}
                onChange={(e) => setReporterPhone(e.target.value)}
                placeholder="089-xxx-xxxx"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                LINE ID ติดต่อกลับ
              </label>
              <input
                type="text"
                value={reporterLineId}
                onChange={(e) => setReporterLineId(e.target.value)}
                placeholder="เช่น somchai_kk"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-red-600 py-4 text-base font-bold text-white shadow-md hover:bg-red-700 disabled:opacity-50"
        >
          <IconCheck size={18} />
          <span>{submitting ? "กำลังส่งข้อมูล..." : "ส่งแจ้งปัญหาภัยแล้ง"}</span>
        </button>
      </form>
    </div>
  );
}
