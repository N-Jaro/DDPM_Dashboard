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
    await seedExtendedDemoData();
    await repairDemoDataIntegrity();
    console.log("[seed] Database already seeded — ensured extended demo data & integrity.");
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

    // 2. Seed 5 RBAC demo users (password: ddpm1234)
    const hash = await bcrypt.hash("ddpm1234", 10);
    const demoUsers = [
      {
        username: "superadmin",
        full_name: "นายธนพล พิพัฒน์พงศ์ (Super Admin)",
        role: "super_admin",
        district_code: null,
        subdistrict_code: null,
        organization: "ศูนย์เทคโนโลยีสารสนเทศ ปภ. จังหวัดขอนแก่น",
        phone: "043-246-701",
        line_id: "ddpm.kk.superadmin",
      },
      {
        username: "executive",
        full_name: "นายสุรชัย วัฒนากูล (ผู้บริหารจังหวัด)",
        role: "executive",
        district_code: null,
        subdistrict_code: null,
        organization: "ศาลากลางจังหวัดขอนแก่น",
        phone: "043-236-001",
        line_id: "kk.gov.exec",
      },
      {
        username: "admin",
        full_name: "นางสาวพิมพ์ชนก ศรีสุวรรณ (ปภ.จังหวัด)",
        role: "admin",
        district_code: null,
        subdistrict_code: null,
        organization: "สำนักงาน ปภ. จังหวัดขอนแก่น",
        phone: "043-246-700",
        line_id: "ddpm.khonkaen",
      },
      {
        username: "amphoe_banphai",
        full_name: "นายสมศักดิ์ ใจดี (เจ้าหน้าที่อำเภอบ้านไผ่)",
        role: "amphoe_officer",
        district_code: distBanPhai.code,
        subdistrict_code: null,
        organization: `ที่ทำการปกครองอำเภอ${distBanPhai.name}`,
        phone: "043-272-119",
        line_id: "somsak.bp",
      },
      {
        username: "tambon_dongkheng",
        full_name: "นายวิชัย พลเยี่ยม (เจ้าหน้าที่ตำบลดงเค็ง)",
        role: "tambon_officer",
        district_code: distNongSongHong.code,
        subdistrict_code: subDongKheng.code,
        organization: `อบต.${subDongKheng.name.replace(/^ต\./, "")} อ.${distNongSongHong.name}`,
        phone: "089-711-2233",
        line_id: "wichai.dk",
      },
      {
        username: "tambon_banphai",
        full_name: "นางสุดา รัตนวงศ์ (เจ้าหน้าที่ตำบลในเมือง อ.บ้านไผ่)",
        role: "tambon_officer",
        district_code: distBanPhai.code,
        subdistrict_code: subBanPhai.code,
        organization: `เทศบาล${subBanPhai.name.replace(/^ต\./, "")} อ.${distBanPhai.name}`,
        phone: "081-964-5521",
        line_id: "suda.bp",
      },
    ];

    const userIds = new Map<string, number>();
    for (const u of demoUsers) {
      const res = await client.query(
        `INSERT INTO users (username, password_hash, full_name, role, district_code, subdistrict_code, organization, phone, line_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [
          u.username,
          hash,
          u.full_name,
          u.role,
          u.district_code,
          u.subdistrict_code,
          u.organization,
          u.phone,
          u.line_id,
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
        status: "in_progress",
        verification_status: "verified",
        verification_note: "โทรยืนยันกับผู้ใหญ่บ้านหมู่ 5 แล้ว ปภ.จังหวัดส่งรถผลิตน้ำดื่มเข้าพื้นที่",
        source_channel: "mobile",
        reporter_line_id: "wichai.dk",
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
        verification_status: "verified",
        verification_note: "ยืนยันข้อมูลกับปลัดอำเภอบ้านไผ่แล้ว อยู่ระหว่างส่งรถน้ำ 12,000 ลิตร",
        source_channel: "web",
        reporter_line_id: "somsak.bp",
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
        verification_status: "verified",
        verification_note: "โทรยืนยันกับช่าง อบต. แล้ว รอประสานเครื่องสูบน้ำสำรอง",
        source_channel: "mobile",
        reporter_line_id: "ddpm.phon",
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
        verification_status: "verified",
        verification_note: "ยืนยันข้อมูลจาก อปท. ชุมแพ แล้ว อยู่ในเกณฑ์เฝ้าระวัง",
        source_channel: "web",
        reporter_line_id: "",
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
        verification_status: "verified",
        verification_note: "ยืนยันและปิดงานเรียบร้อยแล้ว",
        source_channel: "web",
        reporter_line_id: "suda.bp",
        latitude: subBanPhai.latSum / subBanPhai.count,
        longitude: subBanPhai.lngSum / subBanPhai.count,
        reporter_name: "นางสุดา รัตนวงศ์",
        reporter_phone: "081-964-5521",
        created_by: userIds.get("tambon_banphai"),
      },
    ];

    const adminUserId = userIds.get("admin") ?? null;
    const issueIds: number[] = [];
    for (const iss of sampleIssues) {
      const isVerified = iss.verification_status === "verified";
      const res = await client.query(
        `INSERT INTO drought_issues (
          title, description, district_code, subdistrict_code, village_name,
          water_days_remaining, affected_households, affected_people, fragile_population,
          severity, status, verification_status, verified_by, verified_at, verification_note,
          source_channel, reporter_line_id,
          latitude, longitude, reporter_name, reporter_phone, created_by,
          resolved_at, resolution_note
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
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
          iss.verification_status,
          isVerified ? adminUserId : null,
          isVerified ? new Date(Date.now() - 12 * 3600_000).toISOString() : null,
          iss.verification_note,
          iss.source_channel,
          iss.reporter_line_id,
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
        owner_contact_name: "นายวิชัย พลเยี่ยม (ช่างประปา อบต.ดงเค็ง)",
        owner_contact_phone: "089-711-2233",
        owner_contact_line_id: "wichai.dk",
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
        owner_contact_name: "นายวิชัย พลเยี่ยม (ช่างประปา อบต.ดงเค็ง)",
        owner_contact_phone: "089-711-2233",
        owner_contact_line_id: "wichai.dk",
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
        status: "in_use",
        owner_level: "amphoe",
        owner_name: `ที่ทำการปกครองอำเภอ${distBanPhai.name}`,
        owner_contact_name: "นายสมหมาย กุลวงศ์ (พขร. รถน้ำ อ.บ้านไผ่)",
        owner_contact_phone: "089-412-8801",
        owner_contact_line_id: "sommai.bp.truck",
        owner_district_code: distBanPhai.code,
        owner_subdistrict_code: null,
        current_district_code: distBanPhai.code,
        current_subdistrict_code: subBanPhai2.code,
        current_location_label: `${subBanPhai2.name} อ.${distBanPhai.name}`,
        is_borrowed: false,
        borrowed_by_org: null,
        borrowed_issue_id: issueIds[1],
        latitude: subBanPhai2.latSum / subBanPhai2.count + 0.005,
        longitude: subBanPhai2.lngSum / subBanPhai2.count + 0.003,
        notes: "กำลังปฏิบัติงานในเขต อ.บ้านไผ่ (ช่วยเติมน้ำถังกลางบ้านหนองแวง หมู่ 3)",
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
        owner_contact_name: "นายสมหมาย กุลวงศ์ (พขร. รถน้ำ อ.บ้านไผ่)",
        owner_contact_phone: "089-412-8801",
        owner_contact_line_id: "sommai.bp.truck",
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
        owner_contact_name: "นายเอกชัย วงศ์สุวรรณ (เวรประสาน ปภ.จ.ขก.)",
        owner_contact_phone: "043-246-700",
        owner_contact_line_id: "ddpm.khonkaen",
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
      const contactName =
        "owner_contact_name" in r ? r.owner_contact_name : null;
      const contactPhone =
        "owner_contact_phone" in r ? r.owner_contact_phone : null;
      const contactLineId =
        "owner_contact_line_id" in r ? r.owner_contact_line_id : null;
      await client.query(
        `INSERT INTO resources (
          id, name, category, kind, spec, status,
          owner_level, owner_name, owner_contact_name, owner_contact_phone, owner_contact_line_id,
          owner_district_code, owner_subdistrict_code,
          current_district_code, current_subdistrict_code, current_location_label,
          is_borrowed, borrowed_by_org, borrowed_issue_id, borrowed_at,
          latitude, longitude, notes, updated_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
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
          contactName,
          contactPhone,
          contactLineId,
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

    // 5. Import drought-relevant subset of real v1 equipment register preserving true owners
    const droughtRelevant = equipmentPayload
      .filter(
        (e) =>
          /สูบ|น้ำ|ขุด|ตัก|แทรคเตอร์|เกรด|บรรทุก/.test(e.kind || e.name) &&
          !/กระเช้า|บันได|ดับเพลิง|กู้ภัย|เรือ/.test(`${e.kind} ${e.name}`),
      )
      .slice(0, 60);

    const allDistricts = [...districtMap.values()];
    for (let i = 0; i < droughtRelevant.length; i++) {
      const e = droughtRelevant[i];
      const matchedDist =
        allDistricts.find((d) => (e.areaName || "").includes(d.name)) ||
        distMueang;
      const matchedSub = findSub(matchedDist.code);
      const ownerName = e.owner?.trim() || "สำนักงาน ปภ. จังหวัดขอนแก่น";

      await client.query(
        `INSERT INTO resources (
          id, name, category, kind, spec, status,
          owner_level, owner_name, owner_district_code, owner_subdistrict_code,
          current_district_code, current_subdistrict_code, current_location_label,
          is_borrowed, latitude, longitude, notes, updated_by
        ) VALUES ($1,$2,$3,$4,$5,$6,'province',$7,$8,NULL,$8,$9,$10,FALSE,$11,$12,$13,$14)
        ON CONFLICT (id) DO NOTHING`,
        [
          e.id,
          `${e.name} (${e.id})`,
          mapCategory(e.kind),
          e.kind,
          e.spec || "",
          mapStatus(e.status),
          ownerName,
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

  await seedExtendedDemoData();
  await repairDemoDataIntegrity();
}

async function seedExtendedDemoData(): Promise<void> {
  const { rows: issueCnt } = await pool.query(
    "SELECT COUNT(*)::int AS cnt FROM drought_issues",
  );
  if (issueCnt[0].cnt >= 15) return;

  console.log("[seed] Adding rich Khon Kaen test fixtures (officers, Mooban issues, water sources, borrows)...");

  const dataDir = resolveDataDir();
  const villagePayload = JSON.parse(
    fs.readFileSync(path.join(dataDir, "village-risk-points.json"), "utf8"),
  ) as { records: (RawVillageRecord & { villageName: string; villageNo: string })[] };

  const { rows: allDists } = await pool.query(
    "SELECT code, name_th, center_lat, center_lng FROM districts",
  );
  const { rows: allSubs } = await pool.query(
    "SELECT code, district_code, name_th, center_lat, center_lng FROM subdistricts",
  );
  const { rows: adminRows } = await pool.query(
    "SELECT id FROM users WHERE username = 'admin' LIMIT 1",
  );
  const adminId: number | null = adminRows[0]?.id ?? null;

  const findDist = (namePart: string) =>
    allDists.find((d) => d.name_th.includes(namePart)) || allDists[0];
  const findSub = (distCode: string, idx = 0) => {
    const list = allSubs.filter((s) => s.district_code === distCode);
    return list[idx % Math.max(1, list.length)] || allSubs[0];
  };
  const findVillages = (subCode: string) =>
    villagePayload.records.filter((v) => String(v.subdistrictCode) === subCode);

  const hash = await bcrypt.hash("ddpm1234", 10);

  // 1. Additional Amphoe & Tambon Officers for realistic Contact Directory
  const extraOfficers = [
    { username: "amphoe_phon", name: "นายประเสริฐ มั่นคง", role: "amphoe_officer", dist: "พล", phone: "043-414-215", lineId: "prasert.phon" },
    { username: "amphoe_chumphae", name: "นางสาวกัญญาณัฐ วงศ์ใหญ่", role: "amphoe_officer", dist: "ชุมแพ", phone: "043-311-109", lineId: "kanyanat.cp" },
    { username: "amphoe_namphong", name: "นายธนากร ศรีสมบัติ", role: "amphoe_officer", dist: "น้ำพอง", phone: "043-441-012", lineId: "thanakorn.np" },
    { username: "amphoe_mancha", name: "นายเกรียงไกร บุญมี", role: "amphoe_officer", dist: "มัญจาคีรี", phone: "043-289-044", lineId: "kriangkrai.mc" },
    { username: "amphoe_kranuan", name: "นางอรุณี จันทร์เพ็ญ", role: "amphoe_officer", dist: "กระนวน", phone: "043-251-311", lineId: "arunee.kn" },
    { username: "amphoe_nongruea", name: "นายวิทยา สุขเกษม", role: "amphoe_officer", dist: "หนองเรือ", phone: "043-294-118", lineId: "wittaya.nr" },
    { username: "amphoe_nongsonghong", name: "นายณรงค์ชัย แก้วกัลยา", role: "amphoe_officer", dist: "หนองสองห้อง", phone: "043-491-022", lineId: "narongchai.nsh" },
    { username: "tambon_phon1", name: "นายสุชาติ พรมมา", role: "tambon_officer", dist: "พล", phone: "081-742-3310", lineId: "suchart.phon" },
    { username: "tambon_chumphae1", name: "นางสาวรัตนา ดวงดี", role: "tambon_officer", dist: "ชุมแพ", phone: "086-455-9821", lineId: "rattana.cp" },
    { username: "tambon_mancha1", name: "นายบุญส่ง แสนสุข", role: "tambon_officer", dist: "มัญจาคีรี", phone: "089-572-1409", lineId: "boonsong.mc" },
    { username: "tambon_sichomphu1", name: "นายอดิศักดิ์ ทองคำ", role: "tambon_officer", dist: "สีชมพู", phone: "084-601-7742", lineId: "adisak.sc" },
    { username: "tambon_chonnabot1", name: "นางมาลี ศรีวิไล", role: "tambon_officer", dist: "ชนบท", phone: "082-319-6604", lineId: "malee.cb" },
    { username: "tambon_kranuan1", name: "นายวีระพล โพธิ์งาม", role: "tambon_officer", dist: "กระนวน", phone: "087-229-8851", lineId: "weerapol.kn" },
  ];

  for (const o of extraOfficers) {
    const d = findDist(o.dist);
    const s = o.role === "tambon_officer" ? findSub(d.code, 0) : null;
    const org =
      o.role === "tambon_officer" && s
        ? `อบต.${s.name_th.replace(/^ต\./, "")} อ.${d.name_th}`
        : `ที่ทำการปกครองอำเภอ${d.name_th}`;
    await pool.query(
      `INSERT INTO users (username, password_hash, full_name, role, district_code, subdistrict_code, organization, phone, line_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (username) DO NOTHING`,
      [o.username, hash, o.name, o.role, d.code, s?.code ?? null, org, o.phone, o.lineId],
    );
  }

  // 1b. Seed 2 realistic pending officer self-registrations for Approval Queue demo
  const pendingRegistrations = [
    {
      username: "tambon_hinlad_bp",
      name: "นายกิตติพงษ์ ชัยชนะ",
      role: "tambon_officer",
      dist: "บ้านไผ่",
      subIdx: 2,
      phone: "088-541-9920",
      lineId: "kittipong.bp",
    },
    {
      username: "amphoe_sichomphu_req",
      name: "นางสาวนภาพร ใจงาม",
      role: "amphoe_officer",
      dist: "สีชมพู",
      subIdx: 0,
      phone: "089-612-3345",
      lineId: "napaporn.sc",
    },
  ];
  for (const p of pendingRegistrations) {
    const d = findDist(p.dist);
    const s = p.role === "tambon_officer" ? findSub(d.code, p.subIdx) : null;
    const org =
      p.role === "tambon_officer" && s
        ? `อบต.${s.name_th.replace(/^ต\./, "")} อ.${d.name_th}`
        : `ที่ทำการปกครองอำเภอ${d.name_th}`;
    await pool.query(
      `INSERT INTO users (username, password_hash, full_name, role, district_code, subdistrict_code, organization, phone, line_id, is_active, approval_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,FALSE,'pending') ON CONFLICT (username) DO NOTHING`,
      [p.username, hash, p.name, p.role, d.code, s?.code ?? null, org, p.phone, p.lineId],
    );
  }

  // 2. 15 Additional Realistic Mooban-level Drought Issues (4 pending LINE/mobile, verified active, 1 rejected duplicate, 1 resolved)
  const extraIssuesSpec: Array<{
    dist: string;
    subIdx: number;
    vIdx: number;
    days: number;
    hh: number;
    ppl: number;
    fragile: number;
    status: "open" | "in_progress" | "resolved";
    verify: "pending" | "verified" | "rejected";
    verifyNote: string;
    channel: "web" | "mobile" | "line";
    lineId: string;
    title: string;
    desc: string;
    rep: string;
    phone: string;
    resNote?: string;
  }> = [
    { dist: "หนองสองห้อง", subIdx: 0, vIdx: 1, days: 2, hh: 96, ppl: 288, fragile: 21, status: "open", verify: "pending", verifyNote: "", channel: "line", lineId: "sompong_nsh", title: "ถังประปาหมู่บ้านแห้งสนิท", desc: "แจ้งผ่าน LINE OA: ต้องการรถบรรทุกน้ำ 12,000 ลิตร ด่วนที่สุด มีผู้ป่วยติดเตียง 6 ราย", rep: "นายสมพงษ์ แก้วคำ (ผู้ใหญ่บ้าน)", phone: "089-711-2244" },
    { dist: "หนองสองห้อง", subIdx: 0, vIdx: 2, days: 5, hh: 72, ppl: 214, fragile: 14, status: "open", verify: "verified", verifyNote: "โทรยืนยันกับ อบต.ดงเค็ง แล้ว รอคิวรถบรรทุกน้ำ", channel: "mobile", lineId: "wichai.dk", title: "บ่อบาดาลสูบน้ำไม่ขึ้น", desc: "ระดับน้ำใต้ดินลดต่ำกว่าหัวสูบ คาดว่าน้ำสำรองใช้ได้อีก 5 วัน", rep: "นายวิชัย พลเยี่ยม", phone: "089-711-2233" },
    { dist: "บ้านไผ่", subIdx: 1, vIdx: 1, days: 3, hh: 134, ppl: 412, fragile: 24, status: "open", verify: "pending", verifyNote: "", channel: "line", lineId: "kanya_banphai", title: "แหล่งน้ำดิบประปาแห้งขอด", desc: "แจ้งผ่าน LINE OA: คลองส่งน้ำไม่มีน้ำไหลเข้าสระพักน้ำ ต้องการเครื่องสูบส่งน้ำระยะไกล", rep: "นางกัญญา สืบศรี (อสม.)", phone: "086-224-9105" },
    { dist: "พล", subIdx: 0, vIdx: 1, days: 3, hh: 88, ppl: 264, fragile: 15, status: "in_progress", verify: "verified", verifyNote: "ยืนยันแล้ว อ.ชนบท ส่งเครื่องสูบส่งน้ำระยะไกลเข้าช่วย", channel: "mobile", lineId: "suchart.phon", title: "ขาดแคลนน้ำอุปโภคบริโภค", desc: "อบต.จัดส่งรถน้ำวันละ 1 เที่ยวแต่ยังไม่เพียงพอต่อจำนวนครัวเรือน", rep: "นายสุชาติ พรมมา", phone: "081-742-3310" },
    { dist: "มัญจาคีรี", subIdx: 0, vIdx: 0, days: 4, hh: 105, ppl: 318, fragile: 19, status: "in_progress", verify: "verified", verifyNote: "ยืนยันแล้ว อ.หนองเรือ ส่งรถบรรทุกน้ำ 8,000 ลิตร ช่วยเหลือ", channel: "web", lineId: "boonsong.mc", title: "สระน้ำสาธารณะเหลือก้นสระ", desc: "น้ำขุ่นไม่สามารถผลิตประปาได้ ต้องการรถผลิตน้ำดื่มเคลื่อนที่", rep: "นายบุญส่ง แสนสุข", phone: "089-572-1409" },
    { dist: "สีชมพู", subIdx: 0, vIdx: 0, days: 5, hh: 118, ppl: 362, fragile: 16, status: "in_progress", verify: "verified", verifyNote: "ยืนยันแล้ว ยืมรถน้ำ อ.ชุมแพ เข้าเติมน้ำถังกลางหมู่บ้าน", channel: "mobile", lineId: "adisak.sc", title: "น้ำประปาไหลอ่อนมากโซนที่สูง", desc: "ครัวเรือนปลายท่อไม่ได้รับน้ำมา 3 วันแล้ว", rep: "นายอดิศักดิ์ ทองคำ", phone: "084-601-7742" },
    { dist: "แวงน้อย", subIdx: 0, vIdx: 0, days: 6, hh: 79, ppl: 235, fragile: 11, status: "open", verify: "pending", verifyNote: "", channel: "line", lineId: "waengnoi_v3", title: "หนองน้ำดิบลดระดับรวดเร็ว", desc: "แจ้งผ่าน LINE OA: เกษตรกรและครัวเรือนเริ่มขาดน้ำอุปโภค ขอสนับสนุนรถบรรทุกน้ำ", rep: "นายประวิทย์ ใจกล้า", phone: "085-419-7731" },
    { dist: "ชนบท", subIdx: 0, vIdx: 0, days: 8, hh: 68, ppl: 204, fragile: 9, status: "in_progress", verify: "verified", verifyNote: "ยืนยันแล้ว ช่าง อบต. กำลังซ่อมท่อส่งน้ำดิบ", channel: "web", lineId: "malee.cb", title: "ท่อส่งน้ำดิบแตกและน้ำต้นทุนต่ำ", desc: "อยู่ระหว่างซ่อมแซมท่อและขอสนับสนุนน้ำแจกจ่ายชั่วคราว", rep: "นางมาลี ศรีวิไล", phone: "082-319-6604" },
    { dist: "หนองเรือ", subIdx: 0, vIdx: 0, days: 9, hh: 142, ppl: 430, fragile: 22, status: "open", verify: "verified", verifyNote: "ยืนยันข้อมูลกับปลัดอำเภอหนองเรือแล้ว", channel: "web", lineId: "wittaya.nr", title: "เฝ้าระวังขาดน้ำ 2 หมู่บ้านติดกัน", desc: "สระน้ำดิบลดลงเหลือประมาณ 22% คาดว่าใช้ได้อีก 9 วัน", rep: "นายวิทยา สุขเกษม", phone: "043-294-118" },
    { dist: "กระนวน", subIdx: 0, vIdx: 0, days: 10, hh: 91, ppl: 274, fragile: 13, status: "in_progress", verify: "verified", verifyNote: "ยืนยันแล้ว ยืมเครื่องสูบน้ำ 12 นิ้ว อ.น้ำพอง เข้าเสริม", channel: "mobile", lineId: "weerapol.kn", title: "บ่อบาดาลผลิตน้ำได้น้อยลง", desc: "อัตราการสูบลดลงครึ่งหนึ่ง ต้องการเป่าล้างบ่อหรือเสริมรถน้ำ", rep: "นายวีระพล โพธิ์งาม", phone: "087-229-8851" },
    { dist: "น้ำพอง", subIdx: 0, vIdx: 0, days: 11, hh: 110, ppl: 332, fragile: 14, status: "open", verify: "pending", verifyNote: "", channel: "mobile", lineId: "thanakorn.np", title: "พื้นที่นอกเขตชลประทานเริ่มแล้ง", desc: "สระหมู่บ้านเริ่มแห้ง ขอเตรียมแผนสูบน้ำจากคลองส่งน้ำห่าง 1.5 กม.", rep: "นายธนากร ศรีสมบัติ", phone: "043-441-012" },
    { dist: "ภูเวียง", subIdx: 0, vIdx: 0, days: 13, hh: 64, ppl: 192, fragile: 8, status: "open", verify: "verified", verifyNote: "โทรตรวจสอบกับ อบต. แล้ว กำลังจัดรอบจ่ายน้ำ", channel: "web", lineId: "", title: "น้ำประปาหมู่บ้านสำรองเหลือน้อย", desc: "ต้องเริ่มจัดรอบจ่ายน้ำเป็นเวลา เช้า-เย็น", rep: "เจ้าหน้าที่ อบต. อ.ภูเวียง", phone: "043-291-120" },
    { dist: "ชุมแพ", subIdx: 1, vIdx: 0, days: 18, hh: 55, ppl: 165, fragile: 5, status: "open", verify: "verified", verifyNote: "บันทึกเฝ้าระวังระยะยาว", channel: "web", lineId: "rattana.cp", title: "เฝ้าระวังระดับน้ำอ่างเก็บน้ำขนาดเล็ก", desc: "ระดับน้ำลดลงต่อเนื่อง แจ้งเตรียมความพร้อมล่วงหน้า", rep: "นางสาวรัตนา ดวงดี", phone: "086-455-9821" },
    { dist: "หนองสองห้อง", subIdx: 0, vIdx: 0, days: 6, hh: 80, ppl: 220, fragile: 10, status: "open", verify: "rejected", verifyNote: "โทรตรวจสอบแล้ว แจ้งซ้ำกับรายการบ้านโนนชาด หมู่ 5", channel: "line", lineId: "line_dup01", title: "แจ้งซ้ำ: น้ำประปาหมู่ 5 ไม่ไหล", desc: "ชาวบ้านแจ้งซ้ำพื้นที่เดียวกับที่ อบต.ดงเค็ง รับเรื่องแล้ว", rep: "นายธงชัย ชาวบ้าน", phone: "083-102-4490" },
    { dist: "น้ำพอง", subIdx: 1, vIdx: 0, days: 30, hh: 74, ppl: 218, fragile: 7, status: "resolved", verify: "verified", verifyNote: "สูบน้ำจากคลองชลประทานเติมสระประปาครบแล้ว", channel: "web", lineId: "thanakorn.np", title: "เติมน้ำดิบสระประปาหมู่บ้านเสร็จสิ้น", desc: "ดำเนินการสูบน้ำเติมเต็มความจุสระ 100% ใช้งานได้ตลอดฤดูแล้ง", rep: "นายธนากร ศรีสมบัติ", phone: "043-441-012", resNote: "สูบน้ำจากคลองชลประทานเติมสระประปาครบ 100% แล้ว" },
  ];

  const createdIssueIds: number[] = [];
  for (const spec of extraIssuesSpec) {
    const d = findDist(spec.dist);
    const s = findSub(d.code, spec.subIdx);
    const vList = findVillages(s.code);
    const v = vList[spec.vIdx % Math.max(1, vList.length)];
    const vName = v ? `${v.villageName} ${v.villageNo}` : `หมู่ ${spec.vIdx + 1}`;
    const lat = v ? v.latitude : s.center_lat;
    const lng = v ? v.longitude : s.center_lng;
    const severity = spec.days < 7 ? "critical" : spec.days <= 15 ? "urgent" : "watch";
    const isAudited = spec.verify !== "pending";

    const res = await pool.query(
      `INSERT INTO drought_issues (
        title, description, district_code, subdistrict_code, village_name,
        water_days_remaining, affected_households, affected_people, fragile_population,
        severity, status, verification_status, verified_by, verified_at, verification_note,
        source_channel, reporter_line_id,
        latitude, longitude, reporter_name, reporter_phone, created_by,
        resolved_at, resolution_note
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
      RETURNING id`,
      [
        `${spec.title} (${s.name_th})`,
        spec.desc,
        d.code,
        s.code,
        vName,
        spec.days,
        spec.hh,
        spec.ppl,
        spec.fragile,
        severity,
        spec.status,
        spec.verify,
        isAudited ? adminId : null,
        isAudited ? new Date(Date.now() - 8 * 3600_000).toISOString() : null,
        spec.verifyNote,
        spec.channel,
        spec.lineId,
        lat,
        lng,
        spec.rep,
        spec.phone,
        adminId,
        spec.status === "resolved" ? new Date(Date.now() - 3 * 3600_000).toISOString() : null,
        spec.resNote || "",
      ],
    );
    createdIssueIds.push(res.rows[0].id);
  }

  // 3. Additional Water Sources across Khon Kaen with realistic m3 & % levels
  const extraWaterSources = [
    { id: "WS-KK-PHON-01", name: "อ่างเก็บน้ำสาธารณะ อ.พล", dist: "พล", cap: 60000, pct: 15, spec: "แหล่งน้ำดิบหลักผลิตประปา" },
    { id: "WS-KK-CHUMPHAE-01", name: "สระน้ำดิบประปา ชุมแพ", dist: "ชุมแพ", cap: 85000, pct: 68, spec: "ความจุ 85,000 ลบ.ม. คุณภาพดี" },
    { id: "WS-KK-NAMPHONG-01", name: "จุดสูบน้ำคลองชลประทาน น้ำพอง", dist: "น้ำพอง", cap: 120000, pct: 85, spec: "จุดเติมน้ำหลักสำหรับรถน้ำโซนเหนือ" },
    { id: "WS-KK-MANCHA-01", name: "บึงสาธารณะ มัญจาคีรี", dist: "มัญจาคีรี", cap: 50000, pct: 12, spec: "ระดับน้ำวิกฤต ต่ำกว่าเกณฑ์" },
    { id: "WS-KK-NONGRUEA-01", name: "สระเก็บน้ำดิบ หนองเรือ", dist: "หนองเรือ", cap: 40000, pct: 34, spec: "เฝ้าระวังระดับน้ำลดลงต่อเนื่อง" },
    { id: "WS-KK-KRANUAN-01", name: "บ่อบาดาลชุมชน กระนวน", dist: "กระนวน", cap: 18000, pct: 45, spec: "กำลังผลิต 150 ลบ.ม./วัน" },
    { id: "WS-KK-SICHOMPHU-01", name: "หนองน้ำดิบ สีชมพู", dist: "สีชมพู", cap: 35000, pct: 22, spec: "น้ำเหลือน้อย ต้องจัดรอบสูบ" },
    { id: "WS-KK-CHONNABOT-01", name: "สระประปาหมู่บ้าน ชนบท", dist: "ชนบท", cap: 28000, pct: 62, spec: "พร้อมสนับสนุนรถน้ำพื้นที่ข้างเคียง" },
  ];

  for (const ws of extraWaterSources) {
    const d = findDist(ws.dist);
    const s = findSub(d.code, 0);
    const curr = Math.round((ws.cap * ws.pct) / 100);
    const status = ws.pct < 20 ? "in_use" : "available";
    await pool.query(
      `INSERT INTO resources (
        id, name, category, kind, spec, status,
        owner_level, owner_name, owner_district_code, owner_subdistrict_code,
        current_district_code, current_subdistrict_code, current_location_label,
        is_borrowed, latitude, longitude, water_capacity_m3, water_current_m3, water_percent, notes, updated_by
      ) VALUES ($1,$2,'water_source','แหล่งน้ำดิบ/ประปา',$3,$4,'tambon',$5,$6,$7,$6,$7,$8,FALSE,$9,$10,$11,$12,$13,'',$14)
      ON CONFLICT (id) DO NOTHING`,
      [
        ws.id,
        ws.name,
        ws.spec,
        status,
        `อบต.${s.name_th.replace(/^ต\./, "")} อ.${d.name_th}`,
        d.code,
        s.code,
        `${s.name_th} อ.${d.name_th}`,
        s.center_lat + 0.004,
        s.center_lng - 0.004,
        ws.cap,
        curr,
        ws.pct,
        adminId,
      ],
    );
  }

  // 4. Additional Distributed Equipment + Cross-Boundary Borrows (including 2 overdue!)
  const extraEquipment = [
    { id: "WT-KK-CHUMPHAE-01", name: "รถบรรทุกน้ำ 10,000 ลิตร (อ.ชุมแพ)", cat: "vehicle", kind: "รถบรรทุกน้ำ", ownerDist: "ชุมแพ", currDist: "สีชมพู", borrowed: true, overdue: true, issueIdx: 5, contactName: "นายอนุชา พลเดช (พขร. อ.ชุมแพ)", contactPhone: "086-451-3302", contactLineId: "anucha.cp" },
    { id: "PUMP-KK-NAMPHONG-01", name: "เครื่องสูบน้ำ 12 นิ้ว (อ.น้ำพอง)", cat: "pump", kind: "เครื่องสูบน้ำ", ownerDist: "น้ำพอง", currDist: "กระนวน", borrowed: true, overdue: false, issueIdx: 9, contactName: "นายไพศาล วงศ์คำ (ช่างเครื่อง อ.น้ำพอง)", contactPhone: "081-975-4418", contactLineId: "paisarn.np" },
    { id: "WT-KK-NONGRUEA-01", name: "รถบรรทุกน้ำ 8,000 ลิตร (อ.หนองเรือ)", cat: "vehicle", kind: "รถบรรทุกน้ำ", ownerDist: "หนองเรือ", currDist: "มัญจาคีรี", borrowed: true, overdue: true, issueIdx: 4, contactName: "นายจำลอง ศรีดา (พขร. อ.หนองเรือ)", contactPhone: "089-277-6509", contactLineId: "jamlong.nr" },
    { id: "PUMP-KK-CHONNABOT-01", name: "เครื่องสูบส่งน้ำระยะไกล (อ.ชนบท)", cat: "pump", kind: "เครื่องสูบส่งน้ำ", ownerDist: "ชนบท", currDist: "พล", borrowed: true, overdue: false, issueIdx: 3, contactName: "นายสุรพล แสงจันทร์ (ช่าง อ.ชนบท)", contactPhone: "082-319-6690", contactLineId: "surapon.cb" },
    { id: "WT-KK-KRANUAN-01", name: "รถบรรทุกน้ำ 6,000 ลิตร (อ.กระนวน)", cat: "vehicle", kind: "รถบรรทุกน้ำ", ownerDist: "กระนวน", currDist: "กระนวน", borrowed: false, overdue: false, issueIdx: null, contactName: "นายวีระพล โพธิ์งาม (ผู้ดูแลรถน้ำ อ.กระนวน)", contactPhone: "087-229-8851", contactLineId: "weerapol.kn" },
    { id: "MAC-KK-CHUMPHAE-01", name: "รถขุดตักแบคโฮ (อ.ชุมแพ)", cat: "machine", kind: "รถขุดตัก", ownerDist: "ชุมแพ", currDist: "ชุมแพ", borrowed: false, overdue: false, issueIdx: null, contactName: "นายสมบัติ ใจตรง (พขร. แบคโฮ อ.ชุมแพ)", contactPhone: "084-790-1124", contactLineId: "sombat.cp" },
    { id: "PUMP-KK-PHUVIANG-01", name: "เครื่องสูบน้ำเคลื่อนที่ 8 นิ้ว (อ.ภูเวียง)", cat: "pump", kind: "เครื่องสูบน้ำ", ownerDist: "ภูเวียง", currDist: "ภูเวียง", borrowed: false, overdue: false, issueIdx: null, contactName: "นายอำนาจ คำดี (งานป้องกันฯ อ.ภูเวียง)", contactPhone: "085-641-2280", contactLineId: "amnaj.pv" },
    { id: "WT-KK-MANCHA-01", name: "รถบรรทุกน้ำ 6,000 ลิตร (อ.มัญจาคีรี)", cat: "vehicle", kind: "รถบรรทุกน้ำ", ownerDist: "มัญจาคีรี", currDist: "มัญจาคีรี", borrowed: false, overdue: false, issueIdx: null, contactName: "นายบุญส่ง แสนสุข (ผู้ดูแลรถน้ำ อ.มัญจาคีรี)", contactPhone: "089-572-1409", contactLineId: "boonsong.mc" },
  ];

  const yesterday = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);

  for (const eq of extraEquipment) {
    const od = findDist(eq.ownerDist);
    const cd = findDist(eq.currDist);
    const cs = findSub(cd.code, 0);
    const issueId = eq.issueIdx !== null ? (createdIssueIds[eq.issueIdx] ?? null) : null;

    await pool.query(
      `INSERT INTO resources (
        id, name, category, kind, spec, status,
        owner_level, owner_name, owner_contact_name, owner_contact_phone, owner_contact_line_id,
        owner_district_code, owner_subdistrict_code,
        current_district_code, current_subdistrict_code, current_location_label,
        is_borrowed, borrowed_by_org, borrowed_issue_id, borrowed_at, expected_return_at,
        latitude, longitude, notes, updated_by
      ) VALUES ($1,$2,$3,$4,'',$5,'amphoe',$6,$7,$8,$9,$10,NULL,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
      ON CONFLICT (id) DO NOTHING`,
      [
        eq.id,
        eq.name,
        eq.cat,
        eq.kind,
        eq.borrowed ? "borrowed" : "available",
        `ที่ทำการปกครองอำเภอ${od.name_th}`,
        eq.contactName,
        eq.contactPhone,
        eq.contactLineId,
        od.code,
        cd.code,
        eq.borrowed ? cs.code : null,
        eq.borrowed ? `${cs.name_th} อ.${cd.name_th}` : `อ.${cd.name_th}`,
        eq.borrowed,
        eq.borrowed ? `อบต.${cs.name_th.replace(/^ต\./, "")} อ.${cd.name_th}` : null,
        issueId,
        eq.borrowed ? new Date(Date.now() - 8 * 86400_000).toISOString() : null,
        eq.borrowed ? (eq.overdue ? yesterday : nextWeek) : null,
        cs.center_lat,
        cs.center_lng,
        eq.borrowed ? `ส่งช่วยพื้นที่ อ.${cd.name_th}` : "พร้อมสนับสนุนทุกพื้นที่",
        adminId,
      ],
    );
  }
}

async function repairDemoDataIntegrity(): Promise<void> {
  const dataDir = resolveDataDir();
  const equipmentPayload = JSON.parse(
    fs.readFileSync(path.join(dataDir, "equipment-register-demo.json"), "utf8"),
  ) as RawEquipmentRecord[];

  // 1. Restore real owners for imported v1 equipment (fixes scrambled DDPM6 / DOH-KK1 owners)
  // and remove non-drought fire/ladder trucks from drought register
  for (const e of equipmentPayload) {
    if (/กระเช้า|บันได|ดับเพลิง|กู้ภัย|เรือ/.test(`${e.kind} ${e.name}`)) {
      await pool.query("DELETE FROM resources WHERE id = $1", [e.id]);
      continue;
    }
    const trueOwner = e.owner?.trim() || "สำนักงาน ปภ. จังหวัดขอนแก่น";
    await pool.query(
      `UPDATE resources
       SET owner_level = 'province',
           owner_name = $1,
           owner_subdistrict_code = NULL
       WHERE id = $2`,
      [trueOwner, e.id],
    );
  }

  // 2. Fix contradictory Ban Non Chat pond volume (align with 7-day drought shortage)
  await pool.query(`
    UPDATE resources
    SET water_capacity_m3 = 1800,
        water_current_m3 = 120,
        water_percent = 7,
        spec = 'ความจุ 1,800 ลบ.ม. (ระดับน้ำต่ำกว่าท่อสูบ ใช้งานไม่ได้)',
        notes = 'น้ำเหลือก้นสระ ~120 ลบ.ม. ต่ำกว่าหัวท่อสูบและขุ่น ไม่สามารถผลิตประปาได้ ต้องใช้รถน้ำเสริม'
    WHERE id = 'WS-KK-401508-01'
  `);
  await pool.query(`
    UPDATE resources
    SET water_capacity_m3 = 12000, water_current_m3 = 9600, water_percent = 80
    WHERE id = 'WS-KK-BANPHAI-01' AND water_percent IS NULL
  `);

  // 3. Fix Ban Phai truck working inside its own Amphoe (in_use, NOT borrowed)
  await pool.query(`
    UPDATE resources
    SET status = 'in_use',
        is_borrowed = FALSE,
        borrowed_by_org = NULL,
        owner_subdistrict_code = NULL,
        notes = 'กำลังปฏิบัติงานในเขต อ.บ้านไผ่ (ช่วยเติมน้ำถังกลางบ้านหนองแวง หมู่ 3)'
    WHERE id = 'WT-KK-BANPHAI-01'
      AND owner_district_code = current_district_code
  `);

  // 4. Ensure realistic assignment history exists for every borrowed or active-mission resource
  const { rows: adminRows } = await pool.query(
    "SELECT id FROM users WHERE username = 'admin' LIMIT 1",
  );
  const adminId: number | null = adminRows[0]?.id ?? null;

  const { rows: activeRes } = await pool.query(`
    SELECT r.*
    FROM resources r
    WHERE (r.is_borrowed = TRUE OR (r.status = 'in_use' AND r.borrowed_issue_id IS NOT NULL))
      AND NOT EXISTS (
        SELECT 1 FROM resource_assignments ra WHERE ra.resource_id = r.id
      )
  `);

  for (const r of activeRes) {
    await pool.query(
      `INSERT INTO resource_assignments (
        resource_id, issue_id, action,
        from_district_code, from_subdistrict_code,
        to_district_code, to_subdistrict_code,
        borrowed_by_org, note, acted_by, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, COALESCE($11, NOW() - INTERVAL '2 days'))`,
      [
        r.id,
        r.borrowed_issue_id,
        r.is_borrowed ? "borrow" : "assign",
        r.owner_district_code,
        r.owner_subdistrict_code,
        r.current_district_code,
        r.current_subdistrict_code,
        r.borrowed_by_org,
        r.is_borrowed
          ? `[ประสานเจ้าของแล้ว] อนุมัติส่งช่วยพื้นที่ ${r.current_location_label} (ผู้รับ: ${r.borrowed_by_org || r.current_location_label})`
          : `ส่งลงพื้นที่ในเขตสังกัด ${r.current_location_label}`,
        adminId,
        r.borrowed_at,
      ],
    );
  }

  // 5. Ensure issue_updates timeline entries exist for in_progress and resolved issues
  const { rows: trackedIssues } = await pool.query(`
    SELECT di.id, di.status, di.verification_note, di.resolution_note
    FROM drought_issues di
    WHERE di.status IN ('in_progress', 'resolved')
      AND NOT EXISTS (SELECT 1 FROM issue_updates iu WHERE iu.issue_id = di.id)
  `);

  for (const iss of trackedIssues) {
    const note =
      iss.status === "resolved"
        ? iss.resolution_note || "แก้ไขสถานการณ์เรียบร้อยแล้ว"
        : iss.verification_note || "ยืนยันเหตุและส่งทรัพยากรเข้าช่วยเหลือแล้ว";
    await pool.query(
      `INSERT INTO issue_updates (issue_id, status, note, acted_by, created_at)
       VALUES ($1, $2, $3, $4, NOW() - INTERVAL '6 hours')`,
      [iss.id, iss.status, note, adminId],
    );
  }
}
