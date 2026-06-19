# Timeweb SMTP egress + comisio.ru mail DNS — runbook (TIMEWEB-SMTP-EGRESS-DNS-RUNBOOK-1)

**Recorded:** 2026-06-20 · Docs-only. Staging-focused. **Production email gate stays OFF.**
Related: AUTH-EMAIL-VERIFICATION-1, SMTP-SEND-HARDENING-1, COMISIO-MAIL-DNS-SETUP-1, SMTP-HTTP-API-FALLBACK-1.

## Problem summary
Email verification is implemented and signup no longer hangs (SMTP send is fire-and-forget with bounded timeouts). But the actual send through Timeweb SMTP fails on the staging backend with a connection timeout, so verification emails are never delivered. The production gate must stay OFF until sending **and** deliverability are solved.

## Current blocking log (staging backend, no secrets)
```
[email] verification email send failed (code=ETIMEDOUT, no token logged)
```

## Confirmed facts
- SMTP env is read by the backend (the code attempts the send → ETIMEDOUT, not "SMTP not configured").
- `smtp.timeweb.ru` resolves to `176.57.223.7/12/13`.
- From an **external host**, TCP **587 / 465 / 25 all succeed** and TLS is valid (TLSv1.3, cert `CN=*.timeweb.ru`) on both 465 (implicit) and 587 (STARTTLS).
- The **staging backend** gets `ETIMEDOUT` to the same server.
- `comisio.ru` has **no MX / SPF / DKIM / DMARC** records (A = `217.18.60.125`).
- **Likely root cause:** outbound SMTP egress is **blocked from the staging host/VPS** (Timeweb Cloud blocks outbound SMTP by default). To be confirmed by the in-container test below.
- Missing mail DNS is a **separate** deliverability blocker — it does NOT cause ETIMEDOUT.

## Step 1 — Confirm egress from INSIDE the staging backend container
Coolify → staging backend → Exec/Terminal. No credentials needed; nothing prints secrets.
```sh
# DNS
getent hosts smtp.timeweb.ru || nslookup smtp.timeweb.ru

# TCP 587
nc -vz -w 10 smtp.timeweb.ru 587 || (timeout 10 bash -c '</dev/tcp/smtp.timeweb.ru/587' && echo open || echo timeout)

# TCP 465
nc -vz -w 10 smtp.timeweb.ru 465 || (timeout 10 bash -c '</dev/tcp/smtp.timeweb.ru/465' && echo open || echo timeout)

# Optional TLS (if openssl present)
openssl s_client -starttls smtp -connect smtp.timeweb.ru:587 -servername smtp.timeweb.ru -brief </dev/null
openssl s_client -connect smtp.timeweb.ru:465 -servername smtp.timeweb.ru -brief </dev/null
```
Report only: open/success · timeout · refused · DNS-failed · TLS-failed · no-tool. **Do NOT authenticate with SMTP credentials in these commands.**

## Step 2 — Interpret the result
| Observation | Conclusion | Action |
|---|---|---|
| **Both 587 & 465 timeout** | Egress block **confirmed** | Send the Timeweb support message (Step 3); consider the HTTPS-API fallback (SMTP-HTTP-API-FALLBACK-1) |
| **One port opens** | That port is allowed | Set staging `SMTP_PORT` to it (587=STARTTLS, 465=implicit TLS — code supports both), re-test signup |
| **TCP opens but TLS fails** | TLS config/cert issue | Report the openssl category (no secrets); revisit `secure`/servername |
| **TCP+TLS open but app still ETIMEDOUT** | Runtime/env/nodemailer mismatch | Re-check `SMTP_HOST`/`SMTP_PORT` in the running env |

## Step 3 — Timeweb support message (Russian; no password)
> Здравствуйте. У нас сервер/VPS с IP **217.18.60.125**. Приложение должно отправлять транзакционные письма подтверждения email через **smtp.timeweb.ru**. Из контейнера приложения соединение на **smtp.timeweb.ru:587** и **:465** завершается ошибкой **ETIMEDOUT** (при этом сервер доступен с внешних хостов, TLS валиден). Пожалуйста, проверьте и **откройте исходящие SMTP-подключения с этого сервера на порты 465 и 587**, либо подскажите корректный способ отправки транзакционной почты с Timeweb Cloud. Спасибо.

Include: server IP `217.18.60.125`, host `smtp.timeweb.ru`, ports 465/587, error `ETIMEDOUT`, purpose (transactional email verification). **No SMTP password.** If staging's egress IP differs from `217.18.60.125`, substitute the correct IP (the Step 1 run is from the right place regardless).

## Step 4 — DNS deliverability checklist for comisio.ru
Needed regardless of egress fix (and for any provider). Copy EXACT values from the Timeweb mail panel — see COMISIO-MAIL-DNS-SETUP-1.
- **MX** — only if comisio.ru should receive mail (send-only still needs SPF/DKIM).
- **SPF (TXT @ comisio.ru)** — Timeweb's exact value (e.g. `v=spf1 include:<timeweb-spf> ~all`).
- **DKIM (TXT)** — Timeweb's exact selector + key (`<selector>._domainkey.comisio.ru`).
- **DMARC (TXT @ `_dmarc.comisio.ru`)** — safe start: `v=DMARC1; p=none; rua=mailto:postmaster@comisio.ru` (create postmaster mailbox or omit `rua`).
- **Do NOT invent Timeweb MX/SPF/DKIM values.**

## Key distinction
- **`ETIMEDOUT` = network/egress** (TCP packets dropped). Fix via Timeweb egress unblock or an HTTPS-API provider.
- **Missing MX/SPF/DKIM/DMARC = deliverability** (spam/rejection by receivers). Does NOT cause ETIMEDOUT. Both must be fixed; they are independent.

## Production go / no-go
🔴 **NO-GO** for enabling `EMAIL_VERIFICATION_REQUIRED=true` in production until **both**:
1. Outbound email actually works (Timeweb SMTP egress opened **or** HTTPS-API provider integrated + tested), AND
2. comisio.ru SPF + DKIM (+ DMARC) are configured and verified.

Enabling now would lock out every new prod signup (no verification email reaches them).
