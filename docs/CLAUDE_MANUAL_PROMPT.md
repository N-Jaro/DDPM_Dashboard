You are tasked with **updating** the publication-ready **Thai User Manual & System Documentation** HTML document (`docs/DDPM_KhonKaen_User_Manual.html`) and refreshing its real screenshots (`docs/screenshots/`) from the live running platform to reflect all newly added features, UX improvements, and freshly reseeded demo data (which now includes real field photos on ~half of issues & resources and a compact `📷 ยังไม่มีภาพถ่าย` strip on items without photos).

---

### 1. Target System & Access Details
- **Base URL:** `https://iii-position-swaziland-during.trycloudflare.com` *(Public HTTPS URL — use this for browser automation/screenshots; internal LAN URL is `http://10.198.110.47:8080`)*
- **Hosted Manual Route:** `/manual/` *(accessible with zero login from `/login`, Overview top bar `คู่มือใช้งาน`, and sidebar `คู่มือใช้งานระบบ`)*
- **System Name:** ระบบบริหารจัดการภัยแล้งและทรัพยากร — สำนักงาน ปภ. จังหวัดขอนแก่น (DDPM Khon Kaen Drought Monitoring & Resource Management Platform v2)
- **Target Audience:** Non-tech-savvy Thai local government officers (ผู้บริหารจังหวัด, ปภ.จังหวัด, เจ้าหน้าที่อำเภอ 26 อำเภอ, เจ้าหน้าที่ตำบล/อบต./เทศบาล 199 ตำบล) and Super Admin. Tone must be clear, friendly, step-by-step, and jargon-free in Thai.
- **Demo Accounts (password for all: `ddpm1234`, login also accepts phone number):**
  - Super Admin: `superadmin` (full system + user management + CSV import + invites)
  - Executive: `executive` (province-wide read-only overview)
  - Provincial Admin (ปภ.จังหวัด): `admin` (province-wide ops, verification, dispatch, delegated approval)
  - Amphoe Officer (อ.บ้านไผ่): `amphoe_banphai` (district-scoped ops + verifies & approves Tambon officers in own Amphoe)
  - Tambon Officer (ต.ดงเค็ง อ.หนองสองห้อง): `tambon_dongkheng` (subdistrict-scoped reporting + mobile PWA)
- **Public / Zero-Login Routes & LINE OA:**
  - `/login` — Role-based demo login & phone/username login
  - `/register` — Officer self-registration (and `/register?invite=<token>` for instant area-locked invite)
  - `/line-report` — Zero-login LINE OA citizen/village drought report form (auto-remembers reporter profile locally)
  - **LINE Official Account:** `@201blisz` (`ปภ ขอนแก่น`) — ฿0/month free-tier Reply API + 2×2 Rich Menu (`docs/screenshots/17-line-rich-menu.png` is already pre-rendered and ready to embed!)

---

### 2. Screenshot Capture Plan (Use Playwright / Browser Automation)
Save all screenshots into `docs/screenshots/` with clean filenames. Wait for maps (MapLibre polygons + pins) and API data to finish loading before capturing. Do NOT mutate or delete demo data permanently (open modals for screenshots, then close without submitting unless testing a safe read-only view). Verify the exact severity/legend colors rendered live on screen and match them in the manual text.

**Desktop Viewport (`1440x900`):**
1. `01-login.png` — `/login` showing the 5 role demo cards, phone/username login form, and registration button.
2. `02-register.png` — `/register` showing self-registration form for Tambon/Amphoe officers.
3. `03-overview-map.png` — `/` logged in as `admin`: KPI strip (Verified vs. Pending), daily work list (`วันนี้ต้องทำ`), `คู่มือใช้งาน` / `ส่ง LINE` / `พิมพ์ A4` buttons, Khon Kaen map with severity pins (including hollow dashed `รอตรวจ` pins), orange borrowed flow lines with **directional arrowheads (`▶`) pointing directly to assigned issue pins**, and urgency-colored queue cards with `ส่งช่วยแล้ว N รายการ` badges.
4. `03b-overview-layers.png` — `/` with the in-map `ชั้นข้อมูล` popover open showing toggles (`จุดแจ้งเหตุ`, `ทรัพยากร`, `จุดที่แก้ไขแล้ว`, `เขตเลือกตั้ง สส. (11 เขต)`, `แผนที่ถนน (OSM)`, `ขอบเขตตำบล/อำเภอ`).
5. `04-overview-issue-drawer.png` — `/` with an active critical issue (with field photo + assigned resources) clicked open, showing field photo, next-delivery deadline (`ส่งภายใน ...`), reporter call/LINE contact, **`ทรัพยากรที่กำลังช่วยเหลือจุดนี้ (N)`** box with issue-perspective badges (`ทรัพยากรในพื้นที่` / `สนับสนุนจากจังหวัด` / `ยืมจากต่างพื้นที่`) and inline `เสร็จภารกิจ` / `ส่งคืน` button, plus nearby equipment with compact `โทร` + `ส่งช่วย`/`บันทึกยืม` buttons.
5b. `04b-resolve-issue-modal.png` — `/` or `/issues` with the **`ยืนยันแก้ไขปัญหาเรียบร้อยแล้ว` (`ResolveIssueModal`)** open on an issue that has assigned resources, showing the checkbox list to selectively return resources to `พร้อมใช้` immediately (or leave checked off if awaiting pickup) + optional resolution note.
6. `05-issues-table.png` — `/issues` showing tabs (`รอโทรยืนยัน`, `ยังไม่คลี่คลาย`, `แก้ไขแล้ว`, `ทั้งหมด`), search/district/urgency filters, elevated segmented `ตาราง` / `แผนที่` switcher, `ส่งออก CSV`, sortable columns with separate `การยืนยัน` and `สถานะช่วยเหลือ`, `LINE` channel badge, reporter phone/LINE links, and pinned sticky action buttons.
6b. `05b-issue-row-detail-modal.png` — `/issues` with a table row clicked open (Issue Detail Modal) showing field photo (or compact `📷 ยังไม่มีภาพถ่ายหน้างาน` strip), 3 KPI boxes, full description, reporter Phone/LINE, assigned resources with issue-perspective badges, and update timeline (`ประวัติการดำเนินการล่าสุด`).
7. `06-issue-verify-modal.png` — `/issues` (or `/`) with the amber **`ขั้นตอนที่ 1: ต้องโทรตรวจสอบยืนยันเหตุก่อนดำเนินการ`** banner / `โทรตรวจ / ยืนยัน` modal open on a `รอโทรยืนยัน` item (showing reporter phone/LINE buttons, editable counts, and `ยืนยันเหตุจริง` / `แจ้งซ้ำ / ไม่พบเหตุ` buttons; note dispatch & resolve are gated until verified).
8. `06b-nearest-resource-picker.png` — `/issues` with the `ส่งทรัพยากร` Smart Nearest-Resource Picker modal open (compact 2-line rows sorted by distance `~กม.`, category pills, search box, compact `โทร` + `ส่งช่วย` / `บันทึกยืม` buttons).
9. `07a-create-issue-step1-map.png` — `/issues` with Create Issue Wizard **Step 1** open showing Amphoe/Tambon/Mooban dropdowns, `ใช้ GPS ปัจจุบัน`, and the interactive draggable `<LocationPickerMap>`.
10. `07b-create-issue-step2-photo.png` — Create Issue Wizard **Step 2** open showing blank required water/impact inputs, optional LINE ID contact, and dual photo buttons (`ถ่ายรูป` / `อัปโหลดรูป`).
11. `08-resources-equipment.png` — `/resources` (Equipment underline tab + muted `เขตของฉัน | ทั้งจังหวัด` scope toggle + elevated `รายการ | แผนที่` switcher + compact single filter toolbar) showing table with owner contact name, phone, LINE ID, assigned-issue highlight badge, and dispatch/return actions. *(Also note clicking any equipment/water-source row opens the full Resource Detail & History modal, and map view now matches the urgency/status card style + shows `ให้พื้นที่อื่นยืมออก` inside Hub panels.)*
12. `09-dispatch-contact-modal.png` — `/resources` with the `ส่งช่วย / ให้ยืม` (`BorrowResourceModal`) open, clearly showing **Step 1 Owner Contact Card** (`โทรประสาน`, `ทัก LINE`, `คัดลอกข้อความประสาน (LINE)`), mandatory pre-dispatch confirmation checkbox (`ยืนยันว่าโทร/ประสานเจ้าของแล้ว`), and dynamic dispatch mode (`ในเขตสังกัด` vs `ออกภารกิจ` vs `ให้ยืมข้ามพื้นที่` / 1-step `บันทึกยืม` for receiving officers).
13. `10-resources-water-sources.png` — `/resources` switched to the `แหล่งน้ำ` underline tab showing volume (`ลบ.ม.`), `%` progress bars, real reservoir/pond thumbnails, and status.
14. `10b-water-source-update-modal.png` — `/resources` (`แหล่งน้ำ` tab) with row-click / `อัปเดตน้ำ / ดูรูป` modal open showing `<WaterLevelBox>` (1-tap `10/25/50/75/100%` presets, `กรอก ลบ.ม.`, `ถ่ายรูป` / `อัปโหลดรูป`) and recent update history timeline.
15. `11-contact-directory.png` — Click `สมุดติดต่อเจ้าหน้าที่` in the sidebar to capture the grouped directory (Province / Amphoe / Tambon) with 26-Amphoe filter and Phone + LINE buttons.
16. `12-superadmin-users.png` — `/users` logged in as `superadmin` (All Users tab) showing KPIs, filters, roles, and Phone/LINE contacts. *(Also note `amphoe_officer` and `admin` now see a scoped read-only `เจ้าหน้าที่ในเขตของฉัน` / `รายชื่อเจ้าหน้าที่ในพื้นที่` tab alongside pending approvals & invites.)*
17. `13-approval-queue.png` — `/users` switched to `คำขอรออนุมัติ` tab showing pending officer registrations with `อนุมัติเข้าใช้งาน` / `ไม่อนุมัติ` buttons.
18. `14-invite-and-import.png` — `/users` with the `สร้างลิงก์เชิญเฉพาะพื้นที่` modal (or Invites / CSV Import tab) open.

**Mobile Viewport (`390x844`):**
19. `15-mobile-officer.png` — `/mobile` logged in as `tambon_dongkheng` showing the mobile field PWA 3-tab layout (`แจ้งเหตุ`, `ทรัพยากร`, `ติดตาม`).
20. `16-line-report-form.png` — `/line-report` showing the public zero-login LINE OA reporting form with interactive draggable map (`LocationPickerMap`), dual photo buttons (`ถ่ายรูป` / `อัปโหลดรูป`), and auto-remembered contact fields.

**Pre-existing Asset (Already Saved):**
21. `17-line-rich-menu.png` — Already exists in `docs/screenshots/17-line-rich-menu.png` (2×2 Prompt-font LINE OA Rich Menu for `@201blisz`). Embed directly in Section 8.

---

### 3. HTML Manual Structure & Requirements (`docs/DDPM_KhonKaen_User_Manual.html`)
Build a **single, clean, modern HTML file** (referencing `./screenshots/XX-*.png` — or optionally add a flag/script to inline images as base64 if needed) with:
- **Thai Typography:** Google Fonts `Prompt` (headings) + `Sarabun` (body), Navy `#0F2942` + Amber `#D97706` government theme matching the app.
- **Navigation:** Sticky left Table of Contents (collapsible on mobile) + smooth anchor scrolling + `@media print` stylesheet so officers can print or Save-to-PDF cleanly (hiding sidebar, preventing images/cards from splitting across pages).
- **Required Sections (in clear Thai):**
  1. **ภาพรวมระบบและสิทธิ์ผู้ใช้งาน (System Overview & 5-Tier RBAC Matrix)**
     - Clean comparison table of what each role (`Super Admin`, `ผู้บริหารจังหวัด`, `ปภ.จังหวัด`, `เจ้าหน้าที่อำเภอ`, `เจ้าหน้าที่ตำบล`) can view, report, verify (noting **self-verification is blocked**), dispatch, and approve.
  2. **การเริ่มต้นใช้งานและการลงทะเบียนเจ้าหน้าที่ (Onboarding & Login)**
     - 3 ways officers get accounts: Self-Registration + Delegated Approval, Area-Locked Invite Link (for LINE groups), and Bulk CSV Import; plus logging in with Phone Number or Username (`01-login.png`, `02-register.png`).
  3. **ศูนย์บัญชาการภาพรวม (Overview Command Center)**
     - Reading KPIs (**Verified vs. Pending** counts — unverified reports never inflate official totals; machines-only count excludes water sources).
     - Daily Work List bar (`วันนี้ต้องทำ`: pending verifications, neglected critical villages, overdue equipment returns) + next-delivery deadline (`ส่งภายใน {วันที่}`).
     - Map controls: `กลับเขตของฉัน` / `ทั้งจังหวัดขอนแก่น`, zoom-back on `← กลับรายการ`, and `ชั้นข้อมูล` popover (`จุดแจ้งเหตุ`, `ทรัพยากร`, `จุดที่แก้ไขแล้ว`, **`เขตเลือกตั้ง สส. (11 เขต)`**, `แผนที่ถนน OSM`, `ขอบเขตตำบล/อำเภอ`).
     - 2-row visual legend (match live colors on screen + explain hollow dashed `รอตรวจ` pins, Mooban clustering, Resource Hubs with incoming + `ให้พื้นที่อื่นยืมออก` outgoing items, Water Source `%` pills, **orange directional arrow lines `▶` pointing directly to assigned issue pins**, and plain green dashed nearest-hub suggestion lines when `ทรัพยากร` layer is ON).
     - **Two-way Issue ↔ Resource traceability:** Issue inspector shows **`ทรัพยากรที่กำลังช่วยเหลือจุดนี้ (N)`** with context-aware badges (`ทรัพยากรในพื้นที่` / `สนับสนุนจากจังหวัด` / `ยืมจากต่างพื้นที่` / `กำลังเดินทางมา` / `ขัดข้อง / ซ่อมบำรุง`) and click-to-inspect; Resource inspector shows **`ถูกยืมไปช่วยจุดแจ้งเหตุ`** / **`กำลังปฏิบัติงานที่จุดแจ้งเหตุ`** with **`ดูจุดเหตุ →`** jump button.
     - 1-click **`ส่ง LINE`** (copies verified daily summary), **`พิมพ์ A4`**, and **`คู่มือใช้งาน`** (`03-overview-map.png`, `03b-overview-layers.png`, `04-overview-issue-drawer.png`, `04b-resolve-issue-modal.png`).
  4. **การรับแจ้งและโทรตรวจสอบเหตุภัยแล้ง (Issues Intake, Phone Verification & Nearest Dispatch)**
     - Switching between **Sortable/Filterable Table** (row-click opens full Issue Detail Modal with photo or compact `📷 ยังไม่มีภาพถ่ายหน้างาน` strip + update history; pinned sticky actions column; `ส่งออก CSV` Thai UTF-8 for Excel) and **Full-Viewport Map View** (with unified urgency-colored sidebar cards matching Overview).
     - Separate `การยืนยัน` (`รอโทรยืนยัน` / `ยืนยันเหตุแล้ว` / `แจ้งซ้ำ-ยกเลิก`) & `สถานะช่วยเหลือ` columns + green `LINE` channel badge.
     - **Verify-First Workflow (Gated):** Unverified issues show prominent amber **`ขั้นตอนที่ 1: ต้องโทรตรวจสอบยืนยันเหตุก่อนดำเนินการ`** banner on BOTH Overview and Issues pages, blocking dispatch & resolve until verified (`admin`/`super_admin` verify any; `amphoe_officer` verifies own district except self-created web/mobile reports; `tambon_officer` verifies LINE reports in own subdistrict).
     - **Smart Nearest-Resource Picker (`ส่งทรัพยากร`)** right inside `/issues` with compact 2-line rows sorted by distance (`~กม.`), category filter, `โทร`, and **`ส่งช่วย`** (own resource) or **1-step `บันทึกยืม`** (out-of-area resource after phone confirmation).
     - **Resolve Confirmation Modal (`ResolveIssueModal`):** Clicking `ยืนยันแก้ไขปัญหาเรียบร้อยแล้ว` / `แก้ไขแล้ว` shows every assigned resource with checkboxes (checked by default) so officers know exactly which units return to `พร้อมใช้` immediately vs. stay on site awaiting pickup.
     - Creating a new Mooban issue: blank required fields (no fake defaults), interactive `<LocationPickerMap>` (tap/drag pin + GPS), optional LINE ID, and dual photo buttons (`ถ่ายรูป` / `อัปโหลดรูป`) (`05-issues-table.png`, `05b-issue-row-detail-modal.png`, `06-issue-verify-modal.png`, `06b-nearest-resource-picker.png`, `07a-create-issue-step1-map.png`, `07b-create-issue-step2-photo.png`).
  5. **การบริหารทรัพยากร แหล่งน้ำ และการประสานยืมข้ามพื้นที่ (Resources, Water Sources & Contact-First Dispatch)**
     - Clean **Underline Tab Bar** separating **เครื่องจักร / รถน้ำ / อุปกรณ์** vs. **แหล่งน้ำ** (with muted `เขตของฉัน | ทั้งจังหวัด` scope toggle, elevated `รายการ | แผนที่` switcher, and single compact filter toolbar).
     - Clicking any equipment or water-source row opens the **Resource Detail & History Modal** (photo or compact `📷 ยังไม่มีภาพถ่ายทรัพยากร` strip, assigned issue box, contact card, quick return/dispatch buttons, and movement history); Map View sidebar uses status/water-% colored cards matching Issues & Overview.
     - Local officer ownership tabs (`เขตของฉัน`): `ทั้งหมดในเขต` · `ของสังกัดฉัน` · `ยืมเข้ามาช่วยในเขต` · `ให้พื้นที่อื่นยืมออก` with directional badges.
     - **3 Dispatch/Borrow modes:**
       - Within own boundary → `กำลังใช้งานในพื้นที่` (button: `เสร็จภารกิจ / กลับพร้อมใช้`, NOT borrowed).
       - Cross-boundary → `ใช้งานข้ามพื้นที่` (tracks due date + `เกินกำหนดคืน` alert, button: `ส่งคืนต้นสังกัด`; supports 1-step Phone-First + **`บันทึกยืม`** by receiving officer after ticking `ยืนยันว่าโทร/ประสานเจ้าของแล้ว`).
       - Provincial / ศูนย์ ปภ. เขต 6 → `ออกภารกิจ` (shown as `สนับสนุนจากจังหวัด` inside issue panels) with expected return date.
     - Contact-first dispatch flow: owner contact card (`โทรประสาน`, `ทัก LINE`, `คัดลอกข้อความประสาน`) → confirm contacted → dispatch → view `ประวัติ` accountability timeline → 1-click return.
     - Water sources: updating via 1-tap `%` presets (`10/25/50/75/100%`), exact `ลบ.ม.`, dual photo buttons (`ถ่ายรูป` / `อัปโหลดรูป`), and adding new resources/water sources with `<LocationPickerMap>` (`08-resources-equipment.png`, `09-dispatch-contact-modal.png`, `10-resources-water-sources.png`, `10b-water-source-update-modal.png`).
  6. **สมุดติดต่อเจ้าหน้าที่ (Officer Contact Directory)**
     - Grouped by Province / Amphoe / Tambon, 26-Amphoe filter, search, and 1-tap Call / LINE / Copy (`11-contact-directory.png`).
  7. **การจัดการผู้ใช้งานสำหรับ Super Admin และอำเภอ (User Management & Delegated Onboarding)**
     - Approving pending registrations (Admin approves province-wide; Amphoe approves Tambon officers in own district), **scoped read-only officer roster tab (`เจ้าหน้าที่ในเขตของฉัน` / `รายชื่อเจ้าหน้าที่ในพื้นที่`)** so local/provincial approvers see who already has an account before approving or inviting, generating area-locked invite links for LINE groups, bulk CSV import, resetting passwords, and disabling accounts (`12-superadmin-users.png`, `13-approval-queue.png`, `14-invite-and-import.png`).
  8. **การใช้งานภาคสนามผ่านมือถือและ LINE OA `@201blisz` (Mobile PWA & LINE Integration)**
     - **Mobile Field PWA (`/mobile`):** 3 aligned tabs — `แจ้งเหตุ` (pending verify badge, urgency cards, `−1/+1 วัน`, phone verify modal, nearest-resource picker), `ทรัพยากร` (separated Equipment vs. Water Sources + local ownership tabs), `ติดตาม` (`รายการ` / `แผนที่` toggle) (`15-mobile-officer.png`).
     - **LINE Official Account `@201blisz` (`ปภ ขอนแก่น` — Free Tier ฿0/month via Reply API):**
       - **2×2 Collapsible Rich Menu (`เมนูหลัก ปภ.`):** `แจ้งปัญหาภัยแล้ง` (opens zero-login `/line-report`), `เช็คสถานะเรื่องของฉัน` (free Reply showing latest 5 issues + assigned trucks), `สรุปสถานการณ์วันนี้` (Flex card), `เปิดแผนที่ระบบ` (`17-line-rich-menu.png`).
       - **Zero-Login Visual Form (`/line-report`):** 26 Amphoes → 199 Tambons → 2,469 Moobans, interactive `<LocationPickerMap>`, `ถ่ายรูป` / `อัปโหลดรูป`, auto-remembers contact locally (`16-line-report-form.png`).
       - **Smart Chat / Voice-to-Text Reporting:** officers can also type/speak naturally or use shorthand (e.g. `50 134 13 0891234567 somchai_kk`) → auto-remembers saved contact → **Preview Confirm Flex Card (`✅ ยืนยันส่ง` / `❌ ยกเลิก`)** + **Session Lock Guard** + send field photo right after to auto-attach.
  9. **คำถามที่พบบ่อย / การแก้ปัญหาเบื้องต้น (Quick FAQ & Troubleshooting)**
     - Forgotten password, pending approval status, why self-verification is blocked, GPS permission & dragging map pin to fix drift, camera vs. gallery photo buttons, and LINE link / HTTPS note.

- **Quality Checks:**
  - Every screenshot must be wrapped in `<figure>` with a clean border, subtle shadow, and Thai `<figcaption>`.
  - Include visual "เคล็ดลับ / ข้อควรระวัง" callout boxes for non-tech officers.
  - Verify all 23 screenshot files exist, are non-empty, and render properly in the HTML with no broken paths.
  - Note: Once `docs/DDPM_KhonKaen_User_Manual.html` and `docs/screenshots/` are updated, they will be copied to `public/manual/` so the live `/manual/` route stays in sync.
