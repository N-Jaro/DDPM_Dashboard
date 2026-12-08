import type {
  FloodReport,
  RainMeasurementRecord,
  SupportRequest,
  WaterMeasurementRecord,
  WaterSourceRecord,
} from '../types/DroughtDashboard';

const demoDate = '2026-11-11T09:00:00+07:00';

const waterMeasurements: WaterMeasurementRecord[] = [
  { id: 'WM-DEMO-01-H1', waterSourceId: 'WS-DEMO-01', sourceName: 'สระน้ำชุมชนบ้านโนนชาด', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', measuredAt: '2026-11-05T01:00:00.000Z', totalM3: 3400, reserveM3: 600, usableM3: 2300, demandM3PerDay: 124, estimatedDays: 18, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-01-H2', waterSourceId: 'WS-DEMO-01', sourceName: 'สระน้ำชุมชนบ้านโนนชาด', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', measuredAt: '2026-11-06T01:00:00.000Z', totalM3: 3400, reserveM3: 600, usableM3: 2176, demandM3PerDay: 124, estimatedDays: 18, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-01-H3', waterSourceId: 'WS-DEMO-01', sourceName: 'สระน้ำชุมชนบ้านโนนชาด', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', measuredAt: '2026-11-07T01:00:00.000Z', totalM3: 3400, reserveM3: 600, usableM3: 2052, demandM3PerDay: 124, estimatedDays: 17, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-01-H4', waterSourceId: 'WS-DEMO-01', sourceName: 'สระน้ำชุมชนบ้านโนนชาด', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', measuredAt: '2026-11-08T01:00:00.000Z', totalM3: 3400, reserveM3: 600, usableM3: 1980, demandM3PerDay: 124, estimatedDays: 16, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-01-H5', waterSourceId: 'WS-DEMO-01', sourceName: 'สระน้ำชุมชนบ้านโนนชาด', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', measuredAt: '2026-11-09T01:00:00.000Z', totalM3: 3400, reserveM3: 600, usableM3: 1925, demandM3PerDay: 124, estimatedDays: 16, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-01-H6', waterSourceId: 'WS-DEMO-01', sourceName: 'สระน้ำชุมชนบ้านโนนชาด', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', measuredAt: '2026-11-10T01:00:00.000Z', totalM3: 3400, reserveM3: 600, usableM3: 1900, demandM3PerDay: 124, estimatedDays: 15, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-01', waterSourceId: 'WS-DEMO-01', sourceName: 'สระน้ำชุมชนบ้านโนนชาด', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', measuredAt: '2026-11-11T01:00:00.000Z', totalM3: 2460, reserveM3: 600, usableM3: 1860, demandM3PerDay: 124, estimatedDays: 15, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-02', waterSourceId: 'WS-DEMO-02', sourceName: 'บ่อบาดาลบ้านหนองช้างน้ำ', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', measuredAt: '2026-11-10T02:00:00.000Z', totalM3: 1780, reserveM3: 450, usableM3: 1330, demandM3PerDay: 95, estimatedDays: 14, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-03', waterSourceId: 'WS-DEMO-03', sourceName: 'หนองสาธารณะบ้านโคกกลาง', areaName: 'ต.โนนธาตุ · อ.หนองสองห้อง', measuredAt: '2026-11-10T01:30:00.000Z', totalM3: 980, reserveM3: 300, usableM3: 680, demandM3PerDay: 110, estimatedDays: 6, verificationStatus: 'SIMULATED' },
  { id: 'WM-DEMO-04', waterSourceId: 'WS-DEMO-04', sourceName: 'ระบบประปาหมู่บ้าน', areaName: 'ต.วังหิน · อ.หนองสองห้อง', measuredAt: '2026-11-09T02:00:00.000Z', totalM3: 5200, reserveM3: 800, usableM3: 4400, demandM3PerDay: 180, estimatedDays: 24, verificationStatus: 'SIMULATED' },
];

const rainMeasurements: RainMeasurementRecord[] = [
  { id: 'RAIN-DEMO-01-H1', stationId: 'RAIN-01', stationName: 'สถานีดงเค็ง', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-05T01:00:00.000Z', accumulationHours: 24, rainMm: 18.2, quality: 'SIMULATED' },
  { id: 'RAIN-DEMO-01-H2', stationId: 'RAIN-01', stationName: 'สถานีดงเค็ง', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-06T01:00:00.000Z', accumulationHours: 24, rainMm: 6.5, quality: 'SIMULATED' },
  { id: 'RAIN-DEMO-01-H3', stationId: 'RAIN-01', stationName: 'สถานีดงเค็ง', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-07T01:00:00.000Z', accumulationHours: 24, rainMm: 0, quality: 'SIMULATED' },
  { id: 'RAIN-DEMO-01-H4', stationId: 'RAIN-01', stationName: 'สถานีดงเค็ง', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-08T01:00:00.000Z', accumulationHours: 24, rainMm: 3.1, quality: 'SIMULATED' },
  { id: 'RAIN-DEMO-01-H5', stationId: 'RAIN-01', stationName: 'สถานีดงเค็ง', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-09T01:00:00.000Z', accumulationHours: 24, rainMm: 14.7, quality: 'SIMULATED' },
  { id: 'RAIN-DEMO-01-H6', stationId: 'RAIN-01', stationName: 'สถานีดงเค็ง', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-10T01:00:00.000Z', accumulationHours: 24, rainMm: 1.2, quality: 'SIMULATED' },
  { id: 'RAIN-DEMO-01', stationId: 'RAIN-01', stationName: 'สถานีดงเค็ง', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-11T01:00:00.000Z', accumulationHours: 24, rainMm: 2.5, quality: 'SIMULATED' },
  { id: 'RAIN-DEMO-02', stationId: 'RAIN-02', stationName: 'สถานีโนนธาตุ', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-11T01:00:00.000Z', accumulationHours: 24, rainMm: 0, quality: 'SIMULATED' },
  { id: 'RAIN-DEMO-03', stationId: 'RAIN-03', stationName: 'สถานีวังหิน', areaName: 'อ.หนองสองห้อง', measuredAt: '2026-11-10T01:00:00.000Z', accumulationHours: 24, rainMm: 7.8, quality: 'SIMULATED' },
];

const floodReports: FloodReport[] = [
  { id: 'FLOOD-DEMO-01', villageId: 'VILLAGE-RISK-0008', villageName: 'บ้านหนองเปล่ง', subdistrictName: 'ต.ตะกั่วป่า', districtName: 'หนองสองห้อง', reportedAt: '2026-11-11T08:10:00+07:00', standingWaterCm: 18, affectedPeople: 24, status: 'กำลังติดตาม', verificationStatus: 'รอยืนยันข้อมูล' },
  { id: 'FLOOD-DEMO-02', villageId: 'VILLAGE-RISK-0018', villageName: 'บ้านกอก', subdistrictName: 'ต.โนนธาตุ', districtName: 'หนองสองห้อง', reportedAt: '2026-11-10T15:40:00+07:00', standingWaterCm: 8, affectedPeople: 12, status: 'กำลังติดตาม', verificationStatus: 'รอยืนยันข้อมูล' },
  { id: 'FLOOD-DEMO-03', villageId: 'VILLAGE-RISK-0025', villageName: 'บ้านตัวอย่าง', subdistrictName: 'ต.หนองสองห้อง', districtName: 'หนองสองห้อง', reportedAt: '2026-11-09T10:00:00+07:00', standingWaterCm: 0, affectedPeople: 0, status: 'คลี่คลายแล้ว', verificationStatus: 'ยืนยันแล้ว' },
];

const waterSources: WaterSourceRecord[] = [
  { id: 'WS-DEMO-01', name: 'สระน้ำชุมชนบ้านโนนชาด', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', type: 'สระน้ำ', capacityM3: 3400, latestVolumeM3: 2460, reserveM3: 600, shareableM3: 420, qualityStatus: 'รอตรวจคุณภาพ', verified: false, measuredAt: '2026-11-11T01:00:00.000Z' },
  { id: 'WS-DEMO-02', name: 'บ่อบาดาลบ้านหนองช้างน้ำ', areaName: 'ต.ดงเค็ง · อ.หนองสองห้อง', type: 'บ่อบาดาล', capacityM3: 2200, latestVolumeM3: 1780, reserveM3: 450, shareableM3: 160, qualityStatus: 'รอตรวจคุณภาพ', verified: false, measuredAt: '2026-11-10T02:00:00.000Z' },
  { id: 'WS-DEMO-03', name: 'หนองสาธารณะบ้านโคกกลาง', areaName: 'ต.โนนธาตุ · อ.หนองสองห้อง', type: 'หนองน้ำ', capacityM3: 2500, latestVolumeM3: 980, reserveM3: 300, shareableM3: 0, qualityStatus: 'ยังไม่ตรวจ', verified: false, measuredAt: '2026-11-10T01:30:00.000Z' },
  { id: 'WS-DEMO-04', name: 'ระบบประปาหมู่บ้าน', areaName: 'ต.วังหิน · อ.หนองสองห้อง', type: 'ประปาหมู่บ้าน', capacityM3: 6500, latestVolumeM3: 5200, reserveM3: 800, shareableM3: 0, qualityStatus: 'รอตรวจคุณภาพ', verified: false, measuredAt: '2026-11-09T02:00:00.000Z' },
];

const supportRequests: SupportRequest[] = [
  { id: 'CASE-DEMO-01', villageId: 'KK-NSH-NONTHATU-05', villageName: 'บ้านโคกกลาง', villageNo: 'ม. 5', subdistrictName: 'ต.โนนธาตุ', districtName: 'หนองสองห้อง', issueKind: 'ขาดแคลนน้ำ', priority: 'P1', priorityReason: 'น้ำใช้ได้ประมาณ 6 วัน และยังไม่มีแหล่งสำรองที่ยืนยันแล้ว', affectedHouseholds: 84, affectedPeople: 312, requestedVolumeM3: 120, submittedAt: '2026-11-11T08:20:00+07:00', status: 'รอจัดสรร', reporterRole: 'กำนัน/ผู้ใหญ่บ้าน (ตัวอย่าง)' },
  { id: 'CASE-DEMO-02', villageId: 'KK-NSH-DONGKENG-02', villageName: 'บ้านโนนชาด', villageNo: 'ม. 2', subdistrictName: 'ต.ดงเค็ง', districtName: 'หนองสองห้อง', issueKind: 'ระบบประปาขัดข้อง', priority: 'P2', priorityReason: 'เครื่องสูบขัดข้อง กระทบระบบประปาและต้องตรวจหน้างาน', affectedHouseholds: 46, affectedPeople: 170, submittedAt: '2026-11-11T07:35:00+07:00', status: 'กำลังตรวจสอบ', reporterRole: 'กำนัน/ผู้ใหญ่บ้าน (ตัวอย่าง)' },
  { id: 'CASE-DEMO-03', villageId: 'KK-NSH-WANGHIN-01', villageName: 'บ้านวังหิน', villageNo: 'ม. 1', subdistrictName: 'ต.วังหิน', districtName: 'หนองสองห้อง', issueKind: 'ขาดแคลนน้ำ', priority: 'P3', priorityReason: 'ปริมาณน้ำลดลงต่อเนื่อง แต่ยังมีน้ำสำรองใช้ได้', affectedHouseholds: 31, affectedPeople: 118, requestedVolumeM3: 40, submittedAt: '2026-11-10T16:10:00+07:00', status: 'รับเรื่องแล้ว', reporterRole: 'กำนัน/ผู้ใหญ่บ้าน (ตัวอย่าง)' },
  { id: 'CASE-DEMO-04', villageId: 'KK-NSH-DONGKENG-07', villageName: 'บ้านหนองช้างน้ำ', villageNo: 'ม. 7', subdistrictName: 'ต.ดงเค็ง', districtName: 'หนองสองห้อง', issueKind: 'ขาดแคลนน้ำ', priority: 'P4', priorityReason: 'สำรวจแหล่งน้ำและเตรียมทรัพยากรก่อนเข้าสู่ช่วงแล้ง', affectedHouseholds: 19, affectedPeople: 73, submittedAt: '2026-11-10T10:00:00+07:00', status: 'รับเรื่องแล้ว', reporterRole: 'กำนัน/ผู้ใหญ่บ้าน (ตัวอย่าง)' },
];

export const demoDroughtSupplementalData = {
  dataAsOf: demoDate,
  waterMeasurements,
  rainMeasurements,
  waterSources,
  supportRequests,
  floodReports,
};
