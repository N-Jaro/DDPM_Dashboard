# Demo Questions for DDPM Khon Kaen Officers

## 1. Provincial-Level Resource Dispatch vs. Borrow
- **Current behavior (for demo):**
  - Sending a **Tambon** resource to an issue in the **same Tambon** → `กำลังใช้งาน` (`in_use`, NOT borrowed, button: `เสร็จภารกิจ / กลับพร้อมใช้`).
  - Sending an **Amphoe** resource to an issue in the **same Amphoe** → `กำลังใช้งาน` (`in_use`, NOT borrowed, button: `เสร็จภารกิจ / กลับพร้อมใช้`).
  - Sending a **Province** resource (ปภ.จังหวัด / แขวงทางหลวง) to an Amphoe/Tambon issue → currently counts as **`ถูกยืมไปช่วยพื้นที่อื่น`** (`borrowed`, button: `ส่งคืนต้นสังกัด`).
- **Question to ask the officer:**
  > เมื่อทรัพยากรระดับจังหวัด (เช่น รถน้ำ ปภ.จังหวัด หรือ แขวงทางหลวง) ถูกส่งไปช่วยอำเภอ/ตำบลในจังหวัดขอนแก่น ควรนับเป็น **"ถูกยืมข้ามพื้นที่" (ต้องกดส่งคืนต้นสังกัด)** หรือ **"ส่งปฏิบัติงานในจังหวัด" (in_use)**?
- **Where it is marked in UI:**
  - `BorrowResourceModal` displays a `DEMO NOTE` banner whenever dispatching a `province`-owned resource.
  - Code location: `backend/src/routes/resources.ts` (`isWithinOwnerBoundary`) and `src/v2/components/BorrowResourceModal.tsx`.

## 2. Issue Verification & Resource Search Workflow
- **Current behavior (for demo):**
  - Issues page uses a **searchable, filterable, sortable table** with a dedicated **`รอโทรยืนยัน`** tab.
  - Both **Admin (ปภ.จังหวัด)** and **Amphoe officers (within own district)** can click **`โทรตรวจ / ยืนยัน`** to call the reporter, optionally adjust reported numbers (`วันน้ำคงเหลือ / ครัวเรือน / คน / เปราะบาง`), and mark **`ยืนยันเหตุจริง`** or **`แจ้งซ้ำ / ไม่พบเหตุ`**.
  - Unverified (`pending`) issues still appear on the Overview map so critical (<7 day) cases are not delayed while waiting for phone confirmation.
  - Clicking **`ส่งทรัพยากร`** on an issue row opens a **Smart Nearest-Resource Picker** sorted by distance (`~กม.`) with category filter + search right inside the Issues page (while the Resources page remains full inventory management).
- **Questions to ask the officer:**
  > 1. ขั้นตอนรับแจ้งเหตุ → โทรตรวจสอบผู้แจ้ง → ยืนยันเหตุ → ส่งทรัพยากรใกล้จุดเกิดเหตุ สอดคล้องกับการปฏิบัติงานจริงของ ปภ. หรือไม่?
  > 2. ผู้มีสิทธิ์กด "ยืนยันเหตุ" ควรเป็นเฉพาะ **ปภ.จังหวัด (Admin)** หรือให้ **เจ้าหน้าที่อำเภอ** ยืนยันในเขตอำเภอตนเองได้ด้วย?
  > 3. จุดแจ้งเหตุที่ยัง "รอโทรยืนยัน" ควรแสดงบนแผนที่ภาพรวมทันที (ติดป้ายรอตรวจ) หรือรอให้ยืนยันก่อนจึงแสดงบนแผนที่?

## 3. Water Delivery Trip Log (บันทึกเที่ยวส่งน้ำ: เที่ยว / ลิตร) — Pilot Scope
- **Current behavior (for demo):**
  - System tracks that a truck/pump was dispatched (`กำลังใช้งาน` / `ออกภารกิจ` / `ถูกยืม`), but does not yet log individual water delivery trips (number of trips, litres delivered, fill point, photo, receiver's signature/name).
- **Questions to ask the officer:**
  > 1. การส่งน้ำแต่ละเที่ยว ต้องเก็บหลักฐานอะไรบ้างเพื่อใช้ตรวจสอบ/เบิกจ่าย (เช่น จำนวนเที่ยว, ปริมาณลิตร, จุดเติมน้ำ, ภาพถ่าย, ชื่อผู้รับ/ผู้ใหญ่บ้าน, เลขไมล์)?
  > 2. ปกติคำนวณความต้องการน้ำกี่ลิตรต่อคนต่อวัน (เช่น 15 หรือ 50 ลิตร/คน/วัน) และส่งน้ำซ้ำทุกกี่วันในหมู่บ้านที่แล้งต่อเนื่อง?

## 4. Cross-Boundary Borrowing: 1-Step Record vs. 2-Step Approval
- **Current behavior (for demo):**
  - Uses **1-step Phone-first + Record Borrow (`โทรขอ` → `บันทึกยืม`)**: after calling/confirming with the lending agency by phone/LINE, the receiving officer (within their own district/subdistrict) can immediately record the borrow by ticking **"ยืนยันว่าโทร/ประสานเจ้าของทรัพยากรแล้ว"**.
  - Lending agency sees the item under **`ให้พื้นที่อื่นยืมออก`** with audit trail (`[ประสานเจ้าของแล้ว]` + officer name) and can recall/return it anytime.
- **Question to ask the officer:**
  > เมื่ออำเภอ/อบต. โทรตกลงขอยืมรถน้ำข้ามเขตกันแล้ว ควรให้ผู้ยืมกด **"บันทึกยืม"** ลงระบบได้ทันที (ลดภาระเจ้าของไม่ต้องเข้ามากดซ้ำ) หรือควรให้เป็นระบบ **"ส่งคำขอ → เจ้าของต้องเข้ามากดอนุมัติในเว็บ"**?

## 5. Infrastructure Note (Post-Demo / Before Field Pilot)
- Enable **HTTPS on a public hostname** before field pilot so phone GPS, offline PWA service worker, 1-click LINE clipboard copy, and external links inside LINE messages work on officers' phones.
