import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import type { DistrictItem, SubdistrictItem, VillageItem } from "../types";
import { compressImageToDataUrl } from "../utils/geo";
import { IconCamera, IconCheck, IconMapPin, IconX } from "./Icons";
import { LocationPickerMap } from "./LocationPickerMap";

interface CreateIssueWizardProps {
  onClose: () => void;
  onCreated: () => void;
  compact?: boolean;
}

export function CreateIssueWizard({
  onClose,
  onCreated,
  compact = false,
}: CreateIssueWizardProps) {
  const { user } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [subdistricts, setSubdistricts] = useState<SubdistrictItem[]>([]);
  const [villages, setVillages] = useState<VillageItem[]>([]);
  const [selectedVillageId, setSelectedVillageId] = useState<string>("");

  const [districtCode, setDistrictCode] = useState(user?.districtCode || "");
  const [subdistrictCode, setSubdistrictCode] = useState(
    user?.subdistrictCode || "",
  );
  const [villageName, setVillageName] = useState("");
  const [waterDays, setWaterDays] = useState<string>("");
  const [households, setHouseholds] = useState<string>("");
  const [people, setPeople] = useState<string>("");
  const [fragile, setFragile] = useState<string>("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reporterLineId, setReporterLineId] = useState("");
  const [photoData, setPhotoData] = useState<string | null>(null);
  const [lat, setLat] = useState<number | undefined>(undefined);
  const [lng, setLng] = useState<number | undefined>(undefined);
  const [gpsStatus, setGpsStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getDistricts().then((r) => {
      setDistricts(r.districts);
    });
  }, []);

  useEffect(() => {
    if (!districtCode) {
      setSubdistricts([]);
      setSubdistrictCode("");
      return;
    }
    api.getSubdistricts(districtCode).then((r) => {
      setSubdistricts(r.subdistricts);
      if (user?.role === "tambon_officer" && user.subdistrictCode) {
        setSubdistrictCode(user.subdistrictCode);
      } else if (!r.subdistricts.some((s) => s.code === subdistrictCode)) {
        setSubdistrictCode("");
      }
    });
  }, [districtCode]);

  useEffect(() => {
    if (!subdistrictCode) {
      setVillages([]);
      setSelectedVillageId("");
      return;
    }
    api
      .getVillages(subdistrictCode)
      .then((r) => {
        setVillages(r.villages);
        setSelectedVillageId("");
      })
      .catch(() => setVillages([]));
  }, [subdistrictCode]);

  const handleSelectVillage = (vid: string) => {
    setSelectedVillageId(vid);
    if (vid === "__whole_tambon") {
      setVillageName("ทั้งตำบล");
      setLat(undefined);
      setLng(undefined);
      setGpsStatus("ใช้พิกัดกลางตำบล (ครอบคลุมทั้งตำบล)");
      return;
    }
    const v = villages.find((item) => item.id === vid);
    if (v) {
      setVillageName(`${v.villageName} ${v.villageNo}`.trim());
      setLat(v.latitude);
      setLng(v.longitude);
      setGpsStatus(`ใช้พิกัดจริงของ ${v.villageName} ${v.villageNo} อัตโนมัติ ✓`);
    } else if (vid === "") {
      setVillageName("");
      setLat(undefined);
      setLng(undefined);
      setGpsStatus("");
    }
  };

  const selectedDistrict = districts.find((d) => d.code === districtCode);
  const selectedSub = subdistricts.find((s) => s.code === subdistrictCode);

  const autoTitle =
    title.trim() ||
    `ขาดแคลนน้ำ ${selectedSub?.name_th || ""} ${villageName ? `(${villageName})` : ""}`.trim();

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("อุปกรณ์นี้ไม่รองรับ GPS (ระบบจะใช้พิกัดกลางตำบลให้อัตโนมัติ)");
      return;
    }
    setGpsStatus("กำลังดึงพิกัดปัจจุบัน...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setGpsStatus("บันทึกพิกัด GPS ปัจจุบันแล้ว ✓");
      },
      () => {
        setGpsStatus("ไม่สามารถดึง GPS ได้ (ระบบจะใช้พิกัดกลางตำบลให้อัตโนมัติ)");
      },
      { timeout: 8000 },
    );
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPhotoData(dataUrl);
    } catch {
      setError("ไม่สามารถอ่านไฟล์รูปภาพได้ กรุณาลองใหม่");
    }
  };

  const handleSubmit = async () => {
    setError("");
    setSubmitting(true);
    try {
      await api.createIssue({
        title: autoTitle,
        description: description.trim(),
        district_code: districtCode,
        subdistrict_code: subdistrictCode,
        village_name: villageName.trim(),
        water_days_remaining: Math.max(0, Number(waterDays) || 0),
        affected_households: Math.max(0, Number(households) || 0),
        affected_people: Math.max(0, Number(people) || 0),
        fragile_population: Math.max(0, Number(fragile) || 0),
        latitude: lat,
        longitude: lng,
        reporter_line_id: reporterLineId.trim().replace(/^@/, ""),
        photo_data: photoData,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งแจ้งเหตุไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  };

  const lockDistrict =
    user?.role === "amphoe_officer" || user?.role === "tambon_officer";
  const lockSubdistrict = user?.role === "tambon_officer";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-sm">
      <div
        className={`w-full ${compact ? "max-w-md" : "max-w-xl"} max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              แจ้งปัญหาภัยแล้งในพื้นที่
            </h2>
            <p className="text-sm text-slate-500">
              ทำตาม 3 ขั้นตอนง่ายๆ ข้อมูลจะแสดงบนแผนที่ทันที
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

        {/* Step Indicator */}
        <div className="grid grid-cols-3 gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3 text-center text-xs font-semibold">
          {[
            { n: 1, label: "1. เลือกพื้นที่" },
            { n: 2, label: "2. ผลกระทบและน้ำ" },
            { n: 3, label: "3. ยืนยันส่งแจ้ง" },
          ].map((s) => (
            <div
              key={s.n}
              className={`rounded-lg py-2 ${
                step === s.n
                  ? "bg-[#0F2942] text-white shadow-xs"
                  : step > s.n
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-white text-slate-400"
              }`}
            >
              {s.label}
            </div>
          ))}
        </div>

        <div className="space-y-4 p-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  อำเภอ
                </label>
                <select
                  value={districtCode}
                  disabled={lockDistrict}
                  onChange={(e) => setDistrictCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 disabled:bg-slate-100"
                >
                  <option value="">— เลือกอำเภอ —</option>
                  {districts.map((d) => (
                    <option key={d.code} value={d.code}>
                      อ.{d.name_th}
                    </option>
                  ))}
                </select>
                {lockDistrict && (
                  <p className="mt-1 text-xs text-slate-500">
                    ระบบเลือกอำเภอตามเขตพื้นที่รับผิดชอบของคุณให้อัตโนมัติ
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  ตำบล
                </label>
                <select
                  value={subdistrictCode}
                  disabled={lockSubdistrict || !districtCode}
                  onChange={(e) => setSubdistrictCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 disabled:bg-slate-100"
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
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  หมู่บ้าน (เลือกจากรายชื่อในตำบล — ปักหมุดพิกัดจริงให้อัตโนมัติ)
                </label>
                {villages.length > 0 && (
                  <select
                    value={selectedVillageId}
                    onChange={(e) => handleSelectVillage(e.target.value)}
                    className="mb-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900"
                  >
                    <option value="">— เลือกหมู่บ้าน (มี {villages.length} หมู่บ้านในตำบลนี้) —</option>
                    <option value="__whole_tambon">ทั้งตำบล (กระทบหลายหมู่บ้าน)</option>
                    {villages.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.villageNo} {v.villageName}
                      </option>
                    ))}
                    <option value="__custom">อื่นๆ (พิมพ์ชื่อหมู่บ้านเอง)</option>
                  </select>
                )}
                {(villages.length === 0 || selectedVillageId === "__custom") && (
                  <input
                    type="text"
                    value={villageName}
                    onChange={(e) => setVillageName(e.target.value)}
                    placeholder="เช่น บ้านโนนชาด หมู่ 5"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-900"
                  />
                )}
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-800">
                      ตรวจสอบและปรับพิกัดบนแผนที่
                    </div>
                    <div className="text-xs text-slate-500">
                      {gpsStatus ||
                        "เลือกหมู่บ้าน กด GPS หรือแตะ/ลากหมุดบนแผนที่เพื่อปรับให้ตรงจุดจริง"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleUseGps}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <IconMapPin size={14} />
                    <span>ใช้ GPS ปัจจุบัน</span>
                  </button>
                </div>

                <LocationPickerMap
                  latitude={lat}
                  longitude={lng}
                  fallbackLat={
                    selectedSub?.center_lat ?? selectedDistrict?.center_lat
                  }
                  fallbackLng={
                    selectedSub?.center_lng ?? selectedDistrict?.center_lng
                  }
                  onChange={(nextLat, nextLng) => {
                    setLat(nextLat);
                    setLng(nextLng);
                    setGpsStatus("ปรับพิกัดบนแผนที่เรียบร้อย ✓");
                  }}
                  heightClass="h-44"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  น้ำคงเหลือใช้ได้อีกกี่วัน?
                </label>
                <div className="mb-2 flex flex-wrap gap-2">
                  {[3, 5, 7, 10, 15, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setWaterDays(String(d))}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-medium ${
                        waterDays === String(d)
                          ? "border-[#0F2942] bg-[#0F2942] text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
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
                  placeholder="ระบุจำนวนวัน (เช่น 5)"
                  value={waterDays}
                  onChange={(e) => setWaterDays(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-lg font-bold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    ครัวเรือนที่เดือดร้อน *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    placeholder="กรอกจำนวน"
                    value={households}
                    onChange={(e) => setHouseholds(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    ประชากร (คน) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    placeholder="กรอกจำนวน"
                    value={people}
                    onChange={(e) => setPeople(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-red-700">
                    กลุ่มเปราะบาง (คน) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    placeholder="0 ถ้าไม่มี"
                    value={fragile}
                    onChange={(e) => setFragile(e.target.value)}
                    className="w-full rounded-xl border border-red-200 bg-red-50/40 px-3 py-2.5 text-base font-bold text-red-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  หัวข้อปัญหา (เว้นว่างให้ระบบตั้งชื่อให้อัตโนมัติได้)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={autoTitle}
                  className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  LINE ID สำหรับติดต่อกลับ (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={reporterLineId}
                  onChange={(e) => setReporterLineId(e.target.value)}
                  placeholder="เช่น somchai_kk (เพื่อให้ ปภ. ทัก LINE สอบถามได้ทันที)"
                  className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  รายละเอียดเพิ่มเติม / ความต้องการเร่งด่วน
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="เช่น ต้องการรถบรรทุกน้ำวันละ 2 เที่ยว หรือเครื่องสูบน้ำขนาด 8 นิ้ว"
                  className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base text-slate-900"
                />
              </div>

              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3.5 space-y-2.5">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                    <IconCamera size={15} className="text-slate-500" />
                    <span>แนบภาพถ่ายหน้างาน (ไม่บังคับ)</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    เลือกถ่ายรูปจากกล้อง หรืออัปโหลดรูปที่มีอยู่ในเครื่อง
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-2 text-xs font-semibold text-white hover:bg-[#173a5c]">
                    <IconCamera size={14} />
                    <span>ถ่ายรูป</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                    <span>อัปโหลดรูป</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                  </label>
                </div>
                {photoData && (
                  <div className="relative">
                    <img
                      src={photoData}
                      alt="ตัวอย่างภาพถ่าย"
                      className="h-32 w-full rounded-xl object-cover border border-slate-200"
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
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-base font-bold text-slate-900">
                      {autoTitle}
                    </div>
                    <div className="text-sm text-slate-600">
                      {selectedSub?.name_th} อ.{selectedDistrict?.name_th}
                      {villageName ? ` · ${villageName}` : ""}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold text-white ${
                      Number(waterDays) < 7
                        ? "bg-red-600"
                        : Number(waterDays) <= 15
                          ? "bg-orange-600"
                          : "bg-yellow-600"
                    }`}
                  >
                    น้ำเหลือ {waterDays || 0} วัน
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-white p-2.5 border border-slate-200">
                    <div className="text-lg font-bold text-slate-900">
                      {(Number(households) || 0).toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-500">ครัวเรือน</div>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-slate-200">
                    <div className="text-lg font-bold text-slate-900">
                      {(Number(people) || 0).toLocaleString()}
                    </div>
                    <div className="text-xs text-slate-500">ประชากร (คน)</div>
                  </div>
                  <div className="rounded-xl bg-red-50 p-2.5 border border-red-200">
                    <div className="text-lg font-bold text-red-700">
                      {(Number(fragile) || 0).toLocaleString()}
                    </div>
                    <div className="text-xs text-red-700">กลุ่มเปราะบาง</div>
                  </div>
                </div>

                {description && (
                  <p className="text-sm text-slate-700 bg-white rounded-xl p-3 border border-slate-200">
                    {description}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between gap-3 pt-2">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
                className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                ← ย้อนกลับ
              </button>
            ) : (
              <div />
            )}

            {step < 3 ? (
              <button
                type="button"
                disabled={
                  step === 1
                    ? !districtCode || !subdistrictCode || !villageName.trim()
                    : waterDays === "" || households === "" || people === "" || fragile === ""
                }
                onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3)}
                className="rounded-xl bg-[#0F2942] px-6 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-[#173a5c] disabled:opacity-50"
              >
                ถัดไป
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                <IconCheck size={16} />
                <span>{submitting ? "กำลังบันทึก..." : "ยืนยันแจ้งปัญหาภัยแล้ง"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
