import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { pool } from "./pool.js";

interface RawVillageRecord {
  subdistrictName: string;
  subdistrictCode: string;
  districtName: string;
  risk: string;
  latitude: number;
  longitude: number;
}

interface RawEquipmentRecord {
  id: string;
  name: string;
  kind: string;
  areaName: string;
  owner: string;
  status: string;
  spec?: string;
  latitude: number;
  longitude: number;
}

function resolveDataDir(): string {
  const candidates = [
    process.env.DATA_DIR,
    path.resolve(process.cwd(), "data"),
    path.resolve(process.cwd(), "../public/data"),
    path.resolve(process.cwd(), "public/data"),
  ].filter(Boolean) as string[];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "village-risk-points.json"))) {
      return dir;
    }
  }
  throw new Error(
    `Cannot find village-risk-points.json in: ${candidates.join(", ")}`,
  );
}

function mapCategory(
  kind: string,
): "water_source" | "pump" | "vehicle" | "machine" | "other" {
  const k = kind.toLowerCase();
  if (k.includes("แหล่งน้ำ") || k.includes("ประปา") || k.includes("บ่อบาดาล"))
    return "water_source";
  if (k.includes("สูบ")) return "pump";
  if (k.includes("รถขุด") || k.includes("แทรคเตอร์") || k.includes("เกรด") || k.includes("เกลี่ย") || k.includes("ตัก"))
    return "machine";
  if (k.includes("รถ") || k.includes("เรือ")) return "vehicle";
  return "other";
}

function mapStatus(
  status: string,
): "available" | "in_use" | "borrowed" | "in_transit" | "maintenance" {
  if (status === "พร้อมใช้") return "available";
  if (status === "กำลังปฏิบัติงาน") return "in_use";
  if (status === "กำลังขนย้าย") return "in_transit";
  if (status === "ซ่อมบำรุง") return "maintenance";
  return "available";
}

export async function runMigrationsAndSeed(): Promise<void> {
  const schemaPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")),
    "schema.sql",
  );
  // Fallback if running from dist/
  const finalSchemaPath = fs.existsSync(schemaPath)
    ? schemaPath
    : path.resolve(process.cwd(), "src/db/schema.sql");
  const sql = fs.readFileSync(finalSchemaPath, "utf8");
  await pool.query(sql);

  const { rows: distCheck } = await pool.query(
    "SELECT COUNT(*)::int AS cnt FROM districts",
  );
  if (distCheck[0].cnt > 0) {
    // Idempotent backfill for water source volumes on existing DB
    await pool.query(`
      UPDATE resources
      SET water_capacity_m3 = 45000, water_current_m3 = 8100, water_percent = 18
      WHERE id = 'WS-KK-401508-01' AND water_percent IS NULL
    `);
    await pool.query(`
      UPDATE resources
      SET water_capacity_m3 = 12000, water_current_m3 = 9600, water_percent = 80
      WHERE id = 'WS-KK-BANPHAI-01' AND water_percent IS NULL
    `);
    console.log("[seed] Database already seeded — skipping.");
    return;
  }

  console.log("[seed] Seeding Khon Kaen districts, subdistricts, users, resources, and sample issues...");
  const dataDir = resolveDataDir();
  const villagePayload = JSON.parse(
    fs.readFileSync(path.join(dataDir, "village-risk-points.json"), "utf8"),
  ) as { records: RawVillageRecord[] };
  const equipmentPayload = JSON.parse(
    fs.readFileSync(path.join(dataDir, "equipment-register-demo.json"), "utf8"),
  ) as RawEquipmentRecord[];

  // 1. Aggregate districts & subdistricts from real Khon Kaen 2,469 villages
  const districtMap = new Map<
    string,
    { code: string; name: string; latSum: number; lngSum: number; count: number }
  >();
  const subdistrictMap = new Map<
    string,
    {
      code: string;
      districtCode: string;
      name: string;
      latSum: number;
      lngSum: number;
      count: number;
      highRisk: number;
    }
  >();

  for (const v of villagePayload.records) {
    const subCode = String(v.subdistrictCode).trim();
    const distCode = subCode.slice(0, 4);
    if (!distCode || !subCode) continue;

    const d = districtMap.get(distCode) || {
      code: distCode,
      name: v.districtName.replace(/^อ\./, "").trim(),
      latSum: 0,
      lngSum: 0,
      count: 0,
    };
    d.latSum += v.latitude;
    d.lngSum += v.longitude;
    d.count += 1;
    districtMap.set(distCode, d);

    const s = subdistrictMap.get(subCode) || {
      code: subCode,
      districtCode: distCode,
      name: v.subdistrictName.trim(),
      latSum: 0,
      lngSum: 0,
      count: 0,
      highRisk: 0,
    };
    s.latSum += v.latitude;
    s.lngSum += v.longitude;
    s.count += 1;
    if (v.risk === "พื้นที่เสี่ยงมาก") s.highRisk += 1;
    subdistrictMap.set(subCode, s);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    for (const d of districtMap.values()) {
      await client.query(
        `INSERT INTO districts (code, name_th, center_lat, center_lng)
         VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING`,
        [d.code, d.name, d.latSum / d.count, d.lngSum / d.count],
      );
    }

    for (const s of subdistrictMap.values()) {
      await client.query(
        `INSERT INTO subdistricts (code, district_code, name_th, center_lat, center_lng, village_count, high_risk_villages)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (code) DO NOTHING`,
        [
          s.code,
          s.districtCode,
          s.name,
          s.latSum / s.count,
          s.lngSum / s.count,
          s.count,
          s.highRisk,
        ],
      );
    }

    // Find key reference districts/subdistricts for realistic seeding
    const findDistrict = (namePart: string) =>
      [...districtMap.values()].find((d) => d.name.includes(namePart)) ||
      [...districtMap.values()][0];
    const findSub = (distCode: string, namePart?: string) => {
      const subs = [...subdistrictMap.values()].filter(
        (s) => s.districtCode === distCode,
      );
      if (namePart) {
        const hit = subs.find((s) => s.name.includes(namePart));
        if (hit) return hit;
      }
      return subs[0];
    };

    const distMueang = findDistrict("เมืองขอนแก่น");
    const distBanPhai = findDistrict("บ้านไผ่");
    const distNongSongHong = findDistrict("หนองสองห้อง");
    const distPhon = findDistrict("พล");
    const distChumPhae = findDistrict("ชุมแพ");

    const subDongKheng = findSub(distNongSongHong.code, "ดงเค็ง");
    const subBanPhai = findSub(distBanPhai.code, "ในเมือง") || findSub(distBanPhai.code);
    const subBanPhai2 =
      [...subdistrictMap.values()].find(
        (s) => s.districtCode === distBanPhai.code && s.code !== subBanPhai.code,
      ) || subBanPhai;
    const subMueang = findSub(distMueang.code, "ในเมือง") || findSub(distMueang.code);
    const subPhon = findSub(distPhon.code);
    const subChumPhae = findSub(distChumPhae.code);

    // 2. Seed 4 RBAC demo users (password: ddpm1234)
    const hash = await bcrypt.hash("ddpm1234", 10);
    const demoUsers = [
      {
        username: "executive",
        full_name: "นายสุรชัย วัฒนากูล (ผู้บริหารจังหวัด)",
        role: "executive",
        district_code: null,
        subdistrict_code: null,
        organization: "ศาลากลางจังหวัดขอนแก่น",
        phone: "043-236-001",
      },
      {
        username: "admin",
        full_name: "นางสาวพิมพ์ชนก ศรีสุวรรณ (ปภ.จังหวัด)",
        role: "admin",
        district_code: null,
        subdistrict_code: null,
        organization: "สำนักงาน ปภ. จังหวัดขอนแก่น",
        phone: "043-246-700",
      },
      {
        username: "amphoe_banphai",
        full_name: "นายสมศักดิ์ ใจดี (เจ้าหน้าที่อำเภอบ้านไผ่)",
        role: "amphoe_officer",
        district_code: distBanPhai.code,
        subdistrict_code: null,
        organization: `ที่ทำการปกครองอำเภอ${distBanPhai.name}`,
        phone: "043-272-119",
      },
      {
        username: "tambon_dongkheng",
        full_name: "นายวิชัย พลเยี่ยม (เจ้าหน้าที่ตำบลดงเค็ง)",
        role: "tambon_officer",
        district_code: distNongSongHong.code,
        subdistrict_code: subDongKheng.code,
        organization: `อบต.${subDongKheng.name.replace(/^ต\./, "")} อ.${distNongSongHong.name}`,
        phone: "089-711-2233",
      },
      {
        username: "tambon_banphai",
        full_name: "นางสุดา รัตนวงศ์ (เจ้าหน้าที่ตำบลในเมือง อ.บ้านไผ่)",
        role: "tambon_officer",
        district_code: distBanPhai.code,
        subdistrict_code: subBanPhai.code,
        organization: `เทศบาล${subBanPhai.name.replace(/^ต\./, "")} อ.${distBanPhai.name}`,
        phone: "081-964-5521",
      },
    ];

    const userIds = new Map<string, number>();
    for (const u of demoUsers) {
      const res = await client.query(
        `INSERT INTO users (username, password_hash, full_name, role, district_code, subdistrict_code, organization, phone)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [
          u.username,
          hash,
          u.full_name,
          u.role,
          u.district_code,
          u.subdistrict_code,
          u.organization,
          u.phone,
        ],
      );
      userIds.set(u.username, res.rows[0].id);
    }

    // 3. Seed realistic drought issues (including exact meeting scenario)
    const sampleIssues = [
      {
        title: `น้ำประปาหมู่บ้านใกล้หมด ${subDongKheng.name}`,
        description:
          "แหล่งน้ำดิบหนองสาธารณะแห้งขอด เหลือน้ำสำรองในถังประปาหมู่บ้านเพียง 7 วัน ต้องการรถบรรทุกน้ำสนับสนุนเร่งด่วน",
        district_code: distNongSongHong.code,
        subdistrict_code: subDongKheng.code,
        village_name: "บ้านโนนชาด หมู่ 5",
        water_days_remaining: 7,
        affected_households: 84,
        affected_people: 230,
        fragile_population: 10,
        severity: "urgent",
        status: "open",
        latitude: subDongKheng.latSum / subDongKheng.count,
        longitude: subDongKheng.lngSum / subDongKheng.count,
        reporter_name: "นายวิชัย พลเยี่ยม",
        reporter_phone: "089-711-2233",
        created_by: userIds.get("tambon_dongkheng"),
      },
      {
        title: `ขาดแคลนน้ำอุปโภคบริโภคขั้นวิกฤต ${subBanPhai2.name}`,
        description:
          "สระน้ำดิบลดระดับต่ำกว่าท่อสูบ เหลือน้ำใช้ได้อีกเพียง 4 วัน มีผู้ป่วยติดเตียงและผู้สูงอายุในพื้นที่",
        district_code: distBanPhai.code,
        subdistrict_code: subBanPhai2.code,
        village_name: "บ้านหนองแวง หมู่ 3",
        water_days_remaining: 4,
        affected_households: 112,
        affected_people: 345,
        fragile_population: 18,
        severity: "critical",
        status: "in_progress",
        latitude: subBanPhai2.latSum / subBanPhai2.count,
        longitude: subBanPhai2.lngSum / subBanPhai2.count,
        reporter_name: "นายสมศักดิ์ ใจดี",
        reporter_phone: "043-272-119",
        created_by: userIds.get("amphoe_banphai"),
      },
      {
        title: `ระบบสูบน้ำพลังงานแสงอาทิตย์ขัดข้อง ${subPhon.name}`,
        description:
          "เครื่องสูบน้ำบ่อบาดาลชำรุด ทำให้ส่งน้ำเข้าถังพักไม่ได้ คาดว่าน้ำสำรองจะหมดภายใน 6 วัน",
        district_code: distPhon.code,
        subdistrict_code: subPhon.code,
        village_name: "บ้านโคกสูง หมู่ 2",
        water_days_remaining: 6,
        affected_households: 65,
        affected_people: 198,
        fragile_population: 12,
        severity: "critical",
        status: "open",
        latitude: subPhon.latSum / subPhon.count,
        longitude: subPhon.lngSum / subPhon.count,
        reporter_name: "เจ้าหน้าที่ ปภ. อำเภอพล",
        reporter_phone: "043-414-220",
        created_by: userIds.get("admin"),
      },
      {
        title: `เฝ้าระวังระดับน้ำหนองสาธารณะลดลง ${subChumPhae.name}`,
        description:
          "ปริมาณน้ำดิบลดลงต่อเนื่อง คาดว่าใช้งานได้อีกประมาณ 14 วัน ขอเตรียมแผนขุดลอกและสำรองเครื่องสูบน้ำ",
        district_code: distChumPhae.code,
        subdistrict_code: subChumPhae.code,
        village_name: "บ้านโนนหัน หมู่ 7",
        water_days_remaining: 14,
        affected_households: 95,
        affected_people: 280,
        fragile_population: 9,
        severity: "urgent",
        status: "open",
        latitude: subChumPhae.latSum / subChumPhae.count,
        longitude: subChumPhae.lngSum / subChumPhae.count,
        reporter_name: "เจ้าหน้าที่ อปท. ชุมแพ",
        reporter_phone: "043-311-108",
        created_by: userIds.get("admin"),
      },
      {
        title: `ส่งน้ำช่วยเหลือครบถ้วนแล้ว ${subBanPhai.name}`,
        description:
          "ดำเนินการแจกจ่ายน้ำสะอาด 48,000 ลิตร และซ่อมท่อส่งน้ำเรียบร้อย สถานการณ์กลับสู่ภาวะปกติ",
        district_code: distBanPhai.code,
        subdistrict_code: subBanPhai.code,
        village_name: "บ้านเกิ้ง หมู่ 1",
        water_days_remaining: 25,
        affected_households: 52,
        affected_people: 164,
        fragile_population: 6,
        severity: "watch",
        status: "resolved",
        latitude: subBanPhai.latSum / subBanPhai.count,
        longitude: subBanPhai.lngSum / subBanPhai.count,
        reporter_name: "นางสุดา รัตนวงศ์",
        reporter_phone: "081-964-5521",
        created_by: userIds.get("tambon_banphai"),
      },
    ];

    const issueIds: number[] = [];
    for (const iss of sampleIssues) {
      const res = await client.query(
        `INSERT INTO drought_issues (
          title, description, district_code, subdistrict_code, village_name,
          water_days_remaining, affected_households, affected_people, fragile_population,
          severity, status, latitude, longitude, reporter_name, reporter_phone, created_by,
          resolved_at, resolution_note
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        RETURNING id`,
        [
          iss.title,
          iss.description,
          iss.district_code,
          iss.subdistrict_code,
          iss.village_name,
          iss.water_days_remaining,
          iss.affected_households,
          iss.affected_people,
          iss.fragile_population,
          iss.severity,
          iss.status,
          iss.latitude,
          iss.longitude,
          iss.reporter_name,
          iss.reporter_phone,
          iss.created_by,
          iss.status === "resolved" ? new Date().toISOString() : null,
          iss.status === "resolved" ? "แจกจ่ายน้ำและซ่อมแซมระบบประปาเสร็จสิ้น" : "",
        ],
      );
      issueIds.push(res.rows[0].id);
    }

    // 4. Seed local Tambon & Amphoe water sources + equipment (clear ownership + borrowing demos)
    const localResources = [
      {
        id: "WS-KK-401508-01",
        name: "สระน้ำดิบประปาหมู่บ้านโนนชาด",
        category: "water_source",
        kind: "แหล่งน้ำดิบ/สระเก็บน้ำ",
        spec: "ความจุ 45,000 ลบ.ม. (คงเหลือ ~18%)",
        status: "in_use",
        owner_level: "tambon",
        owner_name: `อบต.${subDongKheng.name.replace(/^ต\./, "")}`,
        owner_district_code: distNongSongHong.code,
        owner_subdistrict_code: subDongKheng.code,
        current_district_code: distNongSongHong.code,
        current_subdistrict_code: subDongKheng.code,
        current_location_label: `${subDongKheng.name} อ.${distNongSongHong.name}`,
        is_borrowed: false,
        borrowed_by_org: null,
        borrowed_issue_id: null,
        latitude: subDongKheng.latSum / subDongKheng.count + 0.004,
        longitude: subDongKheng.lngSum / subDongKheng.count - 0.004,
        notes: "ระดับน้ำลดลงเร็ว ต้องเติมน้ำดิบจากคลองชลประทาน",
      },
      {
        id: "PUMP-KK-401508-01",
        name: "เครื่องสูบน้ำเคลื่อนที่ 8 นิ้ว (อบต.ดงเค็ง)",
        category: "pump",
        kind: "เครื่องสูบน้ำ",
        spec: "ดีเซล 8 นิ้ว อัตราสูบ 1,200 ลิตร/นาที",
        status: "available",
        owner_level: "tambon",
        owner_name: `อบต.${subDongKheng.name.replace(/^ต\./, "")}`,
        owner_district_code: distNongSongHong.code,
        owner_subdistrict_code: subDongKheng.code,
        current_district_code: distNongSongHong.code,
        current_subdistrict_code: subDongKheng.code,
        current_location_label: `ที่ทำการ อบต.${subDongKheng.name.replace(/^ต\./, "")} อ.${distNongSongHong.name}`,
        is_borrowed: false,
        borrowed_by_org: null,
        borrowed_issue_id: null,
        latitude: subDongKheng.latSum / subDongKheng.count - 0.003,
        longitude: subDongKheng.lngSum / subDongKheng.count + 0.005,
        notes: "พร้อมใช้งานทันที",
      },
      {
        id: "WT-KK-BANPHAI-01",
        name: "รถบรรทุกน้ำ 12,000 ลิตร (อ.บ้านไผ่ คันที่ 1)",
        category: "vehicle",
        kind: "รถบรรทุกน้ำ",
        spec: "ถังสแตนเลส 12,000 ลิตร พร้อมปั๊มส่งน้ำ",
        status: "borrowed",
        owner_level: "amphoe",
        owner_name: `ที่ทำการปกครองอำเภอ${distBanPhai.name}`,
        owner_district_code: distBanPhai.code,
        owner_subdistrict_code: subBanPhai.code,
        current_district_code: distBanPhai.code,
        current_subdistrict_code: subBanPhai2.code,
        current_location_label: `${subBanPhai2.name} อ.${distBanPhai.name}`,
        is_borrowed: true,
        borrowed_by_org: `อบต.${subBanPhai2.name.replace(/^ต\./, "")}`,
        borrowed_issue_id: issueIds[1],
        latitude: subBanPhai2.latSum / subBanPhai2.count + 0.005,
        longitude: subBanPhai2.lngSum / subBanPhai2.count + 0.003,
        notes: "ส่งไปช่วยเติมน้ำถังกลางบ้านหนองแวง หมู่ 3",
      },
      {
        id: "PUMP-KK-BANPHAI-02",
        name: "เครื่องสูบส่งน้ำระยะไกล (อ.บ้านไผ่)",
        category: "pump",
        kind: "เครื่องสูบส่งน้ำ",
        spec: "ส่งน้ำระยะไกล 2 กม. พร้อมท่อครบชุด",
        status: "available",
        owner_level: "amphoe",
        owner_name: `ที่ทำการปกครองอำเภอ${distBanPhai.name}`,
        owner_district_code: distBanPhai.code,
        owner_subdistrict_code: subBanPhai.code,
        current_district_code: distBanPhai.code,
        current_subdistrict_code: subBanPhai.code,
        current_location_label: `ที่ว่าการอำเภอ${distBanPhai.name}`,
        is_borrowed: false,
        borrowed_by_org: null,
        borrowed_issue_id: null,
        latitude: subBanPhai.latSum / subBanPhai.count + 0.002,
        longitude: subBanPhai.lngSum / subBanPhai.count - 0.002,
        notes: "พร้อมสนับสนุนตำบลในพื้นที่และอำเภอใกล้เคียง",
      },
      {
        id: "WS-KK-BANPHAI-01",
        name: "บ่อบาดาลสำรองน้ำดิบ เทศบาลบ้านไผ่",
        category: "water_source",
        kind: "แหล่งน้ำดิบ/บ่อบาดาล",
        spec: "กำลังผลิต 120 ลบ.ม./วัน คุณภาพผ่านเกณฑ์",
        status: "available",
        owner_level: "tambon",
        owner_name: `เทศบาล${subBanPhai.name.replace(/^ต\./, "")} อ.${distBanPhai.name}`,
        owner_district_code: distBanPhai.code,
        owner_subdistrict_code: subBanPhai.code,
        current_district_code: distBanPhai.code,
        current_subdistrict_code: subBanPhai.code,
        current_location_label: `${subBanPhai.name} อ.${distBanPhai.name}`,
        is_borrowed: false,
        borrowed_by_org: null,
        borrowed_issue_id: null,
        latitude: subBanPhai.latSum / subBanPhai.count - 0.004,
        longitude: subBanPhai.lngSum / subBanPhai.count + 0.004,
        notes: "จุดจ่ายน้ำสำหรับรถบรรทุกน้ำทุก อปท.",
      },
      {
        id: "WT-KK-PROV-BORROWED-01",
        name: "รถผลิตน้ำดื่มเคลื่อนที่ ปภ.ขอนแก่น #02",
        category: "vehicle",
        kind: "รถผลิตน้ำดื่ม",
        spec: "ระบบ RO กำลังผลิต 500 ลิตร/ชม.",
        status: "borrowed",
        owner_level: "province",
        owner_name: "สำนักงาน ปภ. จังหวัดขอนแก่น",
        owner_district_code: distMueang.code,
        owner_subdistrict_code: subMueang.code,
        current_district_code: distNongSongHong.code,
        current_subdistrict_code: subDongKheng.code,
        current_location_label: `${subDongKheng.name} อ.${distNongSongHong.name}`,
        is_borrowed: true,
        borrowed_by_org: `อบต.${subDongKheng.name.replace(/^ต\./, "")} อ.${distNongSongHong.name}`,
        borrowed_issue_id: issueIds[0],
        latitude: subDongKheng.latSum / subDongKheng.count + 0.006,
        longitude: subDongKheng.lngSum / subDongKheng.count + 0.006,
        notes: "ยืมจาก ปภ.จังหวัด มาผลิตน้ำดื่มสะอาดในพื้นที่ ต.ดงเค็ง",
      },
    ];

    for (const r of localResources) {
      await client.query(
        `INSERT INTO resources (
          id, name, category, kind, spec, status,
          owner_level, owner_name, owner_district_code, owner_subdistrict_code,
          current_district_code, current_subdistrict_code, current_location_label,
          is_borrowed, borrowed_by_org, borrowed_issue_id, borrowed_at,
          latitude, longitude, notes, updated_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
        ON CONFLICT (id) DO NOTHING`,
        [
          r.id,
          r.name,
          r.category,
          r.kind,
          r.spec,
          r.status,
          r.owner_level,
          r.owner_name,
          r.owner_district_code,
          r.owner_subdistrict_code,
          r.current_district_code,
          r.current_subdistrict_code,
          r.current_location_label,
          r.is_borrowed,
          r.borrowed_by_org,
          r.borrowed_issue_id,
          r.is_borrowed ? new Date().toISOString() : null,
          r.latitude,
          r.longitude,
          r.notes,
          userIds.get("admin"),
        ],
      );
    }

    // 5. Import subset of real v1 equipment register (first 60 relevant drought items so map stays fast & crisp)
    const droughtRelevant = equipmentPayload
      .filter((e) =>
        /สูบ|น้ำ|ขุด|ตัก|แทรคเตอร์|เกรด|บรรทุก/.test(e.kind || e.name),
      )
      .slice(0, 60);

    const allDistricts = [...districtMap.values()];
    for (let i = 0; i < droughtRelevant.length; i++) {
      const e = droughtRelevant[i];
      // Match district from areaName if possible, else distribute across Khon Kaen amphoes
      const matchedDist =
        allDistricts.find((d) => (e.areaName || "").includes(d.name)) ||
        allDistricts[i % allDistricts.length];
      const matchedSub = findSub(matchedDist.code);
      const isAmphoeOwned = i % 3 === 1;
      const isTambonOwned = i % 3 === 2;
      const ownerLevel = isTambonOwned
        ? "tambon"
        : isAmphoeOwned
          ? "amphoe"
          : "province";
      const ownerName = isTambonOwned
        ? `อบต.${matchedSub.name.replace(/^ต\./, "")}`
        : isAmphoeOwned
          ? `อ.${matchedDist.name}`
          : e.owner || "สำนักงาน ปภ. จังหวัดขอนแก่น";

      await client.query(
        `INSERT INTO resources (
          id, name, category, kind, spec, status,
          owner_level, owner_name, owner_district_code, owner_subdistrict_code,
          current_district_code, current_subdistrict_code, current_location_label,
          is_borrowed, latitude, longitude, notes, updated_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,FALSE,$14,$15,$16,$17)
        ON CONFLICT (id) DO NOTHING`,
        [
          e.id,
          `${e.name} (${e.id})`,
          mapCategory(e.kind),
          e.kind,
          e.spec || "",
          mapStatus(e.status),
          ownerLevel,
          ownerName,
          matchedDist.code,
          isTambonOwned ? matchedSub.code : null,
          matchedDist.code,
          matchedSub.code,
          `${matchedSub.name} อ.${matchedDist.name}`,
          e.latitude || matchedSub.latSum / matchedSub.count,
          e.longitude || matchedSub.lngSum / matchedSub.count,
          "",
          userIds.get("admin"),
        ],
      );
    }

    await client.query("COMMIT");
    console.log(
      `[seed] Seeded ${districtMap.size} districts, ${subdistrictMap.size} subdistricts, ${demoUsers.length} users, ${sampleIssues.length} issues, ${localResources.length + droughtRelevant.length} resources.`,
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
