# User Management - Backend 🛠️

This is the **server** of our project. It is a Django app that stores all the data
and gives it to the React app through an API.

**One database for everything.** Staff, shop buyers, roles, products, stock and
orders all live in a single PostgreSQL database. Frappe is used only for sending
OTP emails, calendar, issues and to-dos.

- API: `http://localhost:8000/api/v1/`
- Admin panel (to look at your data): `http://localhost:8000/admin/`

---

## What you need before starting

| Tool | Why |
|---|---|
| Python 3.12+ | runs Django |
| PostgreSQL | the database |
| Frappe (Docker, port 8080) | only for OTP email, calendar, issues, to-dos |

---

## Let's run it (first time only)

**Step 1. Open the `server` folder and create a virtual environment**

```powershell
cd server
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

> Mac/Linux: use `source venv/bin/activate` instead of the activate line.

**Step 2. Create your settings file**

```powershell
copy .env.example .env
```

Open `.env` and fill in your database password and Frappe keys (see "Settings" below).

**Step 3. Create the database** (in pgAdmin or psql)

```sql
CREATE DATABASE user_management ENCODING 'UTF8';
```

> Important: it must be **UTF8**, otherwise symbols like ₹ will break the import.

**Step 4. Build the tables and add starter data**

```powershell
python manage.py migrate
python manage.py seed_rbac
```

`migrate` creates the tables. `seed_rbac` adds the roles, permissions and demo users.

**Step 5. (Optional) Add 48 sample products**

```powershell
python manage.py import_catalog "C:\path\to\products.json"
```

**Step 6. Start the server**

```powershell
python manage.py runserver
```

Done! Open `http://localhost:8000/admin/` to check. 🎉

From the next day onward you only need: activate venv, then `python manage.py runserver`.

---

## Settings (`.env`)

Never share or commit your real `.env`. The important ones:

| Name | What to put |
|---|---|
| `SECRET_KEY` | any long random text |
| `DEBUG` | `True` while developing |
| `DB_ENGINE` | `django.db.backends.postgresql` |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` | your Postgres details |
| `FRAPPE_URL` | `http://localhost:8080` |
| `FRAPPE_API_KEY`, `FRAPPE_API_SECRET` | from the Frappe user page |
| `FRAPPE_EMAIL_METHOD` | `send_notification_email` |
| `FRAPPE_LOG_METHOD` | `log_website_activity` |
| `FRAPPE_WEBHOOK_SECRET` | any long random text |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173` (the React app) |

Tip: if you forget `DB_ENGINE`, Django quietly uses a SQLite file instead of Postgres.
If your data looks "missing", check this first.

---

## Demo logins (for development only)

| Role | Email | Password |
|---|---|---|
| Superadmin | superadmin@example.com | SuperAdmin@12345 |
| Admin | admin@example.com | Admin@12345 |
| Warehouse manager | warehouse@example.com | Warehouse@12345 |
| SKU manager | sku@example.com | Sku@12345 |
| Materials | materials@example.com | Materials@12345 |
| Accountant | account@example.com | Account@12345 |
| Buyer | buyer@example.com | Buyer@12345 |

⚠️ Delete or change these before the project goes live.

---

## What is inside the project?

Think of each folder as one department:

```
server/
  config/      project settings and main URLs
  core/        shared basics + the company's own details (GSTIN, bank, UPI)
  rbac/        roles, permissions, audit log (who did what)
  accounts/    users (staff AND buyers), OTP, login, notifications, Frappe calls
  catalog/     categories, brands, products (SKU), product images
  inventory/   warehouses, stock, suppliers, materials, procurement
  orders/      addresses, orders, payments, invoices
  shop/        cart, wishlist, quote requests (RFQ)
  DATABASE.md  the full guide to every table
```

New to the project? Read **DATABASE.md** first. It explains every table in simple words.

### Who can do what? (Roles)

| Role | In simple words |
|---|---|
| superadmin | can do everything, can see audit logs |
| admin | manages users, roles and all modules |
| warehouse-manager | inventory and orders |
| sku-manager | products / SKUs |
| materials | suppliers and raw materials |
| accountant | payments, finance, invoices |
| staff | daily order work |
| buyer | a shop customer (everyone who registers starts here) |

Permissions are small codes like `orders.view` or `finance.verify`. They are listed in
`rbac/constants.py`. If you change that file, run `python manage.py seed_rbac` again.

---

## What the API can do today

All addresses start with `/api/v1/`. Send the login token as
`Authorization: Bearer <access_token>`.

- **Login and accounts:** register, OTP send/verify, login, refresh, logout, my profile, change password, forgot password
- **Users and roles:** `users/`, `roles/`, `permissions/`, `audit-logs/`, `dashboard/stats/`
- **Notifications:** `notifications/`
- **Frappe:** issues, to-dos, calendar events, send email, file upload
- **Workspaces:** inventory, SKUs, materials, orders (currently read from Frappe)

🚧 **Not built yet:** APIs for products, cart, checkout, Razorpay payments, invoices and
stock updates. The database tables for all of these are already ready, so that is the next job.

---

## Setting up Frappe for OTP emails

OTP emails go out through Frappe. Check these 4 things:

1. You generated an **API key and secret** in Frappe (User → API Access) and pasted them in `.env`.
2. Frappe has an **Email Account** with outgoing enabled and set as default (Gmail needs an App Password).
3. A whitelisted method named `send_notification_email` exists in Frappe (and `log_website_activity` for activity logs).
4. The Frappe **scheduler and worker** are running. If not, emails just wait in the queue.

If Frappe is not reachable, asking for an OTP returns error **502**. While `DEBUG=True`
the OTP is also printed in your Django terminal, so you can still test.

---

## Handy commands

| Command | Use it when |
|---|---|
| `python manage.py runserver` | start the server |
| `python manage.py migrate` | after pulling new code or after `makemigrations` |
| `python manage.py makemigrations` | after you change a model |
| `python manage.py seed_rbac` | to refresh roles, permissions, demo users (safe to repeat) |
| `python manage.py import_catalog <file>` | to load sample products (safe to repeat) |
| `python manage.py createsuperuser` | to make a login for `/admin/` |
| `python manage.py check` | to look for mistakes |

---

## Something broke? Try this

| What you see | What to do |
|---|---|
| `column accounts_user.staff_type does not exist` | A migration was skipped. Run `python manage.py migrate`. Also check that `DB_NAME` in `.env` is the database you expect |
| `unsupported Unicode escape sequence` | The database is not UTF8. Create it again with `ENCODING 'UTF8'` |
| `password authentication failed` | Wrong `DB_USER` or `DB_PASSWORD` in `.env` |
| "Network Error" on the login page | Django is not running on port 8000, or the React app points to another port |
| CORS error in the browser | Add the React URL to `CORS_ALLOWED_ORIGINS` and restart Django |
| OTP request gives 502 | Frappe is off, keys are wrong, or the Email Account is not set up |
| `pip install` fails on `psycopg2` | Run `pip install psycopg2-binary` |

---

## House rules for everyone writing code here

1. Every new model extends `TimeStampedModel`.
2. Money is always `DecimalField`, never float.
3. An order keeps a **copy** of the customer, address and price, so old orders never change.
4. Change stock only by adding a `StockMovement` and updating `StockLevel` in one `transaction.atomic()` block.
5. Put business logic in `services.py`, not in views or models.
6. Secrets stay in `.env`, never in git and never in the database.
7. Commit the migration file together with the model change.

## To-do list for safety

- Add an attempt limit to OTP verification.
- Make "forgot password" give the same answer whether the email exists or not.
- Remove the demo accounts in production.
- Change any password or API key that was shared outside the team.