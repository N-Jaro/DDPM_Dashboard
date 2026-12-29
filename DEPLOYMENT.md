# Deployment Guide — DDPM Khon Kaen Drought Platform (v2)

This guide explains how to deploy the **DDPM Khon Kaen Drought Monitoring & Resource Management Platform** onto a **new Linux server** (production or staging) using Docker Compose.

---

## 1. Architecture Overview

The stack runs as 3 isolated Docker containers defined in `docker-compose.yml`:

| Container | Technology | Internal Port | Host Port | Purpose |
|---|---|---:|---:|---|
| `ddpm_v2_web` | Nginx 1.27 + React/Vite SPA | `80` | `${DDPM_WEB_PORT:-8080}` | Serves frontend, `/manual/`, `/templates/`, and proxies `/api/*` |
| `ddpm_v2_api` | Node 22 + Express + TypeScript | `4001` | *(internal only)* | REST API, JWT auth, Excel import, LINE OA webhook |
| `ddpm_v2_db` | PostGIS 16 (PostgreSQL 16) | `5432` | *(internal only)* | Persistent database (`ddpm_v2_pgdata` volume) |

Only `ddpm_v2_web` is exposed on the host. PostgreSQL and the API stay inside the private Docker bridge network (`ddpm_v2_net`).

---

## 2. Server Prerequisites

- **OS:** Linux (Ubuntu 22.04/24.04 LTS, Debian 12, or RHEL/Rocky 9)
- **Hardware (minimum):** 2 vCPU, 4 GB RAM, 20 GB free disk
- **Software:**
  - Docker Engine (`24+`) & Docker Compose plugin (`docker compose version`)
  - Git
- **Network / Firewall:**
  - Outbound internet access during build (Docker Hub, npm registry) and runtime (map tiles, LINE API)
  - Inbound HTTPS (`443`) + HTTP (`80`) if using a domain + reverse proxy, **or** outbound only if using a Cloudflare Tunnel

### Quick Docker Install (Ubuntu/Debian)

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
# Log out and log back in, then verify:
docker --version
docker compose version
```

---

## 3. Fresh Server Deployment

### Step 1: Clone the Repository

```bash
git clone <YOUR_GIT_REPO_URL> ~/ddpm-dashboard
cd ~/ddpm-dashboard
git checkout v2-drought-platform
```

### Step 2: Create the `.env` File

Create `.env` in the repository root (`~/ddpm-dashboard/.env`). **Never commit `.env` to Git.**

Generate strong random secrets first:

```bash
openssl rand -hex 32   # use for JWT_SECRET
openssl rand -hex 20   # use for POSTGRES_PASSWORD
```

Then create `.env`:

```dotenv
# --- Database ---
POSTGRES_DB=ddpm_drought
POSTGRES_USER=ddpm
POSTGRES_PASSWORD=<STRONG_RANDOM_DB_PASSWORD>

# --- Security ---
JWT_SECRET=<STRONG_64_CHAR_HEX_SECRET>

# --- Web Port & Public URL ---
# Use 8080 if putting Nginx/Caddy/Cloudflare Tunnel in front,
# or 80 if this server hosts only this site directly over HTTP.
DDPM_WEB_PORT=8080
PUBLIC_WEB_URL=https://drought.example.go.th

# --- LINE Official Account (Optional — leave blank if not using LINE OA) ---
LINE_CHANNEL_SECRET=
LINE_CHANNEL_ACCESS_TOKEN=
# Keep "false" for LINE Free Tier (0 THB/month, uses free Reply API only)
LINE_ENABLE_PUSH=false
```

> **Note:** `PUBLIC_WEB_URL` is used by the LINE OA bot to generate links to the public report form (`/line-report`) and dashboard. Always set it to the server's real HTTPS domain (no trailing slash).

### Step 3: Build and Start the Stack

```bash
docker compose up -d --build
```

Docker will:
1. Start `ddpm_v2_db` (PostGIS 16) and wait until PostgreSQL is healthy.
2. Build and start `ddpm_v2_api`. On **first boot with an empty database**, the API automatically runs schema migrations and seeds the 26 Khon Kaen districts, 199 subdistricts, village coordinates, and initial accounts.
3. Build the React frontend (`ddpm_v2_web`) and start Nginx.

### Step 4: Verify Services

```bash
docker compose ps
curl -s http://127.0.0.1:8080/api/health
```

Expected response:

```json
{"ok":true,"service":"ddpm-khonkaen-drought-v2-api"}
```

Open `http://<SERVER_IP>:8080/` in a browser to verify the login page loads.

---

## 4. HTTPS & Domain Configuration (Production)

HTTPS is **required** for:
- LINE OA Webhook (`/api/webhooks/line`)
- Browser GPS location (`navigator.geolocation`) on mobile phones
- Clipboard copy (`navigator.clipboard`) for invite links

Choose **one** of the two options below.

### Option A: Nginx Reverse Proxy + Let's Encrypt (Server with Public IP & Domain)

Install Nginx and Certbot on the host:

```bash
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx
```

Create `/etc/nginx/sites-available/ddpm-drought`:

```nginx
server {
    listen 80;
    server_name drought.example.go.th;

    # Allow base64 photo uploads (issues & resources) up to 10 MB
    client_max_body_size 10M;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

Enable the site and issue an SSL certificate:

```bash
sudo ln -s /etc/nginx/sites-available/ddpm-drought /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d drought.example.go.th
```

### Option B: Cloudflare Named Tunnel (Server Behind NAT / No Public IP)

If the server is inside a government/university LAN without inbound port 443:

1. Create a Named Tunnel in the [Cloudflare Zero Trust Dashboard](https://one.dash.cloudflare.com/) (**Networks → Tunnels**) and point a public hostname (e.g., `drought.example.go.th`) to `http://ddpm_v2_web:80`.
2. Run `cloudflared` on the same Docker network (`ddpm_v2_net`):

```bash
docker run -d \
  --name ddpm_v2_tunnel \
  --restart unless-stopped \
  --network ddpm-drought-v2_ddpm_v2_net \
  cloudflare/cloudflared:latest \
  tunnel --no-autoupdate run --token <YOUR_CLOUDFLARE_TUNNEL_TOKEN>
```

> Avoid Cloudflare *Quick Tunnels* (`trycloudflare.com`) in production because the URL changes every restart.

---

## 5. LINE Official Account Setup (Optional)

1. In [LINE Developers Console](https://developers.line.biz/), open your Messaging API channel.
2. Copy **Channel secret** → `LINE_CHANNEL_SECRET` and **Channel access token (long-lived)** → `LINE_CHANNEL_ACCESS_TOKEN` into `.env`.
3. Set `PUBLIC_WEB_URL` in `.env` to your HTTPS domain, then recreate the API container:
   ```bash
   docker compose up -d ddpm_v2_api
   ```
4. In LINE Developers Console → **Messaging API**:
   - **Webhook URL:** `https://drought.example.go.th/api/webhooks/line`
   - Click **Verify** (should return `200 OK`) and turn **Use webhook** ON.
   - In LINE Official Account Manager → **Response settings**, disable auto-reply messages so only the bot replies.
5. Keep `LINE_ENABLE_PUSH=false` to stay on the **Free Tier (฿0/month)** using Reply Tokens only.

---

## 6. Production Go-Live Security Checklist

Before opening the new server to real officers:

1. **Change default passwords immediately:** Log in as `superadmin` (`ddpm1234` on a fresh seed) and reset passwords for `superadmin`, `admin`, and `executive` via **จัดการผู้ใช้งาน (`/users`)**.
2. **Disable or remove demo accounts** (`amphoe_banphai`, `tambon_dongkheng`, etc.) in `/users` so only real officers have active accounts.
3. **Clear demo issues/resources (if starting with a clean slate):**
   ```bash
   docker exec -it ddpm_v2_db psql -U ddpm -d ddpm_drought -c \
     "TRUNCATE TABLE issue_updates, resource_history, drought_issues, resources RESTART IDENTITY CASCADE;"
   ```
   *(This keeps all 26 districts, 199 subdistricts, and user accounts intact.)*
4. **Onboard real officers:** Use **สร้างลิงก์เชิญเฉพาะพื้นที่ + QR Code** in `/users` (or import via CSV) and import real equipment/water sources using **นำเข้า Excel** (`/templates/ddpm_resources_template.xlsx`) on the Resources page.

---

## 7. Updating & Redeploying

To deploy newer commits on the server without losing database data:

```bash
cd ~/ddpm-dashboard
git pull origin v2-drought-platform
docker compose up -d --build
```

The `ddpm_v2_pgdata` Docker volume persists across container rebuilds.

---

## 8. Database Backup, Restore & Server Migration

### Create a Backup

```bash
mkdir -p ~/backups
docker exec ddpm_v2_db pg_dump -U ddpm -d ddpm_drought -F c -f /tmp/ddpm_backup.dump
docker cp ddpm_v2_db:/tmp/ddpm_backup.dump ~/backups/ddpm_$(date +%Y%m%d_%H%M).dump
```

### Automated Daily Backup (Cron)

Run `crontab -e` and add (runs daily at 02:00, keeps last 14 days):

```cron
0 2 * * * docker exec ddpm_v2_db pg_dump -U ddpm -d ddpm_drought -F c > $HOME/backups/ddpm_$(date +\%Y\%m\%d).dump && find $HOME/backups -name "ddpm_*.dump" -mtime +14 -delete
```

### Migrate Data from an Existing Server to the New Server

1. **On the old server:** export the database:
   ```bash
   docker exec ddpm_v2_db pg_dump -U ddpm -d ddpm_drought --clean --if-exists > ddpm_migration.sql
   ```
2. **Copy to the new server:**
   ```bash
   scp ddpm_migration.sql user@<NEW_SERVER_IP>:~/ddpm-dashboard/
   ```
3. **On the new server** (after `docker compose up -d ddpm_v2_db` is healthy):
   ```bash
   docker compose stop ddpm_v2_api
   docker exec -i ddpm_v2_db psql -U ddpm -d ddpm_drought < ~/ddpm-dashboard/ddpm_migration.sql
   docker compose start ddpm_v2_api
   ```

---

## 9. Troubleshooting

| Symptom | Cause & Fix |
|---|---|
| `npm ci` fails during `ddpm_v2_web` build | `package.json` and `package-lock.json` out of sync. Run `docker run --rm -v "$PWD:/app" -w /app node:22-alpine npm install --package-lock-only` then rebuild. |
| Port `8080` already in use | Change `DDPM_WEB_PORT=8081` (or any free port) in `.env` and run `docker compose up -d`. |
| `413 Request Entity Too Large` when uploading photos | Increase `client_max_body_size 10M;` in your host Nginx reverse proxy config (and `nginx.conf` if needed). |
| GPS button fails on mobile | Site must be served over **HTTPS** (`https://...`); browsers block geolocation on plain HTTP. |
| LINE Webhook returns `401` | `LINE_CHANNEL_SECRET` in `.env` does not match LINE Developers Console. Update `.env` and run `docker compose up -d ddpm_v2_api`. |
| Inspect live logs | `docker compose logs -f ddpm_v2_api` or `docker compose logs -f ddpm_v2_web` |
