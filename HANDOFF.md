# Hand-Off Note — DDPM Khon Kaen Drought Monitoring & Resource Management Platform (v2)

**Repo:** `c:\github\DDPM_Dashboard`  
**Git Branch:** `v2-drought-platform` (latest commit `8315d8d`, clean working tree)  
**Target Users:** Non-tech-savvy local government officers (ปภ.จังหวัดขอนแก่น, อำเภอ, อบต./เทศบาล, ผู้บริหารจังหวัด) — UX must stay simple, clear, low-fatigue, and mobile-friendly.

---

## 1. Remote Server & Deployment (IMPORTANT)
- **Server:** `10.198.110.47` (Ubuntu 24.04, Docker + Compose v5)
- **SSH Alias (passwordless key already configured in `C:\Users\b_nj1\.ssh\config`):**
  - `ssh -o BatchMode=yes ddpm-server "<command>"`
  - `scp -o BatchMode=yes <local_path> ddpm-server:~/ddpm-dashboard/<remote_path>`
- **Project Directory on Server:** `~/ddpm-dashboard`
- **DO NOT TOUCH:** Existing site `~/water-dashboard` (`water_dashboard_web` on port `80`) runs on the same server. Keep our Compose project completely isolated (`ddpm-drought-v2`, network `ddpm-drought-v2_ddpm_v2_net`, port `8080`).
- **Auto-Deploy Rule:** The user requested automatic deployment after edits. Local Windows machine does NOT have `node_modules`; TypeScript & Vite builds run inside Docker on `ddpm-server`. Always use clean literal `scp` + `ssh` commands (with `BypassSandbox: true`, avoiding `$var` or `$(...)`):
  ```powershell
  scp -o BatchMode=yes <file> ddpm-server:~/ddpm-dashboard/<file>
  ssh -o BatchMode=yes ddpm-server "cd ~/ddpm-dashboard && docker compose up -d --build ddpm_v2_api ddpm_v2_web"
  ```

---

## 2. Running Containers & Live URLs
- `ddpm_v2_db` — PostGIS 16 (`ddpm_v2_pgdata` volume, internal `:5432`)
- `ddpm_v2_api` — Node 22 + Express + TypeScript (internal `:4001`, healthcheck `http://127.0.0.1:4001/api/health`)
- `ddpm_v2_web` — Nginx 1.27 + Vite build + `/api/` reverse proxy (host `:8080`)
- `ddpm_v2_tunnel` — `cloudflare/cloudflared:latest` Quick Tunnel pointing to `http://ddpm_v2_web:80`
- **Live URLs:**
  - LAN Web: `http://10.198.110.47:8080/` (Mobile PWA: `/mobile`, Public LINE Form: `/line-report`)
  - Public HTTPS (Cloudflare Quick Tunnel): `https://iii-position-swaziland-during.trycloudflare.com/` *(note: if `ddpm_v2_tunnel` restarts, check `docker logs ddpm_v2_tunnel` for the active `trycloudflare.com` URL and update `PUBLIC_WEB_URL` in `~/ddpm-dashboard/.env`, LINE Webhook URL, and Rich Menu)*
- **Server Secrets (NOT in git):** `~/ddpm-dashboard/.env` (mode `600`) holds `LINE_CHANNEL_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN`, `PUBLIC_WEB_URL`, and `LINE_ENABLE_PUSH=false`.

---

## 3. What Is Built & Live
- **4-Tier Boundary-Scoped RBAC** (`backend/src/middleware/auth.ts`, password `ddpm1234` for 18 demo accounts): `executive`, `admin`, `amphoe_officer` (26 Khon Kaen amphoes), `tambon_officer` (199 tambons).
- **Overview Command Center (`src/v2/pages/OverviewPage.tsx` + `src/v2/components/DroughtMap.tsx`):**
  - Splits **verified** vs. **pending verification (`รอตรวจ`)** in KPIs, map pins (hollow dashed border for pending), queue cards, and LINE daily summary.
  - Compact `วันนี้ต้องทำ (N เรื่อง)` daily work list strip (pending verifications, neglected critical villages, overdue returns) + `ส่งภายใน {date}` run-out dates.
  - Clean Khon Kaen 199-Tambon polygon canvas + optional OSM road layer + 11 MP Election Constituencies (`เขตเลือกตั้ง สส.`) inside `ชั้นข้อมูล` + Mooban clustering + Boundary-First Resource Hubs + Water Source `%` pins + complete 2-row visual legend.
- **Issues Intake & Verification (`src/v2/pages/IssuesPage.tsx`, `backend/src/routes/issues.ts`):**
  - Toggle between **Searchable / Filterable / Sortable Table** (pinned sticky action column, Thai UTF-8 CSV export) and **Full-Viewport Map View**.
  - Phone Verification Modal (`POST /api/issues/:id/verify`, blocks self-verification) with direct `tel:` + clickable `LINE: <id>` contact links, editable counts, and photo preview.
  - Smart Nearest-Resource Picker (`~กม.` sorted, excludes `water_source`).
- **Resources & Water Sources (`src/v2/pages/ResourcesPage.tsx`, `backend/src/routes/resources.ts`):**
  - Separated into **Equipment (`เครื่องจักร / รถน้ำ / อุปกรณ์`)** vs. **Water Sources (`แหล่งน้ำ`)** in clean Table + Full-Viewport Map views.
  - Local officers have `ทั้งหมดในเขต` · `ของสังกัดฉัน` · `ยืมเข้ามาช่วยในเขต` · `ให้พื้นที่อื่นยืมออก` filters & badges.
  - Auto-distinguishes in-boundary dispatch (`in_use`, button `เสร็จภารกิจ / กลับพร้อมใช้`) vs. cross-boundary borrow (`borrowed`, button `ส่งคืนต้นสังกัด`) vs. provincial/Region 6 dispatch (`ออกภารกิจ` with Demo Note).
  - Water sources track capacity (`ลบ.ม.`), current volume, `%`, 1-tap `%` updates, field photos, and update timeline.
- **Interactive Location Picker & Dual Photo Buttons (`LocationPickerMap.tsx`, `CreateIssueWizard.tsx`, `LineReportPage.tsx`, `ResourcesPage.tsx`, `WaterLevelBox.tsx`):**
  - Every location form shows a live OSM map with draggable/tappable pin + GPS button.
  - Every photo form has 2 explicit buttons: **`ถ่ายรูป`** (camera) and **`อัปโหลดรูป`** (gallery).
- **LINE Official Account (`@201blisz` — `ปภ ขอนแก่น`, ฿0/month Free Tier):**
  - `LINE_ENABLE_PUSH=false` by default (uses unlimited free Reply API + web form).
  - 2×2 Prompt-font Rich Menu (`เมนูหลัก ปภ.`): `แจ้งปัญหาภัยแล้ง` → opens zero-login `/line-report` form inside LINE, `เช็คสถานะเรื่องของฉัน` (free Reply), `สรุปสถานการณ์วันนี้` (Flex card), `เปิดแผนที่ระบบ`.
  - Smart chat webhook (`backend/src/routes/lineWebhook.ts`): Session Lock Guard, reporter contact memory (`line_reporters` table), flexible Thai free-text/shorthand parser (`50 134 13 0655138866 9bombs`), Preview Confirm Flex Card, and photo attachment to recent report.
- **Mobile Officer PWA (`src/v2/pages/MobileOfficerPage.tsx`):** Full 3-tab parity (`แจ้งเหตุ`, `ทรัพยากร`, `ติดตาม` with embedded map).

---

## 4. Known Gotchas & Open Items
- **MapLibre v6.19.0 worker:** `Dockerfile.web` must keep copying `node_modules/maplibre-gl/dist/maplibre-gl-worker*` into `dist/assets/` and `nginx.conf` must serve `.mjs` as `application/javascript`.
- **Demo Questions Checklist:** See `DEMO_QUESTIONS.md` for officer validation items (provincial dispatch vs. borrow, verification roles, delivery trip logs `เที่ยว/ลิตร`, permanent HTTPS domain).
- **Git remote:** Branch `v2-drought-platform` is committed locally; push to remote only when the user asks.
