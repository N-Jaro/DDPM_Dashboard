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
