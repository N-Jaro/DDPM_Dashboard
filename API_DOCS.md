# DDPM Khon Kaen Drought Platform — External Data API Documentation (v1)

Read-only REST API for external government agencies, BI dashboards, GIS platforms, and partner services to consume real-time Khon Kaen drought situation data, equipment inventories, and raw water source levels.

---

## 1. Base URL

```text
https://<YOUR_DOMAIN>/api/v1
```

*(Example staging/LAN URL: `http://10.198.110.47:8080/api/v1`)*

All responses are UTF-8 JSON (`Content-Type: application/json`).

---

## 2. Authentication & Security

Access is strictly controlled by the **Super Admin** via API Keys (issued under **จัดการผู้ใช้งาน → API Keys**).

Pass your API key in **either** header:

```http
X-API-Key: ddpm_live_<your_48_char_hex_key>
```

or:

```http
Authorization: Bearer ddpm_live_<your_48_char_hex_key>
```

### Security Rules
- **Never expose API keys in browser/frontend JavaScript or public Git repos.** Call this API from your backend/server or ETL job.
- **Keys are stored as SHA-256 hashes** on our server. The full key is shown only once at creation; if lost, request a new key from the Super Admin.
- **Audit Logging:** Every request (endpoint, HTTP status, IP, latency) is logged and visible to the Super Admin.
- **Instant Revocation:** The Super Admin can disable, delete, or expire any key at any time.

---

## 3. Access Scopes & PDPA Compliance

Each API key is granted one or more scopes:

| Scope | Grants Access To |
|---|---|
| `summary:read` | `GET /api/v1/summary` (province/district KPI aggregates) |
| `areas:read` | `GET /api/v1/districts`, `GET /api/v1/subdistricts` |
| `issues:read` | `GET /api/v1/issues`, `GET /api/v1/issues/:id` |
| `resources:read` | `GET /api/v1/resources`, `GET /api/v1/resources/:id` |
| `pii:read` | **Optional (PDPA-restricted):** Includes `reporter_phone`, `reporter_line_id`, `owner_contact_phone`, `owner_contact_line_id`. **Omitted by default** unless explicitly granted by Super Admin. |

### Optional District Lock
A key may be restricted to a single district (`allowed_district_code`, e.g. `4010` for อ.บ้านไผ่). Requesting another `district_code` returns `403 district_out_of_scope`.

---

## 4. Rate Limiting

Each key has a configurable per-minute sliding-window limit (default **60 requests/minute**). Every response includes:

| Header | Description |
|---|---|
| `X-RateLimit-Limit` | Maximum requests allowed per 60-second window |
| `X-RateLimit-Remaining` | Remaining requests in the current window |
| `X-RateLimit-Reset` | Unix epoch timestamp (seconds) when capacity frees up |

Exceeding the limit returns **`429 Too Many Requests`**.

---

## 5. Standard Response Envelope & Errors

### Success Response
```json
{
  "ok": true,
  "meta": {
    "total": 20,
    "limit": 50,
    "offset": 0,
    "pii_included": false,
    "timestamp": "2026-12-30T02:00:00.000Z"
  },
  "data": [ ... ]
}
```

### Error Response
```json
{
  "ok": false,
  "error": "insufficient_scope",
  "required_scope": "issues:read",
  "message": "This API key does not have the required 'issues:read' scope."
}
```

| HTTP Status | Error Code | Meaning |
|---:|---|---|
| `400` | `invalid_issue_id` | Malformed path parameter |
| `401` | `missing_api_key` / `invalid_api_key` | Missing, malformed, or revoked key |
| `403` | `api_key_disabled` / `api_key_expired` | Key disabled or past expiration date |
| `403` | `insufficient_scope` | Key lacks the required scope for this endpoint |
| `403` | `district_out_of_scope` | Key is locked to another district |
| `404` | `not_found` | Requested issue or resource ID does not exist |
| `429` | `rate_limit_exceeded` | Rate limit exceeded; back off until `retry_after_epoch` |

---

## 6. Endpoints Reference

### 6.1 Key Health & Introspection
`GET /api/v1/health`  
**Scope:** *(any valid key)*

Verifies connectivity, active scopes, district lock, and rate limit.

```json
{
  "ok": true,
  "service": "ddpm-khonkaen-drought-api-v1",
  "timestamp": "2026-12-30T02:00:00.000Z",
  "client": {
    "name": "Khon Kaen Provincial BI",
    "organization": "สำนักงานจังหวัดขอนแก่น",
    "key_prefix": "ddpm_live_8f2a9c11",
    "scopes": ["summary:read", "areas:read", "issues:read", "resources:read"],
    "allowed_district_code": null,
    "rate_limit_per_min": 60
  }
}
```

---

### 6.2 KPI Summary
`GET /api/v1/summary`  
**Scope:** `summary:read`

**Query Parameters:**
| Param | Type | Description |
|---|---|---|
| `district_code` | string | Optional 4-digit district code (e.g. `4010`) |

**Example Response:**
```json
{
  "ok": true,
  "meta": {
    "district_code": null,
    "timestamp": "2026-12-30T02:00:00.000Z"
  },
  "data": {
    "issues": {
      "total_issues": 20,
      "active_issues": 17,
      "verified_active_issues": 14,
      "pending_verify_issues": 3,
      "critical_issues": 9,
      "verified_critical_issues": 7,
      "resolved_issues": 2,
      "affected_households": 1520,
      "affected_people": 4680,
      "fragile_population": 310
    },
    "resources": {
      "total_equipment": 64,
      "available_equipment": 45,
      "borrowed_equipment": 6,
      "in_use_equipment": 11,
      "maintenance_equipment": 2,
      "water_sources_count": 18
    }
  }
}
```

---

### 6.3 Districts (26 อำเภอ)
`GET /api/v1/districts`  
**Scope:** `areas:read`

Returns all 26 Khon Kaen districts (or only the locked district) with centroid coordinates and live active issue & equipment counts.

```json
{
  "ok": true,
  "meta": { "total": 26, "timestamp": "2026-12-30T02:00:00.000Z" },
  "data": [
    {
      "code": "4010",
      "name_th": "บ้านไผ่",
      "center_lat": 16.0604,
      "center_lng": 102.7312,
      "subdistrict_count": 10,
      "village_count": 116,
      "high_risk_villages": 24,
      "active_issues": 3,
      "owned_equipment": 5
    }
  ]
}
```

---

### 6.4 Subdistricts (199 ตำบล)
`GET /api/v1/subdistricts`  
**Scope:** `areas:read`

**Query Parameters:**
| Param | Type | Description |
|---|---|---|
| `district_code` | string | Optional filter by district code |

---

### 6.5 Drought Issues (List)
`GET /api/v1/issues`  
**Scope:** `issues:read`

**Query Parameters:**
| Param | Type | Default | Description |
|---|---|---|---|
| `status` | string | `all` | `active` (open + in_progress, excluding rejected), `open`, `in_progress`, `resolved` |
| `verification_status` | string | `all` | `pending`, `verified`, `rejected` |
| `severity` | string | `all` | `critical` (<7 days), `urgent` (7–15 days), `watch` (>15 days) |
| `district_code` | string | — | Filter by district code |
| `subdistrict_code` | string | — | Filter by 6-digit subdistrict code |
| `updated_since` | ISO-8601 | — | Return only issues updated at/after this timestamp (incremental sync) |
| `limit` | integer | `50` | Page size (`1`–`200`) |
| `offset` | integer | `0` | Pagination offset |

**Example Item in `data[]`:**
```json
{
  "id": 12,
  "title": "ถังประปาหมู่บ้านแห้งสนิท (ต.ดงเค็ง)",
  "description": "ต้องการรถบรรทุกน้ำ 12,000 ลิตร ด่วนที่สุด",
  "district_code": "4017",
  "district_name": "หนองสองห้อง",
  "subdistrict_code": "401706",
  "subdistrict_name": "ต.ดงเค็ง",
  "village_name": "บ.หนองช้างน้ำ ม. 4",
  "water_days_remaining": 2,
  "affected_households": 96,
  "affected_people": 288,
  "fragile_population": 21,
  "severity": "critical",
  "status": "open",
  "verification_status": "verified",
  "verified_at": "2026-12-28T09:15:00.000Z",
  "verification_note": "โทรยืนยันกับผู้ใหญ่บ้านแล้ว",
  "source_channel": "line",
  "latitude": 15.7412,
  "longitude": 102.7854,
  "reporter_name": "นายสมพงษ์ แก้วคำ (ผู้ใหญ่บ้าน)",
  "has_photo": true,
  "resolved_at": null,
  "resolution_note": "",
  "created_at": "2026-12-28T08:00:00.000Z",
  "updated_at": "2026-12-28T09:15:00.000Z",
  "assigned_resources": [
    {
      "id": "RES-M2X1A",
      "name": "รถผลิตน้ำดื่มเคลื่อนที่ ปภ.ขอนแก่น #02",
      "category": "vehicle",
      "kind": "รถผลิตน้ำดื่ม",
      "owner_name": "สำนักงาน ปภ. จังหวัดขอนแก่น",
      "owner_level": "province",
      "status": "borrowed"
    }
  ]
}
```
> `reporter_phone` and `reporter_line_id` are included **only** when the key has the `pii:read` scope.

---

### 6.6 Single Drought Issue (+ Status Timeline)
`GET /api/v1/issues/:id`  
**Scope:** `issues:read`

**Query Parameters:**
| Param | Type | Default | Description |
|---|---|---|---|
| `include_photo` | boolean | `false` | Set `true` to include base64 `photo_data` if attached |

Returns the issue object plus an `updates[]` array of chronological status changes.

---

### 6.7 Resources & Water Sources (List)
`GET /api/v1/resources`  
**Scope:** `resources:read`

**Query Parameters:**
| Param | Type | Default | Description |
|---|---|---|---|
| `category` | string | `all` | `vehicle`, `pump`, `machine`, `water_source`, `other` |
| `status` | string | `all` | `available`, `in_use`, `borrowed`, `in_transit`, `maintenance` |
| `district_code` | string | — | Matches either `owner_district_code` or `current_district_code` |
| `borrowed_only` | boolean | `false` | Set `true` to return only cross-area borrowed equipment |
| `updated_since` | ISO-8601 | — | Incremental sync filter |
| `limit` | integer | `50` | Page size (`1`–`200`) |
| `offset` | integer | `0` | Pagination offset |

**Example Item in `data[]`:**
```json
{
  "id": "WT6000-DOH-KK1-001",
  "name": "รถบรรทุกน้ำ (WT6000-DOH-KK1-001)",
  "category": "vehicle",
  "kind": "รถบรรทุกน้ำ",
  "spec": "6,000 ลิตร",
  "status": "available",
  "owner_level": "province",
  "owner_name": "แขวงทางหลวงขอนแก่นที่ 1",
  "owner_district_code": "4001",
  "owner_district_name": "เมืองขอนแก่น",
  "owner_subdistrict_code": null,
  "owner_subdistrict_name": null,
  "current_district_code": "4001",
  "current_district_name": "เมืองขอนแก่น",
  "current_subdistrict_code": null,
  "current_subdistrict_name": null,
  "current_location_label": "อ.เมืองขอนแก่น",
  "is_borrowed": false,
  "borrowed_by_org": null,
  "borrowed_issue_id": null,
  "borrowed_at": null,
  "expected_return_at": null,
  "latitude": 16.4419,
  "longitude": 102.836,
  "water_capacity_m3": null,
  "water_current_m3": null,
  "water_percent": null,
  "has_photo": true,
  "owner_contact_name": "ศูนย์ปฏิบัติการ ปภ.ขอนแก่น",
  "notes": "",
  "updated_at": "2026-12-28T10:00:00.000Z"
}
```
> `owner_contact_phone` and `owner_contact_line_id` are included **only** when the key has the `pii:read` scope.

---

### 6.8 Single Resource (+ Movement History)
`GET /api/v1/resources/:id`  
**Scope:** `resources:read`

**Query Parameters:**
| Param | Type | Default | Description |
|---|---|---|---|
| `include_photo` | boolean | `false` | Set `true` to include base64 `photo_data` if attached |

Returns the resource object plus a `history[]` array of borrow/assign/return events.

---

## 7. Quick-Start Code Examples

### cURL
```bash
# 1. Verify API key & scopes
curl -s -H "X-API-Key: ddpm_live_YOUR_KEY" \
  "https://<YOUR_DOMAIN>/api/v1/health"

# 2. Fetch active critical drought issues
curl -s -H "X-API-Key: ddpm_live_YOUR_KEY" \
  "https://<YOUR_DOMAIN>/api/v1/issues?status=active&severity=critical&limit=50"

# 3. Fetch available water trucks & pumps
curl -s -H "X-API-Key: ddpm_live_YOUR_KEY" \
  "https://<YOUR_DOMAIN>/api/v1/resources?category=vehicle&status=available"
```

### Python (`requests`)
```python
import requests

BASE_URL = "https://<YOUR_DOMAIN>/api/v1"
HEADERS = {"X-API-Key": "ddpm_live_YOUR_KEY"}

# Incremental sync: fetch issues updated since last run
resp = requests.get(
    f"{BASE_URL}/issues",
    headers=HEADERS,
    params={"status": "active", "updated_since": "2026-12-29T00:00:00Z", "limit": 100},
    timeout=15,
)
resp.raise_for_status()
payload = resp.json()

print(f"Total matching issues: {payload['meta']['total']}")
for issue in payload["data"]:
    print(issue["id"], issue["title"], f"{issue['water_days_remaining']} days left")
```

### JavaScript / Node.js (`fetch`)
```js
const BASE_URL = "https://<YOUR_DOMAIN>/api/v1";
const API_KEY = process.env.DDPM_API_KEY;

const res = await fetch(`${BASE_URL}/summary`, {
  headers: { "X-API-Key": API_KEY },
});
if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

const { data } = await res.json();
console.log("Active issues:", data.issues.active_issues);
console.log("Available equipment:", data.resources.available_equipment);
```

---

## 8. Recommended Sync Pattern for External Services

1. Poll `/api/v1/summary` every **5–15 minutes** for executive KPI cards.
2. For full issue/resource replication, store the `meta.timestamp` from your previous sync and pass it as `updated_since` on the next poll, paging with `limit=200&offset=...` until `offset + data.length >= meta.total`.
3. Cache `/api/v1/districts` and `/api/v1/subdistricts` daily (administrative boundaries rarely change).
