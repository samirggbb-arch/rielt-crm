# REG.RU Staging Deployment

> **Legacy / historical.** This documents the old REG.RU + PM2 + `test.evometr.ru` box. It is **not** the current
> stand. Current deploy is **Coolify**: `dev` → `https://staging.evometr.ru`, `main` → `https://comisio.ru` (RU VPS =
> backend/web/db; EU VPS = Telegram bot only). See `AGENTS.md` → "Deploy model" and `ENVIRONMENTS.md`. Kept for history.

## Current Stand

- Domain: `https://test.evometr.ru`
- Server IP: `195.24.71.224`
- OS: Ubuntu 24.04.3 LTS
- App path on server: `/var/www/rieltcrm`
- Frontend build path: `/var/www/rieltcrm/frontend/dist`
- Backend process: `rieltcrm-api` in PM2
- Backend local URL: `http://127.0.0.1:5001`
- Public API prefix: `https://test.evometr.ru/api`
- Supabase staging project ref: `ihqrsphquiomjljfvshj`
- Supabase staging URL: `https://ihqrsphquiomjljfvshj.supabase.co`

## What Was Configured

1. Created DNS A record:

   ```text
   test.evometr.ru -> 195.24.71.224
   ```

2. Installed server packages:

   ```text
   Node.js 22
   npm
   nginx
   pm2
   certbot
   python3-certbot-nginx
   git
   ufw
   curl
   gnupg
   ```

3. Added 2 GB swap:

   ```text
   /swapfile
   ```

4. Enabled firewall rules:

   ```text
   OpenSSH
   80/tcp
   443/tcp
   ```

5. Deployed project to:

   ```text
   /var/www/rieltcrm
   ```

6. Created server env files:

   ```text
   /var/www/rieltcrm/backend/.env
   /var/www/rieltcrm/frontend/.env.production
   ```

   These files contain real staging secrets and are not committed.

7. Installed dependencies and built the app:

   ```bash
   cd /var/www/rieltcrm
   npm install
   npm run build
   ```

8. Started backend with PM2:

   ```bash
   cd /var/www/rieltcrm/backend
   pm2 start dist/app.js --name rieltcrm-api
   pm2 startup systemd -u root --hp /root
   pm2 save
   ```

9. Configured nginx:

   ```text
   /etc/nginx/sites-available/rieltcrm
   /etc/nginx/sites-enabled/rieltcrm
   ```

   Routing:

   ```text
   /      -> /var/www/rieltcrm/frontend/dist
   /api/  -> http://127.0.0.1:5001/api/
   ```

10. Issued Let's Encrypt SSL:

    ```text
    Certificate: /etc/letsencrypt/live/test.evometr.ru/fullchain.pem
    Key: /etc/letsencrypt/live/test.evometr.ru/privkey.pem
    Expires: 2026-08-08
    ```

    Certbot auto-renewal is enabled by system timer.

## Useful Commands

Check backend:

```bash
curl https://test.evometr.ru/api/health
```

Check PM2:

```bash
pm2 status
pm2 logs rieltcrm-api
pm2 restart rieltcrm-api
```

Check nginx:

```bash
nginx -t
systemctl reload nginx
systemctl status nginx
```

Renew SSL manually if needed:

```bash
certbot renew --dry-run
```

## Manual Deploy Update

Until the project is connected to Git on the server, deploy updates by uploading a fresh source archive and then running:

```bash
cd /var/www/rieltcrm
npm install
npm run build
pm2 restart rieltcrm-api
nginx -t
systemctl reload nginx
```

## Supabase Auth Settings

In Supabase staging, set:

```text
Authentication -> URL Configuration

Site URL:
https://test.evometr.ru

Redirect URLs:
https://test.evometr.ru/auth/reset-password
```

## Security Follow-Ups

- Change the initial `root` password or switch to SSH key access.
- Rotate staging Supabase service role key before sharing broader access.
- For production, create a separate Supabase project and do not reuse staging keys.
