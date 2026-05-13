# ⚡ CRM ДЛЯ РИЭЛТОРОВ - ПОЛНОЕ ТЕХНИЧЕСКОЕ ЗАДАНИЕ В ТАБЛИЦЕ

## 📊 ТАБЛИЦА: ВСЕ 19 ЭКРАНОВ И ИХ ЭЛЕМЕНТЫ

| № | Экран | URL | Тип | Основные UI элементы | Функциональность | API Endpoints |
|---|-------|-----|-----|----------------------|------------------|----------------|
| **БЛОК 1: АУТЕНТИФИКАЦИЯ (5 экранов)** |
| 1 | Landing Page | `/` | Public | Hero, Features 3х3, Pricing 3 плана, CTA кнопки | Информационная страница | - |
| 2 | Sign Up | `/auth/signup` | Public | Full Name, Email, Company (опц), Password, Confirm, "Already have account?" link | Email validation (async), password strength indicator, автоматический login | `POST /api/auth/signup` |
| 3 | Sign In | `/auth/login` | Public | Email, Password, Show/Hide toggle, Remember Me checkbox, "Forgot password?" link | Rate limiting (5 попыток / 15 мин), remember 30 дней | `POST /api/auth/login` |
| 4 | Forgot Password | `/auth/forgot-password` | Public | Email input, "Send Reset Link" button, resend с countdown 60 сек (макс 3 раза) | Email validation, Supabase отправляет письмо автоматом | `POST /api/auth/forgot-password` |
| 5 | Reset Password | `/auth/reset-password?token=xxx` | Public | New Password, Confirm Password, password strength, "Reset Password" button | Token validation (24ч), редирект на login если истёк | `POST /api/auth/reset-password` |
| **БЛОК 2: DASHBOARD & ANALYTICS (1 экран)** |
| 6 | Dashboard | `/app/dashboard` | Private | Метрики 6 карточек (Total Deals, Revenue, Closed, Avg Deal, Conversion, Avg Days), Revenue LineChart 6 мес, Funnel (4 статуса) | Real-time метрики, cache 1ч для графиков | `GET /api/analytics` |
| **БЛОК 3: CLIENTS (3 экрана)** |
| 7 | Clients List | `/app/dashboard/clients` | Private | Таблица (Name, Phone, Email, Budget, Status), фильтр по Status, поиск по имени/email, pagination (20/страница), +Add кнопка | Сортировка, real-time поиск (debounce 300ms), Edit/Delete actions | `GET /api/clients?page=1&limit=20&status=hot&search=ivan` |
| 8 | Client Create | `/app/dashboard/clients/new` | Private | Form: Name*, Phone*, Email*, Budget, Status (dropdown), Notes (textarea) | Валидация в реал-тайме, Save (POST), Cancel | `POST /api/clients` |
| 9 | Client Edit | `/app/dashboard/clients/[id]` | Private | Form с заполненными данными из БД, Delete button | Save (PUT), Delete с confirm, Cancel | `PUT /api/clients/[id]`, `DELETE /api/clients/[id]` |
| **БЛОК 4: PROPERTIES (3 экрана)** |
| 10 | Properties List | `/app/dashboard/properties` | Private | Таблица (Address, Type, Price, Area, Status), фильтр по Type/Price, поиск, pagination, +Add кнопка | Thumbnail preview первого фото, Edit/Delete actions | `GET /api/properties?page=1&limit=20&type=apartment` |
| 11 | Property Create | `/app/dashboard/properties/new` | Private | Form: Address*, Type (dropdown)*, Price*, Area, Bedrooms, Bathrooms, Description, Status, Photo Upload (drag-drop, до 20 фото, 2MB каждое), preview gallery | Валидация, photo upload на Supabase Storage, Save (POST) | `POST /api/properties` |
| 12 | Property Edit | `/app/dashboard/properties/[id]` | Private | Форма с текущими данными, manage photos (удалить [x] иконкой), Delete button | Photo management (add/remove), Save (PUT), Delete | `PUT /api/properties/[id]`, `DELETE /api/properties/[id]` |
| **БЛОК 5: DEALS (3 экрана)** |
| 13 | Deals Kanban | `/app/dashboard/deals` | Private | 4 колонки (Inquiry, Viewing, Offer, Closed), карточки с Client Name, Property Address, Amount, Date, drag-drop между колонками, +Add Deal кнопка | Drag-drop меняет статус, click на карточку для редактирования, Delete с confirm, счётчик карточек в колонке | `GET /api/deals`, `PATCH /api/deals/[id]/status`, `DELETE /api/deals/[id]` |
| 14 | Deal Create | `/app/dashboard/deals/new` | Private | Form: Client (dropdown)*, Property (dropdown)*, Amount*, Commission %, Status (dropdown)*, Expected Close Date (date picker), Notes | Dropdown search, валидация, Save (POST) | `POST /api/deals` |
| 15 | Deal Edit | `/app/dashboard/deals/[id]` | Private | Форма с текущими данными, Delete button | Save (PUT), Delete с confirm | `PUT /api/deals/[id]`, `DELETE /api/deals/[id]` |
| **БЛОК 6: SETTINGS (4 экрана)** |
| 16 | Settings Account | `/app/settings/account` | Private | Full Name*, Email (readonly + [Change] link), Phone, Company Name*, Currency (dropdown RUB/USD/AED), Avatar upload/remove, User ID (readonly), Created/Last Login (readonly) | Save changes (PUT), avatar upload на Supabase Storage | `PUT /api/user/profile` |
| 17 | Settings Security | `/app/settings/security` | Private | [Change Password] button, 2FA (Enable/Disable), API Key (hide/show/copy/regenerate), Connected Apps (Telegram status), Active Sessions | Modal для change password, confirm для regenerate, disconnect Telegram | `POST /api/auth/change-password`, `POST /api/user/api-key/regenerate`, `DELETE /api/integrations/telegram`, `POST /api/auth/logout-all-devices` |
| 18 | Settings Billing | `/app/settings/billing` | Private | Current Plan (Starter/Pro/Enterprise), Price, Features list, Next billing date, Payment method (last 4 digits), [Upgrade to Pro], Plan comparison table, Billing history, [Download Invoice] | Redirect к Stripe checkout (POST), display invoices, stripe webhook handling | `GET /api/billing/plan`, `GET /api/billing/invoices`, `POST /api/stripe/checkout-session` |
| 19 | Settings Integrations | `/app/settings/integrations` | Private | Telegram Bot (status Connected/Not, @botname, features list, [Setup Guide] [Disconnect]), API Documentation (base URL, API key show/hide, [View Docs]) | Display Telegram status, disconnect button, show API key for 5 сек | `GET /api/integrations/telegram/status`, `DELETE /api/integrations/telegram` |

---

## 🏗️ ДЕТАЛЬНОЕ ТЗ ПО КАЖДОМУ МОДУЛЮ

### МОДУЛЬ 1: AUTHENTICATION

#### SIGN UP FORM (`/auth/signup`)
```
┌────────────────────────────────────┐
│ Full Name*                         │
│ [________________________]          │
│ ✓ min 2, max 100 chars            │
│                                    │
│ Email*                             │
│ [________________________]          │
│ ✗ Invalid email OR                 │
│ ⚠️ Email already registered        │
│                                    │
│ Company Name (optional)            │
│ [________________________]          │
│ max 100 chars                      │
│                                    │
│ Password*                          │
│ [________________________] 👁️       │
│ ████░░░░░ 8/12 chars (Good)       │
│ • 8+ characters ✓                  │
│ • Uppercase letter ✓               │
│ • Number ✗                         │
│                                    │
│ Confirm Password*                  │
│ [________________________] 👁️       │
│ ✓ Passwords match                  │
│                                    │
│ [Create Account]                   │
│ Already have account? Sign In      │
└────────────────────────────────────┘

API: POST /api/auth/signup
Request: { fullName, email, password, companyName? }
Response: { user: {...}, token: JWT }
```

#### SIGN IN FORM (`/auth/login`)
```
┌────────────────────────────────────┐
│ Email*                             │
│ [________________________]          │
│                                    │
│ Password*                          │
│ [________________________] 👁️ Show  │
│                                    │
│ ☐ Remember me                      │
│                                    │
│ [Sign In]                          │
│                                    │
│ Forgot password? Reset it          │
│ Don't have account? Sign Up        │
└────────────────────────────────────┘

API: POST /api/auth/login
Request: { email, password, rememberMe? }
Response: { user, token, expiresIn }

SECURITY:
• Rate limiting: 5 попыток / 15 мин
• Remember Me = 30-day cookie
• Generic error: "Invalid email or password"
```

#### FORGOT PASSWORD FLOW
```
STEP 1: Email input (`/auth/forgot-password`)
┌────────────────────────────────────┐
│ Enter your email address           │
│                                    │
│ Email*                             │
│ [________________________]          │
│                                    │
│ [Send Reset Link]                  │
│ [Back to Sign In]                  │
└────────────────────────────────────┘

STEP 2: Email sent confirmation
┌────────────────────────────────────┐
│ ✓ Check your email                 │
│                                    │
│ We've sent reset link to           │
│ your@email.com                     │
│ Valid for 24 hours                 │
│                                    │
│ Didn't receive?                    │
│ [Resend] (disabled 60s countdown)  │
│ Max 3 resends per request          │
│                                    │
│ [Back to Sign In]                  │
└────────────────────────────────────┘

API: POST /api/auth/forgot-password
Request: { email }
Response: { success, message }
Note: Supabase отправляет email автоматом
```

#### RESET PASSWORD FORM (`/auth/reset-password?token=xxx`)
```
┌────────────────────────────────────┐
│ Create New Password                │
│                                    │
│ New Password*                      │
│ [________________________] 👁️       │
│ ███████░░░ 10/12 (Good)           │
│                                    │
│ Confirm Password*                  │
│ [________________________] 👁️       │
│ ✓ Passwords match                  │
│                                    │
│ [Reset Password]                   │
│ [Back to Sign In]                  │
└────────────────────────────────────┘

API: POST /api/auth/reset-password
Request: { token, newPassword }
Response: { success, message }

ERROR HANDLING:
• "Invalid or expired token" → redirect /forgot-password
• Token valid 24 hours only
```

---

### МОДУЛЬ 2: DASHBOARD

#### METRICS ROW (6 cards)
```
┌──────────┐ ┌──────────┐ ┌──────────┐
│Total     │ │Total Rev │ │Closed    │
│Deals     │ │          │ │Deals     │
│   12     │ │$450,000  │ │   8      │
│(month)   │ │(month)   │ │(month)   │
└──────────┘ └──────────┘ └──────────┘
┌──────────┐ ┌──────────┐ ┌──────────┐
│Avg Deal  │ │Conversion│ │Avg Days  │
│Size      │ │Rate      │ │to Close  │
│$37,500   │ │  66.7%   │ │   18     │
│(all)     │ │(Inquiry→$)│ │(all)     │
└──────────┘ └──────────┘ └──────────┘

METRICS SOURCE:
• Total Deals = COUNT(deals) WHERE created_at >= start_of_month
• Total Revenue = SUM(deals.amount) WHERE created_at >= start_of_month
• Closed Deals = COUNT(deals) WHERE status='closed' AND created_at >= start_of_month
• Avg Deal Size = AVG(deals.amount) - cache 1h
• Conversion Rate = closed/inquiry * 100 - cache 1h
• Avg Days = AVG(DATEDIFF(closed_date, created_date)) - cache 1h
```

#### REVENUE CHART (LineChart, 6 months)
```
API: GET /api/analytics
Response: {
  revenueChart: [
    { date: "2025-05-01", revenue: 15000 },
    { date: "2025-05-02", revenue: 22000 },
    ...
  ]
}
Library: Recharts (LineChart with responsive tooltip)
```

#### FUNNEL DISPLAY (4 statuses)
```
API: GET /api/analytics
Response: {
  funnel: {
    inquiry: 20,
    viewing: 12,
    offer: 5,
    closed: 8
  }
}
Display: Bar chart or stacked bar
```

---

### МОДУЛЬ 3: CLIENTS

#### CLIENTS TABLE
```
┌─────────────────────────────────────────────────┐
│ Clients                        [+ Add Client]   │
├─────────────────────────────────────────────────┤
│ Filter: Status [All ▼] | Search: [_________]   │
├─────────────────────────────────────────────────┤
│ Name        │ Phone      │ Email    │ Budget Status
├─────────────────────────────────────────────────┤
│ Ivan P.     │ +7 912 ... │ ivan@... │ $150K Hot
│                          [Edit] [Delete]
│ Maria S.    │ +7 911 ... │ maria@.. │ $200K Warm
│                          [Edit] [Delete]
│ Alex V.     │ +7 910 ... │ alex@... │ $100K Cold
│                          [Edit] [Delete]
│
│ Showing 1-20 of 47 | [< Prev] [Page 1] [Next >]
└─────────────────────────────────────────────────┘

FEATURES:
✓ Sorting: Name, Date, Status, Budget (click header)
✓ Filter: Status dropdown (Hot/Warm/Cold/Closed/All)
✓ Search: Real-time debounce 300ms on name/email
✓ Pagination: 20 per page
✓ Actions: Edit (→ /clients/[id]), Delete (confirm)

API: GET /api/clients?page=1&limit=20&status=hot&search=ivan
Response: { data: [...], pagination: { page, limit, total, totalPages } }
```

#### CLIENT CREATE/EDIT FORM
```
┌──────────────────────────────────┐
│ Create New Client                │
├──────────────────────────────────┤
│ Full Name*                       │
│ [______________________]         │
│ ✓ 2-100 chars                    │
│                                  │
│ Phone*                           │
│ [______________________]         │
│ E.164 format: +7 (999) 999-9999 │
│                                  │
│ Email*                           │
│ [______________________]         │
│ Valid email required             │
│                                  │
│ Budget                           │
│ [______________________] USD      │
│ Optional, max 999,999,999        │
│                                  │
│ Status*                          │
│ [Hot ▼]                          │
│ • Hot (ready to buy, active)     │
│ • Warm (interested)              │
│ • Cold (early stage)             │
│ • Closed (deal done)             │
│                                  │
│ Notes                            │
│ [                              ] │
│ Additional info (max 500 chars)  │
│                                  │
│ [Save Client] [Cancel] [Delete*] │
│ * Only in edit mode              │
└──────────────────────────────────┘

API (CREATE): POST /api/clients
Request: { name, phone, email, budget?, status, notes? }
Response: { id, ...client }

API (UPDATE): PUT /api/clients/[id]
Request: { name, phone, email, budget?, status, notes? }
Response: { id, ...client }

API (DELETE): DELETE /api/clients/[id]
Response: { success: true }
```

---

### МОДУЛЬ 4: PROPERTIES

#### PROPERTIES TABLE
```
┌─────────────────────────────────────────────────┐
│ Properties                    [+ Add Property]  │
├─────────────────────────────────────────────────┤
│ Filter: Type [All ▼] Price [$0-∞] Search: []   │
├─────────────────────────────────────────────────┤
│ Address        │ Type     │ Price    │ Area Status
├─────────────────────────────────────────────────┤
│ [thumb]        │          │          │
│ Lenina St 50   │Apartment │$150,000  │ 85m² Active
│ [Edit] [Delete]
│ [thumb]        │          │          │
│ Arbat Ave 10   │House     │$250,000  │200m² Active
│ [Edit] [Delete]
│
│ Showing 1-20 of 47
└─────────────────────────────────────────────────┘

FEATURES:
✓ Thumbnail: первое фото в таблице
✓ Фильтры: Type (Apartment/House/Commercial), Price range
✓ Поиск: По адресу
✓ Pagination: 20 per page

API: GET /api/properties?page=1&limit=20&type=apartment&minPrice=0&maxPrice=1000000&search=lenina
```

#### PROPERTY CREATE/EDIT FORM
```
┌──────────────────────────────────┐
│ Create New Property              │
├──────────────────────────────────┤
│ Address*                         │
│ [______________________]         │
│                                  │
│ Type*                            │
│ [Apartment ▼]                    │
│ • Apartment                      │
│ • House                          │
│ • Commercial                     │
│                                  │
│ Price*                           │
│ [______________________] USD      │
│                                  │
│ Area (sqm)                       │
│ [______________________]         │
│                                  │
│ Bedrooms [__] Bathrooms [__]     │
│                                  │
│ Description                      │
│ [                              ] │
│ Property details (optional)      │
│                                  │
│ Status*                          │
│ [Available ▼]                    │
│ • Available                      │
│ • Sold                           │
│ • Rented                         │
│                                  │
│ Photos Upload                    │
│ [Drag files or click to upload]  │
│ Max 20 photos, 2MB each          │
│                                  │
│ Gallery Preview:                 │
│ [Thumb1] [Thumb2] [Thumb3]      │
│   [x]      [x]      [x]         │
│                                  │
│ [Save] [Cancel] [Delete*]        │
└──────────────────────────────────┘

PHOTO UPLOAD:
• Drag-drop или click
• Загрузить на Supabase Storage
• Сохранить URLs в JSONB поле
• Max 20 фото × 2MB каждое
• Preview thumbnails 100×100px

API (CREATE): POST /api/properties
Request: { address, type, price, area?, bedrooms?, bathrooms?, description?, status, photos[] }
Response: { id, ...property }

API (UPDATE): PUT /api/properties/[id]
Request: { address, type, price, area?, bedrooms?, bathrooms?, description?, status, photos[] }
Response: { id, ...property }

API (DELETE): DELETE /api/properties/[id]
Response: { success: true }
```

---

### МОДУЛЬ 5: DEALS

#### KANBAN BOARD
```
┌─────────────┬─────────────┬─────────────┬─────────────┐
│ INQUIRY     │ VIEWING     │ OFFER       │ CLOSED      │
├─────────────┼─────────────┼─────────────┼─────────────┤
│ ┌─────────┐ │ ┌─────────┐ │ ┌─────────┐ │ ┌─────────┐ │
│ │Ivan P.  │ │ │Maria S. │ │ │Alex V.  │ │ │Pavel S. │ │
│ │Lenina50 │ │ │Arbat10  │ │ │Pushkin5 │ │ │Hermiit  │ │
│ │$150K    │ │ │$200K    │ │ │$180K    │ │ │$195K    │ │
│ │3d ago   │ │ │1d ago   │ │ │pending  │ │ │closed5d │ │
│ │[E][D]   │ │ │[E][D]   │ │ │[E][D]   │ │ │[E][D]   │ │
│ └─────────┘ │ └─────────┘ │ └─────────┘ │ └─────────┘ │
│             │             │             │             │
│ ┌─────────┐ │ ┌─────────┐ │ ┌─────────┐ │ ┌─────────┐ │
│ │Dmitry P.│ │ │Olga S.  │ │ │(empty)  │ │ │(8 more) │ │
│ │Tverskaya│ │ │Nevsky   │ │ │         │ │ │...      │ │
│ │$175K    │ │ │$210K    │ │ │         │ │ │         │ │
│ │5d ago   │ │ │2d ago   │ │ │         │ │ │         │ │
│ │[E][D]   │ │ │[E][D]   │ │ │         │ │ │         │ │
│ └─────────┘ │ └─────────┘ │ └─────────┘ │ └─────────┘ │
│             │             │             │             │
│ 8 cards     │ 5 cards     │ 3 cards     │ 12 cards    │
└─────────────┴─────────────┴─────────────┴─────────────┘
[+ Add Deal]

FEATURES:
✓ 4 колонки: Inquiry, Viewing, Offer, Closed
✓ Drag-drop карточку → меняет статус (PATCH)
✓ Click на карточку → edit form
✓ Delete [D] → confirm + DELETE
✓ Счётчик карточек в каждой колонке

API (GET): GET /api/deals
Response: [{ id, clientId, propertyId, status, amount, commission, expectedCloseDate, createdAt, client, property }]

API (PATCH STATUS): PATCH /api/deals/[id]/status
Request: { status: "inquiry" | "viewing" | "offer" | "closed" }
Response: { id, ...deal }

API (DELETE): DELETE /api/deals/[id]
Response: { success: true }
```

#### DEAL CREATE/EDIT FORM
```
┌──────────────────────────────────┐
│ Create New Deal                  │
├──────────────────────────────────┤
│ Client*                          │
│ [Select Client ▼]                │
│ Search... (type to filter)       │
│ • Ivan Petrov (Hot)              │
│ • Maria Sidorova (Warm)          │
│                                  │
│ Property*                        │
│ [Select Property ▼]              │
│ Search... (type to filter)       │
│ • Lenina St 50 ($150K)           │
│ • Arbat Ave 10 ($250K)           │
│                                  │
│ Amount*                          │
│ [______________________] USD      │
│                                  │
│ Commission %                     │
│ [__________] %                   │
│ (e.g., 2.5 for 2.5%)            │
│                                  │
│ Status*                          │
│ [Inquiry ▼]                      │
│ • Inquiry                        │
│ • Viewing                        │
│ • Offer                          │
│ • Closed                         │
│                                  │
│ Expected Close Date              │
│ [__/__/____] (date picker)       │
│                                  │
│ Notes                            │
│ [                              ] │
│                                  │
│ [Save Deal] [Cancel] [Delete*]   │
└──────────────────────────────────┘

API (CREATE): POST /api/deals
Request: { clientId, propertyId, amount, commissionPercentage?, status, expectedCloseDate?, notes? }
Response: { id, ...deal }

API (UPDATE): PUT /api/deals/[id]
Request: { clientId, propertyId, amount, commissionPercentage?, status, expectedCloseDate?, notes? }
Response: { id, ...deal }
```

---

### МОДУЛЬ 6: SETTINGS

#### SETTINGS - ACCOUNT
```
┌──────────────────────────────────┐
│ Account Settings                 │
├──────────────────────────────────┤
│ Profile Information              │
│                                  │
│ Full Name*                       │
│ [______________________]         │
│                                  │
│ Email (read-only)                │
│ ivan@example.com [Change]        │
│                                  │
│ Phone                            │
│ [______________________]         │
│ Optional                         │
│                                  │
│ Company Name*                    │
│ [______________________]         │
│                                  │
│ Currency                         │
│ [RUB ▼]                          │
│ • RUB (Russian Ruble)            │
│ • USD (US Dollar)                │
│ • AED (UAE Dirham)               │
│                                  │
│ Avatar                           │
│ [100×100 preview]                │
│ [Upload new] [Remove]            │
│                                  │
│ [Save Changes]                   │
│                                  │
│ Account Information (read-only)  │
│ User ID: 12345                   │
│ Account Created: 2025-01-15      │
│ Last Login: 2025-05-05           │
└──────────────────────────────────┘

API: PUT /api/user/profile
Request: { fullName, phone?, companyName, currency, avatarUrl? }
Response: { id, email, fullName, phone?, companyName, currency, avatarUrl?, updatedAt }
```

#### SETTINGS - SECURITY
```
┌──────────────────────────────────┐
│ Security Settings                │
├──────────────────────────────────┤
│ Password                         │
│ [Change Password]                │
│ Last changed: 2025-02-10         │
│                                  │
│ Two-Factor Authentication (2FA)  │
│ Status: Not enabled              │
│ [Enable 2FA]                     │
│                                  │
│ API Key                          │
│ •••••••••••••••••••••••••••••   │
│ [Copy] [Regenerate] [Show/Hide]  │
│ Last generated: 2025-01-15       │
│                                  │
│ Connected Apps                   │
│ Telegram Bot                     │
│ Status: Connected ✓              │
│ Bot: @YourCRMBot                 │
│ Connected: 2025-01-20            │
│ [Disconnect]                     │
│                                  │
│ Active Sessions                  │
│ Current Session (Web)            │
│ IP: 192.168.1.1                  │
│ Last active: just now            │
│ [Sign out all other devices]     │
└──────────────────────────────────┘

MODALS:
1. Change Password:
   - Current Password*
   - New Password* (strength indicator)
   - Confirm Password*
   - [Change] [Cancel]
   API: POST /api/auth/change-password

2. Regenerate API Key:
   - Confirm: "This will invalidate old key"
   - [Regenerate] [Cancel]
   API: POST /api/user/api-key/regenerate

3. Show API Key:
   - Display full key for 5 seconds
   - [Copy] button
   - Auto-hide after 5 sec

Disconnect Telegram:
   - Confirm dialog
   - DELETE /api/integrations/telegram
```

#### SETTINGS - BILLING
```
┌──────────────────────────────────┐
│ Billing & Subscription           │
├──────────────────────────────────┤
│ Current Plan: Starter            │
│ Price: $49/month                 │
│ Status: Active                   │
│                                  │
│ Features:                        │
│ • Unlimited clients              │
│ • Up to 500 contacts             │
│ • Basic analytics                │
│                                  │
│ Billing Cycle                    │
│ Next billing date: 2025-06-05    │
│ Status: Active                   │
│                                  │
│ Payment Method                   │
│ •••• •••• •••• 4242              │
│ Expires: 12/2026                 │
│ [Update Payment Method]          │
│                                  │
│ [Upgrade to Pro] [View Invoice]  │
│                                  │
│ Plan Comparison                  │
│ ┌─────────┬────────┬──────────┐  │
│ │Feature  │Starter │Pro       │  │
│ ├─────────┼────────┼──────────┤  │
│ │Clients  │ ∞      │ ∞        │  │
│ │Analytics│ Basic  │Advanced  │  │
│ │Support  │ Email  │Priority  │  │
│ │Price    │ $49    │ $99      │  │
│ └─────────┴────────┴──────────┘  │
│                                  │
│ Billing History                  │
│ 2025-04-05: $49.00 - Starter    │
│ 2025-03-05: $49.00 - Starter    │
│ 2025-02-05: $49.00 - Starter    │
│ [Download Invoice]               │
└──────────────────────────────────┘

API (GET PLAN): GET /api/billing/plan
Response: { plan, price, nextBillingDate, status, paymentMethod, features }

API (GET INVOICES): GET /api/billing/invoices
Response: [{ id, date, amount, plan, status }]

API (CHECKOUT): POST /api/stripe/checkout-session
Request: { plan: "Pro" | "Enterprise" }
Response: { sessionUrl: "https://checkout.stripe.com/..." }
Redirect user → Stripe checkout → webhook handles payment
```

#### SETTINGS - INTEGRATIONS
```
┌──────────────────────────────────┐
│ Integrations                     │
├──────────────────────────────────┤
│ Telegram Bot                     │
│ ┌────────────────────────────┐   │
│ │ Status: Connected ✓        │   │
│ │                            │   │
│ │ Bot Name: @YourCRMBot      │   │
│ │ Connected: 2025-01-20      │   │
│ │                            │   │
│ │ Features:                  │   │
│ │ • New client notifications │   │
│ │ • Meeting reminders        │   │
│ │ • Deal closed alerts       │   │
│ │ • /mydeals command         │   │
│ │ • /stats command           │   │
│ │                            │   │
│ │ [View Setup Guide]         │   │
│ │ [Disconnect]               │   │
│ └────────────────────────────┘   │
│                                  │
│ API Documentation                │
│ Base URL: https://api.crm.local │
│ API Key: [Show/Hide]            │
│ [View Full API Docs]            │
└──────────────────────────────────┘

TELEGRAM FEATURES:
• New client notification: "New client: Ivan Petrov"
• Meeting reminder: "Meeting with Maria S. in 1 hour"
• Deal closed: "Deal closed! $180,000 earned"
• /mydeals → List of active deals
• /stats → Monthly statistics

API: GET /api/integrations/telegram/status
Response: { status: "connected" | "not_connected", botName?, features[] }
```

---

## 📋 ИТОГОВАЯ ТАБЛИЦА: ФАЗЫ И ЧАСЫ

| Фаза | Компоненты | Hours | Зависит от |
|------|-----------|-------|-----------|
| 1. Setup | Next.js, Supabase, deps, structure | 2-3h | - |
| 2. Auth | Sign Up/In, Forgot/Reset, Protected Routes | 4-6h | Setup |
| 3. Clients CRUD | List, Create, Edit, Delete, API | 6-8h | Setup + Auth |
| 4. Properties CRUD | List, Create, Edit, Delete, Photo upload | 4-5h | Setup + Auth |
| 5. Deals Kanban | Board, Drag-drop, Create, Edit, Delete | 6-8h | Setup + Clients + Properties |
| 6. Dashboard | Metrics, Charts, Funnel, Analytics API | 4-5h | Setup + All modules |
| 7. Payments | Stripe checkout, Webhooks, Billing page | 4-5h | Setup + Auth |
| 8. Telegram Bot | Bot server, Notifications, Integration API | 6-8h | Setup + All modules |
| 9. Settings | Account, Security, Billing, Integrations | 3-4h | All modules |
| 10. Testing & Deploy | Security audit, optimization, Vercel/Railway | 4-6h | All modules |
| **TOTAL** | **All 19 screens + functionality** | **45-58 hours** | **Sequential** |

**Реальный timeline:** 6-8 дней (при 6-8 часов разработки в день)

---

## 🚀 СТЕК И ИНСТРУМЕНТЫ

- **Frontend:** Next.js 14+ (App Router), React 18+, TypeScript, Tailwind CSS, shadcn/ui
- **Backend:** Next.js API routes, Node.js
- **Database:** Supabase (PostgreSQL), Supabase Auth
- **State:** TanStack Query (React Query) v4+
- **Forms:** react-hook-form
- **Charts:** Recharts
- **Drag-Drop:** @dnd-kit или react-beautiful-dnd
- **Payments:** Stripe API + @stripe/react-js
- **Telegram:** node-telegram-bot-api (Node.js server)
- **File Storage:** Supabase Storage
- **Deployment:** Vercel (Frontend), Railway (Bot), Supabase (DB)

---

## 🎯 CLAUDE CODE PROMPTS ДЛЯ БЫСТРОЙ РАЗРАБОТКИ

**Фаза 1 (Auth):**
```
"Создай компонент SignUpForm с email, password, confirm password, name, company. 
Используй Supabase auth, react-hook-form, Tailwind, shadcn/ui. 
С валидацией, password strength, error handling, loading state."
```

**Фаза 2 (Clients):**
```
"Создай API endpoint /pages/api/clients.ts для GET (с фильтрацией, поиском, пагинацией), 
POST (create), PUT (update), DELETE. Используй Supabase, проверяй auth."
```

```
"Создай React компонент ClientsList с таблицей (shadcn/ui Table). 
Колонки: Name, Phone, Email, Budget, Status, Actions. 
Фильтр, поиск, сортировка, pagination. Используй TanStack Query для кеша."
```

**Фаза 5 (Deals):**
```
"Создай Kanban доску для Deals с 4 колонками. 
Drag-drop между колонками меняет статус. 
Используй @dnd-kit или react-beautiful-dnd."
```

