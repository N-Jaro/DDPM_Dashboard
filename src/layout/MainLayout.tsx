import { useMemo, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import riskArea from "../data/risk_area.geojson?raw";

interface RiskAreaProperties {
  pname?: string;
  AMPHOE_TH?: string;
  adm3_th?: string;
  adm3_pcode?: string;
  name_b?: string;
  moo_no?: string | number;
  suit?: string;
  lat?: number;
  long?: number;
}

interface RiskAreaFeature {
  type: "Feature";
  properties: RiskAreaProperties;
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
}

const riskFeatures = (
  JSON.parse(riskArea) as {
    type: "FeatureCollection";
    features: RiskAreaFeature[];
  }
).features;

export interface FilterContextType {
  province: string;
  district: string;
  subdistrict: string;
  village: string;
  filteredFeatures: RiskAreaFeature[];
  selectArea: (area: AreaSelection) => void;
}

export interface AreaSelection {
  province: string;
  district: string;
  subdistrict: string;
  village: string;
}

function MainLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  // Filter states
  const [province, setProvince] = useState("จังหวัดขอนแก่น");
  const [district, setDistrict] = useState("");
  const [subdistrict, setSubdistrict] = useState("");
  const [village, setVillage] = useState("");
  const selectArea = (area: AreaSelection) => {
    setProvince(area.province);
    setDistrict(area.district);
    setSubdistrict(area.subdistrict);
    setVillage(area.village);
  };

  // รายชื่ออำเภอทั้งหมด
  const districts = useMemo(() => {
    return [
      ...new Set(
        riskFeatures
          .map((item) => item.properties.AMPHOE_TH)
          .filter((value): value is string => Boolean(value)),
      ),
    ].sort((a, b) => a.localeCompare(b, "th"));
  }, []);

  // รายชื่อตำบลตามอำเภอที่เลือก
  const subdistricts = useMemo(() => {
    return [
      ...new Set(
        riskFeatures
          .filter(
            (item) =>
              (!province || item.properties.pname === province) &&
              (!district || item.properties.AMPHOE_TH === district),
          )
          .map((item) => item.properties.adm3_th)
          .filter((value): value is string => Boolean(value)),
      ),
    ].sort((a, b) => a.localeCompare(b, "th"));
  }, [province, district]);

  // รายชื่อหมู่บ้านตามตำบลที่เลือก
  const villages = useMemo(() => {
    return [
      ...new Set(
        riskFeatures
          .filter(
            (item) =>
              (!province || item.properties.pname === province) &&
              (!district || item.properties.AMPHOE_TH === district) &&
              (!subdistrict || item.properties.adm3_th === subdistrict),
          )
          .map((item) => item.properties.name_b)
          .filter((value): value is string => Boolean(value)),
      ),
    ].sort((a, b) => a.localeCompare(b, "th"));
  }, [province, district, subdistrict]);

  // กรองข้อมูลตามตัวเลือก
  const filteredFeatures = useMemo(() => {
    return riskFeatures.filter((item) => {
      const properties = item.properties;

      return (
        (!province || properties.pname === province) &&
        (!district || properties.AMPHOE_TH === district) &&
        (!subdistrict || properties.adm3_th === subdistrict) &&
        (!village || properties.name_b === village)
      );
    });
  }, [province, district, subdistrict, village]);

  return (
    <div className="min-h-screen bg-[#EAF2FB] font-kanit">
      {/* NavBar */}
      <header className="flex min-h-20 w-full flex-wrap items-center justify-between gap-4 bg-[#0F3A60] px-4 py-3 text-white shadow-lg">
        <button
          type="button"
          onClick={() => setIsSidebarOpen((open) => !open)}
          aria-label={isSidebarOpen ? "ปิดเมนูนำทาง" : "เปิดเมนูนำทาง"}
          aria-expanded={isSidebarOpen}
          className="inline-flex items-center justify-center rounded-xl border border-white/20 bg-white/10 p-2 text-white shadow-sm backdrop-blur-sm transition duration-200 hover:border-white/35 hover:bg-white/20 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F3A60] active:scale-95"
        >
          <svg
            aria-hidden="true"
            className="h-6 w-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>

        <div className="mr-auto flex flex-col">
          <span className="text-2xl font-semibold">ศูนย์จัดการภัยด้านน้ำ</span>
          <span className="text-xs text-gray-300">
            จังหวัดขอนแก่น · ข้อมูลหมู่บ้านเสี่ยงแล้ง 26 อำเภอ
          </span>
        </div>

        {/* filter */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-gray-200">จังหวัด :</div>
            {/* จังหวัด */}
            <select
              value={province}
              onChange={(e) => {
                setProvince(e.target.value);
                setDistrict("");
                setSubdistrict("");
                setVillage("");
              }}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="จังหวัดขอนแก่น">ขอนแก่น</option>
            </select>

            <div className="text-gray-200">อำเภอ :</div>
            {/* อำเภอ */}
            <select
              value={district}
              onChange={(e) => {
                setDistrict(e.target.value);
                setSubdistrict("");
                setVillage("");
              }}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">ทุกอำเภอ</option>

              {districts.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <div className="text-gray-200">ตำบล :</div>
            {/* ตำบล */}
            <select
              value={subdistrict}
              onChange={(e) => {
                setSubdistrict(e.target.value);
                setVillage("");
              }}
              disabled={!district}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:bg-gray-100 text-slate-700"
            >
              <option value="">ทุกตำบล</option>

              {subdistricts.map((item) => (
                <option key={item} value={item}>
                  {item.replace(/^ต\./, "")}
                </option>
              ))}
            </select>

            <div className="text-gray-200">หมู่บ้าน :</div>
            {/* หมู่บ้าน */}
            <select
              value={village}
              onChange={(e) => setVillage(e.target.value)}
              disabled={!subdistrict}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:bg-gray-100 text-slate-700"
            >
              <option value="">ทุกหมู่บ้าน</option>

              {villages.map((item) => (
                <option key={item} value={item}>
                  {item.replace(/^บ\./, "")}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      {/* SlideBar */}
      <div className="flex min-h-[calc(100vh-4rem)]">
        {isSidebarOpen && (
          <aside className="w-64 shrink-0 border-r border-gray-200 bg-white p-4">
            <p className="mb-3 mt-2 text-zinc-500 text-sm">
              เมนูหน้าที่รับผิดชอบ
            </p>
            <nav aria-label="เมนูหลัก" className="space-y-1">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-md px-3 py-2 transition-colors duration-200 ${
                    isActive
                      ? "bg-blue-50 font-medium text-blue-700"
                      : "text-gray-700 hover:bg-gray-100"
                  }`
                }
              >
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:scale-105"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <rect
                    x="4"
                    y="4"
                    width="16"
                    height="16"
                    rx="3"
                    strokeWidth={1.6}
                  />
                  <path
                    d="M8 15v-3m4 3V8m4 7v-5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.6}
                  />
                </svg>
                ศูนย์บัญชาการ
              </NavLink>
              <NavLink
                to="/local-data"
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-md px-3 py-2 transition-colors duration-200 ${
                    isActive
                      ? "bg-blue-50 font-medium text-blue-700"
                      : "text-gray-700 hover:bg-gray-100"
                  }`
                }
              >
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:scale-105"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.6}
                    d="M19.5 10.2c0 4.8-7.5 10-7.5 10s-7.5-5.2-7.5-10a7.5 7.5 0 1 1 15 0Z"
                  />
                  <circle cx="12" cy="10" r="2.2" strokeWidth={1.6} />
                </svg>
                ข้อมูลจากพื้นที่
              </NavLink>
              <NavLink
                to="/water-management"
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-md px-3 py-2 transition-colors duration-200 ${
                    isActive
                      ? "bg-blue-50 font-medium text-blue-700"
                      : "text-gray-700 hover:bg-gray-100"
                  }`
                }
              >
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:scale-105"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.6}
                    d="M12 4S6 10.8 6 14.8a6 6 0 0 0 12 0C18 10.8 12 4 12 4Z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.6}
                    d="M9.5 15.5a2.5 2.5 0 0 0 2.5 2.5"
                  />
                </svg>
                สถานการณ์น้ำ
              </NavLink>
              <NavLink
                to="/resources"
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-md px-3 py-2 transition-colors duration-200 ${
                    isActive
                      ? "bg-blue-50 font-medium text-blue-700"
                      : "text-gray-700 hover:bg-gray-100"
                  }`
                }
              >
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:scale-105"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.6}
                    d="m4.5 7.5 7.5-3.5 7.5 3.5v9L12 20l-7.5-3.5v-9Z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.6}
                    d="m4.5 7.5 7.5 3.5 7.5-3.5M12 11v9"
                  />
                </svg>
                สรรพกำลังและแหล่งน้ำ
              </NavLink>
            </nav>
          </aside>
        )}

        <main className="min-w-0 flex-1 p-6">
          <Outlet
            context={{
              province,
              district,
              subdistrict,
              village,
              filteredFeatures,
              selectArea,
            }}
          />
        </main>
      </div>
    </div>
  );
}

export default MainLayout;
