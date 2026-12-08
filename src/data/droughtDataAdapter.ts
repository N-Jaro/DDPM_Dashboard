import type {
  ResourceItem,
  VillageRiskLevel,
  VillageRiskPoint,
} from '../types/DroughtDashboard';

type JsonRecord = Record<string, unknown>;

const riskLevels: VillageRiskLevel[] = [
  'พื้นที่เสี่ยงมาก',
  'พื้นที่เสี่ยงปานกลาง',
  'พื้นที่เฝ้าระวัง',
  'ไม่มีความเสี่ยง',
];

function isRiskLevel(value: string): value is VillageRiskLevel {
  return riskLevels.some((risk) => risk === value);
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(record: JsonRecord, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${context}: ฟิลด์ ${key} ไม่ถูกต้อง`);
  }
  return value;
}

function optionalString(record: JsonRecord, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function optionalNumber(record: JsonRecord, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function parseVillageRiskDataset(value: unknown): VillageRiskPoint[] {
  if (!isRecord(value) || !Array.isArray(value.records)) {
    throw new Error('รูปแบบไฟล์จุดเสี่ยงหมู่บ้านไม่ถูกต้อง');
  }

  return value.records.map((item, index) => {
    const context = `ข้อมูลหมู่บ้านลำดับ ${index + 1}`;
    if (!isRecord(item)) throw new Error(`${context} ไม่ใช่ object`);
    const risk = requiredString(item, 'risk', context);
    if (!isRiskLevel(risk)) {
      throw new Error(`${context}: ไม่รู้จักระดับความเสี่ยง ${risk}`);
    }

    const latitude = optionalNumber(item, 'latitude');
    const longitude = optionalNumber(item, 'longitude');
    if (latitude === undefined || longitude === undefined) {
      throw new Error(`${context}: พิกัดไม่ถูกต้อง`);
    }
    if (latitude === undefined || longitude === undefined) {
      throw new Error(`${context}: พิกัดไม่ถูกต้อง`);
    }

    return {
      id: requiredString(item, 'id', context),
      villageName: requiredString(item, 'villageName', context),
      villageNo: requiredString(item, 'villageNo', context),
      subdistrictName: requiredString(item, 'subdistrictName', context),
      subdistrictCode: requiredString(item, 'subdistrictCode', context),
      districtName: requiredString(item, 'districtName', context),
      provinceName: requiredString(item, 'provinceName', context),
      risk,
      latitude,
      longitude,
    };
  });
}

export function parseResourceDataset(value: unknown): ResourceItem[] {
  if (!Array.isArray(value)) {
    throw new Error('รูปแบบไฟล์ทะเบียนสรรพกำลังไม่ถูกต้อง');
  }

  return value.map((item, index) => {
    const context = `รายการสรรพกำลังลำดับ ${index + 1}`;
    if (!isRecord(item)) throw new Error(`${context} ไม่ใช่ object`);
    if (item.demoStatus !== true) {
      throw new Error(`${context}: พบรายการที่ไม่ได้ระบุว่าเป็นข้อมูล Demo`);
    }

    const resource: ResourceItem = {
      id: requiredString(item, 'id', context),
      name: requiredString(item, 'name', context),
      kind: requiredString(item, 'kind', context),
      areaName: requiredString(item, 'areaName', context),
      status: requiredString(item, 'status', context),
    };
    const owner = optionalString(item, 'owner');
    const spec = optionalString(item, 'spec');
    const checkedAt = optionalString(item, 'checkedAt');
    const latitude = optionalNumber(item, 'latitude');
    const longitude = optionalNumber(item, 'longitude');

    if (owner !== undefined) resource.owner = owner;
    if (spec !== undefined) resource.spec = spec;
    if (checkedAt !== undefined) resource.checkedAt = checkedAt;
    if (typeof item.locationVerified === 'boolean') {
      resource.locationVerified = item.locationVerified;
    }
    resource.latitude = latitude;
    resource.longitude = longitude;

    return resource;
  });
}
