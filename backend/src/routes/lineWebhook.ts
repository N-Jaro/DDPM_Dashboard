import crypto from "crypto";
import { Router, type Request } from "express";
import { pool } from "../db/pool.js";

export const lineWebhookRouter = Router();

interface LineSession {
  step: "await_location" | "await_days" | "await_impact" | "await_confirm";
  districtCode?: string;
  districtName?: string;
  subdistrictCode?: string;
  subdistrictName?: string;
  villageName?: string;
  lat?: number;
  lng?: number;
  waterDays?: number;
  households?: number;
  people?: number;
  fragile?: number;
  phone?: string;
  lineId?: string;
  rawText?: string;
  updatedAt: number;
}

async function getSavedReporter(userId: string) {
  if (!userId) return null;
  const { rows } = await pool.query(
    `SELECT phone, line_id, default_district_code, default_subdistrict_code
     FROM line_reporters WHERE line_user_id = $1`,
    [userId],
  );
  return rows[0] || null;
}

async function saveReporterContact(params: {
  userId: string;
  displayName: string;
  phone: string;
  lineId: string;
  districtCode: string;
  subdistrictCode: string;
}) {
  if (!params.userId) return;
  await pool.query(
    `INSERT INTO line_reporters (line_user_id, display_name, phone, line_id, default_district_code, default_subdistrict_code, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,NOW())
     ON CONFLICT (line_user_id) DO UPDATE SET
       display_name = EXCLUDED.display_name,
       phone = CASE WHEN EXCLUDED.phone != '' THEN EXCLUDED.phone ELSE line_reporters.phone END,
       line_id = CASE WHEN EXCLUDED.line_id != '' THEN EXCLUDED.line_id ELSE line_reporters.line_id END,
       default_district_code = EXCLUDED.default_district_code,
       default_subdistrict_code = EXCLUDED.default_subdistrict_code,
       updated_at = NOW()`,
    [
      params.userId,
      params.displayName,
      params.phone,
      params.lineId,
      params.districtCode,
      params.subdistrictCode,
    ],
  );
}

interface RecentIssueRef {
  issueId: number;
  createdAt: number;
}

const sessions = new Map<string, LineSession>();
const recentIssuesByUser = new Map<string, RecentIssueRef>();

function getLineConfig() {
  return {
    channelSecret: (process.env.LINE_CHANNEL_SECRET || "").trim(),
    channelAccessToken: (process.env.LINE_CHANNEL_ACCESS_TOKEN || "").trim(),
    publicUrl: (
      process.env.PUBLIC_WEB_URL ||
      "https://iii-position-swaziland-during.trycloudflare.com"
    ).replace(/\/$/, ""),
  };
}

function verifySignature(
  rawBody: Buffer | undefined,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!secret) return true; // allow local test if secret unset
  if (!rawBody || !signature) return false;
  const hash = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");
  const a = Buffer.from(hash);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function replyLine(replyToken: string, messages: unknown[]) {
  const { channelAccessToken } = getLineConfig();
  if (!channelAccessToken || !replyToken) return;
  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${channelAccessToken}`,
    },
    body: JSON.stringify({ replyToken, messages }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    console.error("[line] reply failed:", res.status, txt);
  }
}

export async function pushLineText(toUserId: string | null | undefined, text: string) {
  // Free-tier guard: Push API is OFF by default so LINE OA stays ฿0/month forever.
  if (process.env.LINE_ENABLE_PUSH !== "true") return;
  const { channelAccessToken } = getLineConfig();
  if (!channelAccessToken || !toUserId) return;
  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${channelAccessToken}`,
      },
      body: JSON.stringify({
        to: toUserId,
        messages: [{ type: "text", text }],
      }),
    });
    if (!res.ok) {
      const err = await res.text().catch(() => "");
      console.error("[line] push failed:", res.status, err);
    }
  } catch (err) {
    console.error("[line] push error:", err);
  }
}

async function getLineDisplayName(userId: string): Promise<string> {
  const { channelAccessToken } = getLineConfig();
  if (!channelAccessToken || !userId) return "ผู้แจ้งผ่าน LINE";
  try {
    const res = await fetch(
      `https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`,
      { headers: { Authorization: `Bearer ${channelAccessToken}` } },
    );
    if (!res.ok) return "ผู้แจ้งผ่าน LINE";
    const data = (await res.json()) as { displayName?: string };
    return data.displayName ? `${data.displayName} (LINE)` : "ผู้แจ้งผ่าน LINE";
  } catch {
    return "ผู้แจ้งผ่าน LINE";
  }
}

async function fetchLineImageDataUrl(messageId: string): Promise<string | null> {
  const { channelAccessToken } = getLineConfig();
  if (!channelAccessToken) return null;
  try {
    const res = await fetch(
      `https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`,
      { headers: { Authorization: `Bearer ${channelAccessToken}` } },
    );
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "image/jpeg";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 3_500_000) return null;
    return `data:${contentType};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

async function matchSubdistrictFromText(text: string) {
  const { rows: subs } = await pool.query(`
    SELECT s.code, s.name_th, s.center_lat, s.center_lng,
           d.code AS district_code, d.name_th AS district_name
    FROM subdistricts s
    JOIN districts d ON d.code = s.district_code
  `);

  // Try matching subdistrict name first (longest match wins)
  const clean = text.replace(/\s+/g, " ");
  let bestSub: (typeof subs)[number] | null = null;
  for (const s of subs) {
    const bareSub = s.name_th.replace(/^ต\./, "");
    if (bareSub.length >= 2 && clean.includes(bareSub)) {
      if (!bestSub || bareSub.length > bestSub.name_th.length) {
        // Prefer match whose district also appears in text
        if (clean.includes(s.district_name) || !bestSub) {
          bestSub = s;
        }
      }
    }
  }
  if (bestSub) return bestSub;

  // Fallback: match district name
  for (const s of subs) {
    if (s.district_name.length >= 2 && clean.includes(s.district_name)) {
      return s;
    }
  }
  return null;
}

async function matchNearestSubdistrict(lat: number, lng: number) {
  const { rows } = await pool.query(
    `SELECT s.code, s.name_th, s.center_lat, s.center_lng,
            d.code AS district_code, d.name_th AS district_name
     FROM subdistricts s
     JOIN districts d ON d.code = s.district_code
     ORDER BY ((s.center_lat - $1)*(s.center_lat - $1) + (s.center_lng - $2)*(s.center_lng - $2)) ASC
     LIMIT 1`,
    [lat, lng],
  );
  return rows[0] || null;
}

function extractNumbers(text: string) {
  const daysMatch = text.match(/(?:เหลือ|อีก|หมดใน|น้ำ(?:ใช้ได้)?)\s*(\d{1,3})\s*วัน|(\d{1,3})\s*วัน/);
  const hhMatch = text.match(/(\d{1,5})\s*(?:ครัวเรือน|คร\.|หลังคา(?:เรือน)?)/);
  const pplMatch = text.match(/(\d{1,6})\s*(?:คน|ราย|ประชากร)(?!\s*(?:แก่|ชรา|ติดเตียง|พิการ))/);
  const fragileMatch = text.match(
    /(?:เปราะบาง|ผู้สูงอายุ|ผู้ป่วยติดเตียง|คนแก่ติดเตียง|ติดเตียง|คนแก่)\s*(\d{1,4})|(\d{1,4})\s*(?:เปราะบาง|ผู้ป่วยติดเตียง|ติดเตียง)/,
  );
  const phoneMatch = text.match(/0\d{1,2}[-\s]?\d{3}[-\s]?\d{3,4}/);
  const lineIdMatch = text.match(/(?:ไลน์|line(?:\s*id)?)\s*[:：]?\s*@?([a-zA-Z0-9._-]{3,32})/i);
  const villageMatch = text.match(/(?:บ้าน|บ\.)\S+(?:\s*(?:หมู่|ม\.?)\s*\d+)?/);

  return {
    days: daysMatch ? Number(daysMatch[1] || daysMatch[2]) : null,
    households: hhMatch ? Number(hhMatch[1]) : null,
    people: pplMatch ? Number(pplMatch[1]) : null,
    fragile: fragileMatch ? Number(fragileMatch[1] || fragileMatch[2]) : null,
    phone: phoneMatch ? phoneMatch[0].replace(/[-\s]+/g, "") : "",
    lineId: lineIdMatch ? lineIdMatch[1].trim() : "",
    village: villageMatch ? villageMatch[0].trim() : "",
  };
}

function buildPreviewConfirmFlex(s: LineSession) {
  return {
    type: "flex",
    altText: "ตรวจสอบข้อมูลก่อนยืนยันส่งแจ้งเหตุ",
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#0F2942",
        contents: [
          {
            type: "text",
            text: "ตรวจสอบข้อมูลก่อนส่งแจ้งเหตุ",
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
          },
          {
            type: "text",
            text: "หากถูกต้อง กดปุ่ม \"ยืนยันส่งแจ้งเหตุ\" ด้านล่าง",
            color: "#FCD34D",
            size: "xs",
            margin: "xs",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "xs",
        contents: [
          {
            type: "text",
            text: `📍 ${s.villageName ? `${s.villageName} · ` : ""}${s.subdistrictName} อ.${s.districtName}`,
            weight: "bold",
            size: "sm",
            wrap: true,
          },
          {
            type: "text",
            text: `💧 น้ำคงเหลือ: ${s.waterDays ?? 0} วัน`,
            size: "sm",
            weight: "bold",
            color: (s.waterDays ?? 0) < 7 ? "#DC2626" : "#D97706",
          },
          {
            type: "text",
            text: `👥 ${s.households ?? 0} ครัวเรือน · ${s.people ?? 0} คน · เปราะบาง ${s.fragile ?? 0} คน`,
            size: "xs",
            color: "#334155",
            wrap: true,
          },
          {
            type: "text",
            text: `📞 ${s.phone || "(ยังไม่ระบุเบอร์)"}${s.lineId ? ` · LINE: ${s.lineId}` : ""}`,
            size: "xs",
            color: "#059669",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "horizontal",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#059669",
            action: {
              type: "message",
              label: "✅ ยืนยันส่ง",
              text: "ยืนยันส่งแจ้งเหตุ",
            },
          },
          {
            type: "button",
            style: "secondary",
            action: {
              type: "message",
              label: "❌ ยกเลิก",
              text: "ยกเลิก",
            },
          },
        ],
      },
    },
  };
}

function parseStep3Impact(text: string) {
  const labeled = extractNumbers(text);
  let remaining = text;

  // 1. Extract & strip Thai phone number first so digits don't collide with counts
  let phone = labeled.phone;
  const phoneRegex = /(?:^|[\s,])(0\d{1,2}[-\s]?\d{3}[-\s]?\d{3,4})(?=$|[\s,])/;
  const pMatch = remaining.match(phoneRegex);
  if (pMatch) {
    phone = pMatch[1].replace(/[-\s]+/g, "");
    remaining = remaining.replace(pMatch[0], " ");
  }

  // 2. Extract LINE ID (labeled first, else any alphanumeric token containing at least one Latin letter)
  let lineId = labeled.lineId;
  if (!lineId) {
    const tokens = remaining.split(/[\s,]+/).filter(Boolean);
    for (const tok of tokens) {
      const cleaned = tok.replace(/^@/, "");
      if (/[a-zA-Z]/.test(cleaned) && /^[a-zA-Z0-9._-]{3,32}$/.test(cleaned)) {
        lineId = cleaned;
        remaining = remaining.replace(tok, " ");
        break;
      }
    }
  }

  // 3. Extract unlabeled positional integers: [households, people, fragile]
  const bareNums = (remaining.match(/\b\d{1,6}\b/g) || []).map((s) =>
    Number(s),
  );
  const households = labeled.households ?? bareNums[0] ?? 0;
  const people = labeled.people ?? bareNums[1] ?? 0;
  const fragile = labeled.fragile ?? bareNums[2] ?? 0;

  return { households, people, fragile, phone, lineId };
}

function buildQuickMenu() {
  return {
    items: [
      {
        type: "action",
        action: {
          type: "message",
          label: "🚨 แจ้งปัญหาภัยแล้ง",
          text: "แจ้งปัญหาภัยแล้ง",
        },
      },
      {
        type: "action",
        action: {
          type: "message",
          label: "📋 เช็คสถานะเรื่องของฉัน",
          text: "เช็คสถานะเรื่องของฉัน",
        },
      },
      {
        type: "action",
        action: {
          type: "message",
          label: "📊 สรุปสถานการณ์วันนี้",
          text: "สรุปสถานการณ์วันนี้",
        },
      },
      {
        type: "action",
        action: {
          type: "message",
          label: "🗺️ เปิดแผนที่ระบบ",
          text: "เปิดแผนที่",
        },
      },
    ],
  };
}

async function buildMyIssuesReply(userId: string) {
  const { publicUrl } = getLineConfig();
  const { rows } = await pool.query(
    `SELECT i.id, i.title, i.village_name, i.water_days_remaining,
            i.status, i.verification_status,
            d.name_th AS district_name, s.name_th AS subdistrict_name,
            COALESCE(
              (SELECT string_agg(r.name, ', ') FROM resources r WHERE r.borrowed_issue_id = i.id),
              ''
            ) AS assigned_names
     FROM drought_issues i
     JOIN districts d ON d.code = i.district_code
     JOIN subdistricts s ON s.code = i.subdistrict_code
     WHERE i.reporter_line_user_id = $1
     ORDER BY i.created_at DESC
     LIMIT 5`,
    [userId],
  );

  if (rows.length === 0) {
    return {
      type: "text",
      text: "ยังไม่มีรายการแจ้งเหตุจากบัญชี LINE ของท่านครับ กด \"แจ้งปัญหาภัยแล้ง\" ด้านล่างเพื่อเริ่มแจ้งเหตุได้เลยครับ",
      quickReply: buildQuickMenu(),
    };
  }

  const vLabel: Record<string, string> = {
    pending: "⏳ รอโทรยืนยัน",
    verified: "✅ ยืนยันแล้ว",
    rejected: "❌ แจ้งซ้ำ/ยกเลิก",
  };
  const sLabel: Record<string, string> = {
    open: "รอช่วยเหลือ",
    in_progress: "กำลังช่วยเหลือ",
    resolved: "แก้ไขเรียบร้อย",
  };

  const lines = rows.map((r) => {
    const loc = `${r.village_name ? `${r.village_name} ` : ""}${r.subdistrict_name} อ.${r.district_name}`;
    const v = vLabel[r.verification_status] || "⏳ รอตรวจ";
    const s = sLabel[r.status] || r.status;
    const resLine = r.assigned_names ? `\n   🚒 ช่วยเหลือ: ${r.assigned_names}` : "";
    return `#${r.id} ${loc}\n   ${v} · ${s} (น้ำเหลือ ${r.water_days_remaining} วัน)${resLine}`;
  });

  return {
    type: "text",
    text: `📋 สถานะเรื่องแจ้งเหตุล่าสุดของท่าน (${rows.length} รายการ):\n\n${lines.join("\n\n")}\n\n🔗 ดูแผนที่: ${publicUrl}/issues`,
    quickReply: buildQuickMenu(),
  };
}

async function buildDailySummaryFlex() {
  const { publicUrl } = getLineConfig();
  const [{ rows: iRows }, { rows: rRows }] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status != 'resolved' AND verification_status = 'verified')::int AS verified_active,
        COUNT(*) FILTER (WHERE status != 'resolved' AND verification_status = 'pending')::int AS pending_verify,
        COUNT(*) FILTER (WHERE status != 'resolved' AND verification_status = 'verified' AND water_days_remaining < 7)::int AS verified_critical,
        COALESCE(SUM(affected_people) FILTER (WHERE status != 'resolved' AND verification_status = 'verified'), 0)::int AS verified_people,
        COALESCE(SUM(fragile_population) FILTER (WHERE status != 'resolved' AND verification_status = 'verified'), 0)::int AS verified_fragile
      FROM drought_issues
    `),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE category != 'water_source' AND status = 'available')::int AS avail,
        COUNT(*) FILTER (WHERE category != 'water_source')::int AS total
      FROM resources
    `),
  ]);

  const s = iRows[0];
  const r = rRows[0];

  return {
    type: "flex",
    altText: "สรุปสถานการณ์ภัยแล้ง ปภ.ขอนแก่น",
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#0F2942",
        contents: [
          {
            type: "text",
            text: "ปภ. จังหวัดขอนแก่น",
            color: "#FCD34D",
            size: "xs",
            weight: "bold",
          },
          {
            type: "text",
            text: "สรุปสถานการณ์ภัยแล้งวันนี้",
            color: "#FFFFFF",
            size: "lg",
            weight: "bold",
            margin: "xs",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "text",
            text: `✅ ยืนยันเหตุแล้ว: ${s.verified_active} จุด (วิกฤต <7 วัน: ${s.verified_critical})`,
            size: "sm",
            weight: "bold",
            color: "#0F172A",
            wrap: true,
          },
          {
            type: "text",
            text: `⏳ รอโทรตรวจสอบเพิ่มเติม: ${s.pending_verify} จุด`,
            size: "sm",
            color: "#B45309",
            wrap: true,
          },
          {
            type: "text",
            text: `👥 ผู้ได้รับผลกระทบ (ยืนยันแล้ว): ${Number(s.verified_people).toLocaleString()} คน (เปราะบาง ${s.verified_fragile} คน)`,
            size: "sm",
            color: "#334155",
            wrap: true,
          },
          {
            type: "text",
            text: `🚒 เครื่องจักร/รถน้ำพร้อมใช้: ${r.avail} / ${r.total} รายการ`,
            size: "sm",
            color: "#047857",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#0F2942",
            action: {
              type: "uri",
              label: "เปิดแผนที่และสั่งการ",
              uri: `${publicUrl}/`,
            },
          },
          {
            type: "button",
            style: "secondary",
            action: {
              type: "message",
              label: "แจ้งปัญหาภัยแล้งใหม่",
              text: "แจ้งปัญหาภัยแล้ง",
            },
          },
        ],
      },
    },
  };
}

async function createIssueFromLine(params: {
  userId: string;
  districtCode: string;
  districtName: string;
  subdistrictCode: string;
  subdistrictName: string;
  villageName: string;
  lat: number;
  lng: number;
  waterDays: number;
  households: number;
  people: number;
  fragile: number;
  phone: string;
  lineId?: string;
  rawText: string;
}) {
  const reporterName = await getLineDisplayName(params.userId);
  const severity =
    params.waterDays < 7
      ? "critical"
      : params.waterDays <= 15
        ? "urgent"
        : "watch";
  const title = `แจ้งภัยแล้งทาง LINE — ${params.villageName || params.subdistrictName}`;

  const { rows } = await pool.query(
    `INSERT INTO drought_issues (
      title, description, district_code, subdistrict_code, village_name,
      water_days_remaining, affected_households, affected_people, fragile_population,
      severity, status, verification_status, source_channel, reporter_line_user_id, reporter_line_id,
      latitude, longitude, reporter_name, reporter_phone
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'open','pending','line',$11,$12,$13,$14,$15,$16)
    RETURNING id`,
    [
      title,
      params.rawText,
      params.districtCode,
      params.subdistrictCode,
      params.villageName,
      params.waterDays,
      params.households,
      params.people,
      params.fragile,
      severity,
      params.userId || null,
      params.lineId || "",
      params.lat,
      params.lng,
      reporterName,
      params.phone,
    ],
  );

  const issueId = rows[0].id as number;
  await pool.query(
    `INSERT INTO issue_updates (issue_id, status, note)
     VALUES ($1, 'open', $2)`,
    [
      issueId,
      `รับแจ้งเหตุผ่าน LINE OA (${reporterName}): น้ำเหลือ ${params.waterDays} วัน, ${params.households} ครัวเรือน, ${params.people} คน, เปราะบาง ${params.fragile}`,
    ],
  );

  recentIssuesByUser.set(params.userId, { issueId, createdAt: Date.now() });
  await saveReporterContact({
    userId: params.userId,
    displayName: reporterName,
    phone: params.phone,
    lineId: params.lineId || "",
    districtCode: params.districtCode,
    subdistrictCode: params.subdistrictCode,
  });
  const { publicUrl } = getLineConfig();

  return {
    type: "flex",
    altText: `รับแจ้งเหตุภัยแล้ง #${issueId} เรียบร้อยแล้ว`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#059669",
        contents: [
          {
            type: "text",
            text: `รับแจ้งเหตุเรียบร้อย (#${issueId})`,
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
          },
          {
            type: "text",
            text: "สถานะ: รอเจ้าหน้าที่ ปภ. โทรตรวจสอบยืนยัน",
            color: "#D1FAE5",
            size: "xs",
            margin: "xs",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "xs",
        contents: [
          {
            type: "text",
            text: `📍 ${params.villageName ? `${params.villageName} · ` : ""}${params.subdistrictName} อ.${params.districtName}`,
            weight: "bold",
            size: "sm",
            wrap: true,
          },
          {
            type: "text",
            text: `💧 น้ำคงเหลือ: ${params.waterDays} วัน`,
            size: "sm",
            color: params.waterDays < 7 ? "#DC2626" : "#D97706",
            weight: "bold",
          },
          {
            type: "text",
            text: `👥 ${params.households} ครัวเรือน · ${params.people} คน · เปราะบาง ${params.fragile} คน`,
            size: "xs",
            color: "#475569",
            wrap: true,
          },
          ...(params.phone || params.lineId
            ? [
                {
                  type: "text",
                  text: `📞 ${params.phone || "-"}${params.lineId ? ` · LINE: ${params.lineId}` : ""}`,
                  size: "xs",
                  color: "#059669",
                  wrap: true,
                },
              ]
            : []),
          {
            type: "text",
            text: "📸 สามารถส่งรูปถ่ายหน้างานต่อในแชทนี้ได้ทันที ระบบจะแนบเข้าเรื่องนี้ให้อัตโนมัติ",
            size: "xs",
            color: "#0F2942",
            margin: "md",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#0F2942",
            action: {
              type: "uri",
              label: "ดูจุดแจ้งเหตุบนแผนที่",
              uri: `${publicUrl}/issues?tab=pending_verify`,
            },
          },
        ],
      },
    },
  };
}

lineWebhookRouter.post("/", async (req: Request & { rawBody?: Buffer }, res) => {
  const { channelSecret, publicUrl } = getLineConfig();
  const signature = req.headers["x-line-signature"] as string | undefined;

  if (!verifySignature(req.rawBody, signature, channelSecret)) {
    res.status(401).json({ error: "Invalid LINE signature" });
    return;
  }

  // Acknowledge immediately to satisfy LINE's fast-response requirement
  res.status(200).json({ ok: true });

  const events = Array.isArray(req.body?.events) ? req.body.events : [];
  for (const ev of events) {
    try {
      const replyToken = ev.replyToken as string | undefined;
      const userId = (ev.source?.userId as string | undefined) || "";
      if (!replyToken) continue;

      if (ev.type === "follow") {
        await replyLine(replyToken, [
          {
            type: "text",
            text: "ยินดีต้อนรับสู่ระบบแจ้งเหตุภัยแล้ง ปภ. จังหวัดขอนแก่น 💧\nเลือกเมนูด้านล่างเพื่อแจ้งปัญหาภัยแล้งหรือดูสถานการณ์วันนี้ได้เลยครับ",
            quickReply: buildQuickMenu(),
          },
        ]);
        continue;
      }

      if (ev.type !== "message") continue;

      const msg = ev.message;

      // 1. Photo attachment to recent LINE report
      if (msg.type === "image") {
        const recent = recentIssuesByUser.get(userId);
        if (recent && Date.now() - recent.createdAt < 10 * 60_000) {
          const dataUrl = await fetchLineImageDataUrl(msg.id);
          if (dataUrl) {
            await pool.query(
              "UPDATE drought_issues SET photo_data = $1, updated_at = NOW() WHERE id = $2",
              [dataUrl, recent.issueId],
            );
            await replyLine(replyToken, [
              {
                type: "text",
                text: `📸 แนบภาพถ่ายเข้าเรื่องแจ้งเหตุ #${recent.issueId} เรียบร้อยแล้วครับ`,
                quickReply: buildQuickMenu(),
              },
            ]);
            continue;
          }
        }
        await replyLine(replyToken, [
          {
            type: "text",
            text: "ได้รับภาพถ่ายแล้วครับ หากต้องการแจ้งเหตุภัยแล้ง กดปุ่ม \"แจ้งปัญหาภัยแล้ง\" ด้านล่างก่อนแล้วค่อยส่งรูปแนบได้เลยครับ",
            quickReply: buildQuickMenu(),
          },
        ]);
        continue;
      }

      // 2. GPS Location message
      if (msg.type === "location") {
        const lat = Number(msg.latitude);
        const lng = Number(msg.longitude);
        const nearest = await matchNearestSubdistrict(lat, lng);
        if (!nearest) {
          await replyLine(replyToken, [
            {
              type: "text",
              text: "ไม่พบพิกัดในเขตจังหวัดขอนแก่น กรุณาพิมพ์ชื่อหมู่บ้าน ตำบล อำเภอครับ",
            },
          ]);
          continue;
        }
        sessions.set(userId, {
          step: "await_days",
          districtCode: nearest.district_code,
          districtName: nearest.district_name,
          subdistrictCode: nearest.code,
          subdistrictName: nearest.name_th,
          villageName: msg.title || msg.address?.slice(0, 40) || "",
          lat,
          lng,
          updatedAt: Date.now(),
        });
        await replyLine(replyToken, [
          {
            type: "text",
            text: `📍 รับพิกัดแล้ว: ${nearest.name_th} อ.${nearest.district_name}\n\n💧 ขั้นตอน 2/3: น้ำคงเหลือใช้ได้อีกกี่วันครับ?`,
            quickReply: {
              items: [2, 5, 7, 14].map((d) => ({
                type: "action",
                action: { type: "message", label: `${d} วัน`, text: `${d} วัน` },
              })),
            },
          },
        ]);
        continue;
      }

      if (msg.type !== "text") continue;
      const text = String(msg.text || "").trim();

      // Cancel active session
      if (text === "ยกเลิก" || text === "❌ ยกเลิก") {
        sessions.delete(userId);
        await replyLine(replyToken, [
          {
            type: "text",
            text: "ยกเลิกรายการแล้วครับ เลือกเมนูด้านล่างได้ตลอดเวลา",
            quickReply: buildQuickMenu(),
          },
        ]);
        continue;
      }

      // Session Lock Guard: require finishing or cancelling current task before starting a new menu action
      const activeSession = sessions.get(userId);
      const hasActiveSession = Boolean(
        activeSession && Date.now() - activeSession.updatedAt < 15 * 60_000,
      );
      if (activeSession && !hasActiveSession) {
        sessions.delete(userId);
      }

      const isMenuTrigger =
        text === "แจ้งปัญหาภัยแล้ง" ||
        text === "แจ้งแล้ง" ||
        text === "แจ้งเหตุ" ||
        text.includes("สรุปสถานการณ์") ||
        text === "สรุป" ||
        text.includes("เช็คสถานะ") ||
        text.includes("สถานะเรื่อง") ||
        text.includes("เปิดแผนที่");

      if (hasActiveSession && activeSession) {
        const stepLabel =
          activeSession.step === "await_location"
            ? "ขั้นตอน 1/3: ระบุหมู่บ้าน ตำบล อำเภอ"
            : activeSession.step === "await_days"
              ? "ขั้นตอน 2/3: ระบุจำนวนวันน้ำคงเหลือ"
              : "ขั้นตอน 3/3: ระบุจำนวนครัวเรือน คน เปราะบาง และเบอร์โทร";

        if (text === "ทำรายการต่อ") {
          const promptText =
            activeSession.step === "await_location"
              ? "📍 ขั้นตอน 1/3: พิมพ์ชื่อหมู่บ้าน ตำบล อำเภอ (เช่น บ้านหนองแวง ต.ป่าปอ อ.บ้านไผ่) หรือกด + → ตำแหน่งที่ตั้งครับ"
              : activeSession.step === "await_days"
                ? "💧 ขั้นตอน 2/3: น้ำคงเหลือใช้ได้อีกกี่วันครับ?"
                : "👥 ขั้นตอน 3/3: พิมพ์จำนวนครัวเรือน คน กลุ่มเปราะบาง และเบอร์โทรติดต่อ (เช่น 80 ครัวเรือน 230 คน เปราะบาง 10 โทร 0891234567)";
          await replyLine(replyToken, [
            {
              type: "text",
              text: promptText,
              quickReply:
                activeSession.step === "await_days"
                  ? {
                      items: [
                        ...[2, 5, 7, 14].map((d) => ({
                          type: "action",
                          action: {
                            type: "message",
                            label: `${d} วัน`,
                            text: `${d} วัน`,
                          },
                        })),
                        {
                          type: "action",
                          action: { type: "message", label: "❌ ยกเลิก", text: "ยกเลิก" },
                        },
                      ],
                    }
                  : {
                      items: [
                        {
                          type: "action",
                          action: { type: "message", label: "❌ ยกเลิก", text: "ยกเลิก" },
                        },
                      ],
                    },
            },
          ]);
          continue;
        }

        if (isMenuTrigger) {
          await replyLine(replyToken, [
            {
              type: "text",
              text: `⚠️ ท่านกำลังทำรายการแจ้งเหตุค้างอยู่ (${stepLabel})\n\nกรุณาทำรายการนี้ให้เสร็จก่อน หรือกด "❌ ยกเลิก" เพื่อเริ่มรายการใหม่ครับ`,
              quickReply: {
                items: [
                  {
                    type: "action",
                    action: {
                      type: "message",
                      label: "▶️ ทำรายการต่อ",
                      text: "ทำรายการต่อ",
                    },
                  },
                  {
                    type: "action",
                    action: {
                      type: "message",
                      label: "❌ ยกเลิกและเริ่มใหม่",
                      text: "ยกเลิก",
                    },
                  },
                ],
              },
            },
          ]);
          continue;
        }
      }

      // Summary request
      if (text.includes("สรุปสถานการณ์") || text === "สรุป") {
        const flex = await buildDailySummaryFlex();
        await replyLine(replyToken, [flex]);
        continue;
      }

      // Free Reply-based status check (0 push quota!)
      if (text.includes("เช็คสถานะ") || text.includes("สถานะเรื่อง")) {
        const statusMsg = await buildMyIssuesReply(userId);
        await replyLine(replyToken, [statusMsg]);
        continue;
      }

      // Open map request
      if (text.includes("เปิดแผนที่")) {
        await replyLine(replyToken, [
          {
            type: "text",
            text: `🗺️ เปิดแผนที่สถานการณ์ภัยแล้ง ปภ.ขอนแก่น:\n${publicUrl}/\n\n📱 โหมดเจ้าหน้าที่มือถือ:\n${publicUrl}/mobile`,
            quickReply: buildQuickMenu(),
          },
        ]);
        continue;
      }

      // Confirm pending preview draft -> actually save to DB
      if (
        (text === "ยืนยันส่งแจ้งเหตุ" || text === "✅ ยืนยันส่ง") &&
        hasActiveSession &&
        activeSession &&
        activeSession.step === "await_confirm"
      ) {
        sessions.delete(userId);
        const flex = await createIssueFromLine({
          userId,
          districtCode: activeSession.districtCode!,
          districtName: activeSession.districtName!,
          subdistrictCode: activeSession.subdistrictCode!,
          subdistrictName: activeSession.subdistrictName!,
          villageName: activeSession.villageName || "",
          lat: activeSession.lat ?? 16.4419,
          lng: activeSession.lng ?? 102.836,
          waterDays: activeSession.waterDays ?? 5,
          households: activeSession.households ?? 0,
          people: activeSession.people ?? 0,
          fragile: activeSession.fragile ?? 0,
          phone: activeSession.phone || "",
          lineId: activeSession.lineId || "",
          rawText: activeSession.rawText || "",
        });
        await replyLine(replyToken, [flex]);
        continue;
      }

      // Smart free-text / voice-to-text drought report (any natural Thai message with a Khon Kaen subdistrict + days)
      if (!hasActiveSession && text.length > 10) {
        const matched = await matchSubdistrictFromText(text);
        const nums = extractNumbers(text);
        if (matched && nums.days !== null) {
          const saved = await getSavedReporter(userId);
          const draft: LineSession = {
            step: "await_confirm",
            districtCode: matched.district_code,
            districtName: matched.district_name,
            subdistrictCode: matched.code,
            subdistrictName: matched.name_th,
            villageName: nums.village,
            lat: matched.center_lat,
            lng: matched.center_lng,
            waterDays: nums.days,
            households: nums.households ?? 0,
            people: nums.people ?? 0,
            fragile: nums.fragile ?? 0,
            phone: nums.phone || saved?.phone || "",
            lineId: nums.lineId || saved?.line_id || "",
            rawText: text,
            updatedAt: Date.now(),
          };
          sessions.set(userId, draft);
          await replyLine(replyToken, [buildPreviewConfirmFlex(draft)]);
          continue;
        }
      }

      // Start guided 3-step report
      if (
        text === "แจ้งปัญหาภัยแล้ง" ||
        text === "แจ้งแล้ง" ||
        text === "แจ้งเหตุ"
      ) {
        sessions.set(userId, { step: "await_location", updatedAt: Date.now() });
        await replyLine(replyToken, [
          {
            type: "text",
            text: "📍 ขั้นตอน 1/3: พิมพ์ชื่อหมู่บ้าน ตำบล อำเภอ\n(เช่น บ้านหนองแวง ต.ป่าปอ อ.บ้านไผ่)\n\nหรือกดปุ่ม + ด้านล่างซ้าย → ตำแหน่งที่ตั้ง เพื่อส่งพิกัด GPS ได้เลยครับ",
            quickReply: {
              items: [
                {
                  type: "action",
                  action: {
                    type: "message",
                    label: "ต.ดงเค็ง อ.หนองสองห้อง",
                    text: "บ้านโนนชาด ต.ดงเค็ง อ.หนองสองห้อง",
                  },
                },
                {
                  type: "action",
                  action: {
                    type: "message",
                    label: "ต.ป่าปอ อ.บ้านไผ่",
                    text: "บ้านหนองแวง ต.ป่าปอ อ.บ้านไผ่",
                  },
                },
                {
                  type: "action",
                  action: { type: "message", label: "ยกเลิก", text: "ยกเลิก" },
                },
              ],
            },
          },
        ]);
        continue;
      }

      // Handle guided session steps
      const session = sessions.get(userId);
      if (session && Date.now() - session.updatedAt < 15 * 60_000) {
        if (session.step === "await_location") {
          const matched = await matchSubdistrictFromText(text);
          if (!matched) {
            await replyLine(replyToken, [
              {
                type: "text",
                text: "ยังไม่พบชื่อตำบล/อำเภอใน จ.ขอนแก่น กรุณาระบุชื่อตำบลหรืออำเภอ (เช่น ต.ดงเค็ง อ.หนองสองห้อง) หรือกดปุ่ม + → ตำแหน่งที่ตั้ง เพื่อส่ง GPS ครับ",
                quickReply: {
                  items: [
                    {
                      type: "action",
                      action: { type: "message", label: "ยกเลิก", text: "ยกเลิก" },
                    },
                  ],
                },
              },
            ]);
            continue;
          }
          const nums = extractNumbers(text);
          session.districtCode = matched.district_code;
          session.districtName = matched.district_name;
          session.subdistrictCode = matched.code;
          session.subdistrictName = matched.name_th;
          session.villageName = nums.village || text.slice(0, 40);
          session.lat = matched.center_lat;
          session.lng = matched.center_lng;
          session.step = "await_days";
          session.updatedAt = Date.now();
          await replyLine(replyToken, [
            {
              type: "text",
              text: `✅ พื้นที่: ${session.villageName} · ${matched.name_th} อ.${matched.district_name}\n\n💧 ขั้นตอน 2/3: น้ำคงเหลือใช้ได้อีกกี่วันครับ?`,
              quickReply: {
                items: [
                  ...[2, 5, 7, 14].map((d) => ({
                    type: "action",
                    action: { type: "message", label: `${d} วัน`, text: `${d} วัน` },
                  })),
                  {
                    type: "action",
                    action: { type: "message", label: "❌ ยกเลิก", text: "ยกเลิก" },
                  },
                ],
              },
            },
          ]);
          continue;
        }

        if (session.step === "await_days") {
          const n = parseInt(text.replace(/\D/g, ""), 10);
          if (Number.isNaN(n)) {
            await replyLine(replyToken, [
              {
                type: "text",
                text: "กรุณาพิมพ์จำนวนวันเป็นตัวเลข เช่น 5 หรือกดปุ่มด้านล่างครับ",
              },
            ]);
            continue;
          }
          session.waterDays = Math.max(0, Math.min(365, n));
          session.step = "await_impact";
          session.updatedAt = Date.now();
          const saved = await getSavedReporter(userId);
          const savedHint =
            saved && (saved.phone || saved.line_id)
              ? `\n\n✅ ระบบจำข้อมูลติดต่อเดิมไว้แล้ว (${saved.phone || "-"}${saved.line_id ? ` / LINE: ${saved.line_id}` : ""}) — พิมพ์แค่ ครัวเรือน คน เปราะบาง ได้เลยครับ`
              : "\n\nตัวอย่าง: 50 134 13 0891234567 somchai_kk";
          await replyLine(replyToken, [
            {
              type: "text",
              text: `💧 น้ำเหลือ ${session.waterDays} วัน\n\n👥 ขั้นตอน 3/3: พิมพ์ ครัวเรือน คน เปราะบาง เบอร์โทร LINE ID (เว้นวรรคได้เลย)${savedHint}`,
              quickReply: {
                items: [
                  {
                    type: "action",
                    action: { type: "message", label: "❌ ยกเลิก", text: "ยกเลิก" },
                  },
                ],
              },
            },
          ]);
          continue;
        }

        if (session.step === "await_impact") {
          const parsed = parseStep3Impact(text);
          const saved = await getSavedReporter(userId);
          session.households = parsed.households;
          session.people = parsed.people;
          session.fragile = parsed.fragile;
          session.phone = parsed.phone || saved?.phone || "";
          session.lineId = parsed.lineId || saved?.line_id || "";
          session.rawText = text;
          session.step = "await_confirm";
          session.updatedAt = Date.now();
          await replyLine(replyToken, [buildPreviewConfirmFlex(session)]);
          continue;
        }
      }

      // Default help menu
      await replyLine(replyToken, [
        {
          type: "text",
          text: "ศูนย์บริหารจัดการภัยแล้ง ปภ.ขอนแก่น 💧\nเลือกเมนูด้านล่างเพื่อแจ้งเหตุหรือดูสรุปสถานการณ์ได้เลยครับ",
          quickReply: buildQuickMenu(),
        },
      ]);
    } catch (err) {
      console.error("[line] event handling error:", err);
    }
  }
});
