# Vidhyum Industrial Electricals — E-Commerce + Admin Platform

One Django backend, two React apps, and Frappe (ERPNext) for emails, calendar, issues and to-dos.

- **Buyer Storefront** — customers browse products, add to cart, check out and track orders.
- **Admin Console** — staff manage users, roles, products, stock, orders, finance and audit logs.
- **Django backend** — one API and one database that both apps use.
- **Frappe** — a separate system we call for OTP emails, calendar, issues and to-dos.

---

## 1. Ports (read this first)

Every service has its own port. If two things use the same port, one of them will not start.

| Service | Port | URL | How it runs |
|---|---|---|---|
| **Django backend** | **8000** | http://localhost:8000 | `python manage.py runserver 8000` |
| **Frappe / ERPNext** | **8080** | http://localhost:8080 | Docker (`docker compose`) |
| **Admin Console** (React) | 5173 | http://localhost:5173 | `npm run dev` in `admin-dashboard/` |
| **Buyer Storefront** (React) | 5174 | http://localhost:5174 | `npm run dev -- --port 5174` in the root folder |

> Do not run Django and Frappe on the same port. Django uses **8000**. Frappe uses **8080** because it runs in Docker.

---

## 2. How the pieces talk to each other

```
 Buyer Storefront (5174) ──┐
                           │  /api/...      (browser sends to Vite, Vite forwards)
 Admin Console (5173) ─────┤  /api/v1/...
                           ▼
                  Django backend (8000) ───▶ Database (SQLite by default)
                           │
                           └──▶ Frappe (8080)  email/OTP, calendar, issues, to-dos
```

- The React apps call `/api/...` on their **own** port. The Vite dev server forwards those calls to Django (8000). This is called a *proxy* and it avoids CORS problems.
- The storefront uses URLs starting with `/api/` (example: `/api/auth/login`).
- The admin console uses URLs starting with `/api/v1/` (example: `/api/v1/auth/login/`).
- Django talks to Frappe using an API key and secret. The React apps never talk to Frappe directly.

---

## 3. What to install first

| Tool | Version | Why |
|---|---|---|
| Python | 3.12+ | runs Django |
| Node.js | 18+ | runs the two React apps |
| Docker Desktop | latest | runs Frappe |
| Git | any | clone the repos |

Docker on Windows needs **WSL2 / Virtual Machine Platform** enabled. If Docker says "Virtual Machine Platform is not enabled", run this in an **Administrator** PowerShell, then restart Windows:

```powershell
Enable-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform
wsl --install --no-distribution
```

---

## 4. First-time setup (do the steps in this order)

### Step 1 — Start Frappe (Docker, port 8080)

```powershell
git clone https://github.com/frappe/frappe_docker
cd frappe_docker
docker compose -f pwd.yml up -d
```

Wait 5-10 minutes for the site to be created, then open http://localhost:8080.
Login: `Administrator` / `admin` (demo setup only).

Create the API key Django needs:

1. Open **User List** and click **Administrator**.
2. Open the **Settings** tab and find **API Access**.
3. Click **Generate Keys**. Copy the **API Secret** right away (it is shown only once), then copy the **API Key**.

For OTP emails, also add an outgoing email account in Frappe: http://localhost:8080/desk/email-account
(Gmail needs an App Password, not your normal password. Tick **Enable Outgoing** and **Default Outgoing**.)

### Step 2 — Start the Django backend (port 8000)

```powershell
cd server
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```

Open `server/.env` and fill it in (see section 5), then:

```powershell
python manage.py migrate
python manage.py seed_rbac
python manage.py seed_vidhyum_skus
python manage.py runserver 8000
```

Check: http://localhost:8000/api/health should return `{"ok": true, ...}`.
Admin data viewer: http://localhost:8000/admin/

Next time you only need: `venv\Scripts\activate` then `python manage.py runserver 8000`.

> The `server` folder is Python. Do **not** run `npm start` there. `npm` is only for the two React apps.

### Step 3 — Start the Admin Console (port 5173)

```powershell
cd admin-dashboard
npm install
npm run dev -- --port 5173
```

### Step 4 — Start the Buyer Storefront (port 5174)

Open a new terminal in the project root (the folder with `src/` and `package.json`):

```powershell
npm install
npm run dev -- --port 5174
```

Use a separate terminal for every service, and keep them all running.

---

## 5. Settings (`.env` files)

There are three `.env` locations. Only one needs real values.

| File | What goes in it |
|---|---|
| `server/.env` | **All the real settings** (below). Never commit this file. |
| root `.env` | Leave `VITE_API_URL` **empty** (or delete the file). The Vite proxy handles it. |
| `admin-dashboard/.env` | Leave `VITE_API_URL=` **empty**. The Vite proxy handles it. |

Values in the two React `.env` files are visible in the browser, so never put secrets there.

**`server/.env`**

```dotenv
SECRET_KEY=put-a-long-random-string-here
DEBUG=True
ALLOWED_HOSTS=localhost,127.0.0.1

# Database: SQLite is the default and needs nothing else
DB_ENGINE=django.db.backends.sqlite3
DB_NAME=db.sqlite3

# Frappe (Docker, port 8080)
FRAPPE_URL=http://localhost:8080
FRAPPE_API_KEY=paste-the-key-from-frappe
FRAPPE_API_SECRET=paste-the-secret-from-frappe

# Razorpay (test keys, optional)
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=

# Allow the two React apps to call Django
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174

ACCESS_TOKEN_LIFETIME_MINUTES=30
REFRESH_TOKEN_LIFETIME_DAYS=7
```

After editing any `.env`, restart that service. `.env` is only read at startup.

---

## 6. Demo logins (created by `seed_rbac`)

| Role | Email | Password |
|---|---|---|
| Superadmin | `superadmin@example.com` | `SuperAdmin@12345` |
| Admin | `admin@example.com` | `Admin@12345` |
| Buyer | `buyer@example.com` | `Buyer@12345` |

More demo users are listed in `server/rbac/management/commands/seed_rbac.py`.
These are for local testing only. Change them in any real deployment.

- Admin Console (5173): staff accounts only. Buyer accounts are blocked.
- Storefront (5174): sign-up always creates a `buyer`.

---

## 7. What works without Frappe

| Feature | Without Frappe |
|---|---|
| Login, users, roles, permissions, audit logs | Works |
| Products, cart, checkout, orders | Works |
| Register / forgot password with OTP email | Needs Frappe email (otherwise error 502) |
| Calendar, issues, to-dos, send notification, file upload | Needs Frappe |

OTP emails use the Frappe method named in `FRAPPE_EMAIL_METHOD` (default `send_notification_email`). That method must exist in your Frappe site. While `DEBUG=True`, the OTP is also printed in the Django terminal, so you can still test.

---

## 8. Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| "Cannot reach the server" in a React app | Django is not running, or it is not on port 8000. Start it and refresh. |
| `npm start` says package.json missing in `server/` | `server/` is Django. Use `python manage.py runserver 8000`. |
| `502 Bad Gateway` on `/frappe/...` or when asking for an OTP | Frappe is not reachable. Check Docker is running, `FRAPPE_URL=http://localhost:8080`, and the API key and secret are correct. |
| Port already in use | Another program uses it. Close it, or run on a different port (and update section 9). |
| CORS error in the browser console | Add the app's URL to `CORS_ALLOWED_ORIGINS` in `server/.env`, then restart Django. |
| Changed `.env` but nothing changed | Restart the service. |
| Login works but pages say "unauthorized" | The user has no role. Run `python manage.py seed_rbac`. |
| Docker: "Virtual Machine Platform is not enabled" | See the commands in section 3, then restart Windows. |
| Frappe page does not open | Wait a few more minutes. In Docker Desktop, check that the `create-site` container finished. |

---

## 9. If you ever change a port

Change **all** of these so they agree:

| What | File |
|---|---|
| Django default port | `server/manage.py` (`runserver.default_port`) |
| Storefront proxy target | `vite.config.js` (two `localhost:8000` lines) |
| Admin Console proxy target | `admin-dashboard/vite.config.js` (`API_TARGET`) |
| Error messages mentioning the port | `src/lib/api.js` |
| Frappe URL | `server/.env` (`FRAPPE_URL`) |
| This README | section 1 |

Then restart Django and both React apps.

---

## 10. Project structure

```text
vidhyum-ecommerce/
├── src/                  Buyer Storefront (React + Vite, port 5174)
├── public/products/      Product images
├── admin-dashboard/      Admin Console (React + MUI + Vite, port 5173)
├── server/               Django backend (port 8000)
│   ├── accounts/         Login, OTP, users, notifications, Frappe calls
│   ├── rbac/             Roles, permissions, audit logs
│   ├── catalog/          Categories, brands, products (SKUs)
│   ├── inventory/        Warehouses, stock levels, materials
│   ├── orders/           Addresses, orders, payments, invoices
│   ├── shop/             Storefront API (/api/*)
│   └── config/           Django settings and main URL file
└── README.md
```

---

## 11. Security notes

- Never commit `.env`, `server/db.sqlite3`, `node_modules/` or `server/venv/`. They are in `.gitignore`.
- Keep secrets (`SECRET_KEY`, Frappe keys, Razorpay keys, email passwords) only in `server/.env`.
- Razorpay keys belong in `server/.env`, not in the database and not in any React file.
- Do not share your `.env` in chat, screenshots or pull requests.