import { useState, type FormEvent } from "react";
import type {
  IncidentAssistancePlanDraft,
  IncidentCoordinationDraft,
} from "../types/IncidentWorkflow";

function getLocalDateTimeValue(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function WorkspaceModalFrame({
  title,
  onCancel,
  children,
}: {
  title: string;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-3 sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        aria-labelledby="workspace-modal-title"
        aria-modal="true"
        className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
        role="dialog"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <h2
            id="workspace-modal-title"
            className="text-lg font-semibold text-[#263B50]"
          >
            {title}
          </h2>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={onCancel}
            className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function CoordinationModal({
  onCancel,
  onSave,
}: {
  onCancel: () => void;
  onSave: (draft: IncidentCoordinationDraft) => void;
}) {
  const [organization, setOrganization] = useState("");
  const [contactName, setContactName] = useState("");
  const [coordinatedAt, setCoordinatedAt] = useState(getLocalDateTimeValue);
  const [channel, setChannel] =
    useState<IncidentCoordinationDraft["channel"]>("phone");
  const [details, setDetails] = useState("");
  const [response, setResponse] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave({
      organization: organization.trim(),
      contactName: contactName.trim(),
      coordinatedAt: new Date(coordinatedAt).toISOString(),
      channel,
      details: details.trim(),
      response: response.trim(),
    });
  };

  return (
    <WorkspaceModalFrame
      title="บันทึกการประสานงานพื้นที่"
      onCancel={onCancel}
    >
      <form className="space-y-4 p-5" onSubmit={handleSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            หน่วยงานที่ประสานงาน <span className="text-red-600">*</span>
            <input
              required
              value={organization}
              onChange={(event) => setOrganization(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            ชื่อผู้ประสานงาน <span className="text-red-600">*</span>
            <input
              required
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            วันที่และเวลา <span className="text-red-600">*</span>
            <input
              required
              type="datetime-local"
              value={coordinatedAt}
              onChange={(event) => setCoordinatedAt(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            ช่องทางการประสานงาน <span className="text-red-600">*</span>
            <select
              required
              value={channel}
              onChange={(event) =>
                setChannel(
                  event.target.value as IncidentCoordinationDraft["channel"],
                )
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            >
              <option value="phone">โทรศัพท์</option>
              <option value="line">LINE</option>
              <option value="email">อีเมล</option>
              <option value="inPerson">ประสานงานโดยตรง</option>
              <option value="other">อื่น ๆ</option>
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-700">
          รายละเอียดการประสานงาน <span className="text-red-600">*</span>
          <textarea
            required
            rows={3}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          ผลการตอบรับ <span className="text-red-600">*</span>
          <textarea
            required
            rows={3}
            value={response}
            onChange={(event) => setResponse(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <footer className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            className="rounded-lg bg-[#1765a9] px-4 py-2 text-sm font-medium text-white hover:bg-[#12558f]"
          >
            บันทึกการประสานงาน
          </button>
        </footer>
      </form>
    </WorkspaceModalFrame>
  );
}

export function AssistancePlanModal({
  onCancel,
  onSave,
}: {
  onCancel: () => void;
  onSave: (draft: IncidentAssistancePlanDraft) => void;
}) {
  const [name, setName] = useState("");
  const [owner, setOwner] = useState("");
  const [startsAt, setStartsAt] = useState(getLocalDateTimeValue);
  const [budget, setBudget] = useState("");
  const [resourcesNeeded, setResourcesNeeded] = useState("");
  const [resourcesAllocated, setResourcesAllocated] = useState("");
  const [status, setStatus] =
    useState<IncidentAssistancePlanDraft["status"]>("planned");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave({
      name: name.trim(),
      owner: owner.trim(),
      startsAt: new Date(startsAt).toISOString(),
      budget: budget ? Number(budget) : null,
      resourcesNeeded: resourcesNeeded.trim(),
      resourcesAllocated: resourcesAllocated.trim(),
      status,
    });
  };

  return (
    <WorkspaceModalFrame title="สร้างแผนช่วยเหลือ" onCancel={onCancel}>
      <form className="space-y-4 p-5" onSubmit={handleSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            ชื่อแผน <span className="text-red-600">*</span>
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            ผู้รับผิดชอบ <span className="text-red-600">*</span>
            <input
              required
              value={owner}
              onChange={(event) => setOwner(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            วันเวลาเริ่มดำเนินการ <span className="text-red-600">*</span>
            <input
              required
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            งบประมาณ (บาท)
            <input
              type="number"
              min="0"
              step="0.01"
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            สถานะแผน
            <select
              value={status}
              onChange={(event) =>
                setStatus(
                  event.target.value as IncidentAssistancePlanDraft["status"],
                )
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
            >
              <option value="planned">วางแผนแล้ว</option>
              <option value="inProgress">กำลังดำเนินการ</option>
              <option value="completed">เสร็จสิ้น</option>
              <option value="cancelled">ยกเลิกแผน</option>
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-700">
          ทรัพยากรที่ต้องการ
          <textarea
            rows={2}
            value={resourcesNeeded}
            onChange={(event) => setResourcesNeeded(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          ทรัพยากรที่ได้รับการจัดสรร
          <textarea
            rows={2}
            value={resourcesAllocated}
            onChange={(event) => setResourcesAllocated(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[#1765a9] focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <p className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          แผนนี้จะผูกกับรหัสเหตุการณ์ปัจจุบันใน Workspace
          และยังไม่เชื่อมระบบจัดการภารกิจ
        </p>
        <footer className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            className="rounded-lg bg-[#1765a9] px-4 py-2 text-sm font-medium text-white hover:bg-[#12558f]"
          >
            บันทึกแผนช่วยเหลือ
          </button>
        </footer>
      </form>
    </WorkspaceModalFrame>
  );
}
