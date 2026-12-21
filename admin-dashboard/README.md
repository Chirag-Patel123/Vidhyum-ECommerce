# User Management - Frontend 🖥️

This is the **admin dashboard** (React). You log in here to manage users, roles,
audit logs, calendar, issues, to-dos, and the inventory / SKU / materials / orders pages.
It gets all its data from the Django server in the `server` folder.

- App: `http://localhost:5173`
- Talks to the API at: `http://localhost:8000/api/v1`

---

## Let's run it

You need Node.js 18+ and the Django server already running on port **8000**.

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` and log in with a demo account, for example
`superadmin@example.com` / `SuperAdmin@12345`.

| Command | What it does |
|---|---|
| `npm run dev` | starts the app (updates automatically when you save a file) |
| `npm run build` | makes the final production files in `dist/` |
| `npm run preview` | opens the production build locally |

---

## How does it connect to the server?

You usually do **nothing**. The app sends requests to `/api/v1/...` and Vite
forwards them to Django.

- Open `vite.config.js`. The first line says `API_TARGET`. It must be `http://localhost:8000`.
- The `.env` file is optional. Keep `VITE_API_URL` **empty** while developing.
  Fill it only when the API is on another website address:

  ```
  VITE_API_URL=https://api.yourdomain.com/api/v1
  ```
- Changed `vite.config.js` or `.env`? **Stop and start** `npm run dev` again. Vite reads them only at start.

---

## Where do I find things?

Files are grouped by **topic** (feature), not by file type. If you need to change
"users", everything is inside `features/users/`.

```
src/
  main.jsx              the starting point
  app/                  App.jsx, routes (router/AppRouter.jsx), theme
  layouts/              the page frame: sidebar and top bar
  shared/               things many features use (api client, small components, helpers)
  features/
    auth/               login, register, forgot password, who-is-logged-in
    dashboard/          home page
    users/              users table, create/edit/delete dialogs, sessions
    roles/              roles and permissions
    audit/              audit logs
    profile/            my profile
    notifications/      bell menu, send notification
    frappe/             calendar, issues, to-dos, file upload
    workspaces/         inventory, SKUs, materials, orders
    errors/             "not allowed" page
```

Inside every feature you will see the same 3 folders:

```
api/          code that talks to the server
components/   small pieces (dialogs, tables) used only by this feature
pages/        one file for each screen (ends with Page.jsx)
```

---

## Four easy rules

1. **Import with `@/`.** Write `@/features/users/api/users.api`, not `../../..`.
   (Files in the same folder can use `./`.)
2. **Pages don't call the server directly.** A page uses a function from its feature's `api/` folder.
3. **`shared/` never imports from `features/`.** If two features need the same code, move it into `shared/`.
4. **No secrets in the frontend.** Anything in `VITE_...` can be seen by everybody.

---

## How to add a new page (4 steps)

1. Make `src/features/<name>/api/<name>.api.js` for the server calls.
2. Make `src/features/<name>/pages/<Name>Page.jsx` for the screen.
3. Add the route in `src/app/router/AppRouter.jsx` and wrap it in `PermissionGuard` with a
   permission code from the backend (for example `sku.view`).
4. Add the menu item in `src/layouts/full/sidebar/SidebarItems.js` with the same permission.

---

## How login and permissions work

- After login the server gives two tokens. They are saved in the browser
  (`rbac_access_token` and `rbac_refresh_token`). `shared/api/client.js` attaches the token to
  every request and renews it automatically when it expires.
- `AuthContext` tells you who is logged in and has two handy helpers:
  `hasPermission("code")` and `hasRole("slug")`.
- `ProtectedRoute` keeps logged-out people out. `PermissionGuard` keeps out people whose
  role is not allowed. The sidebar hides menu items they cannot open.
- Hiding a button is only for convenience. The real security check is always done by the Django server.

---

## Something broke? Try this

| What you see | What to do |
|---|---|
| "Network Error" or login does nothing | Django is not running on 8000, or `API_TARGET` in `vite.config.js` has another port. Fix it and restart `npm run dev` |
| `Failed to resolve import "@/..."` | Restart `npm run dev` and check that the file really exists under `src/` |
| Logged out again and again | Clear the browser's local storage and log in again |
| CORS error | Only happens if `VITE_API_URL` is a full address. Add `http://localhost:5173` to `CORS_ALLOWED_ORIGINS` in the server `.env` and restart Django |
| Blank page after login | Look at the browser console. Often a permission is missing, so run `python manage.py seed_rbac` on the server |
| Calendar, issues or to-dos are empty | Frappe is off, or its keys in the server `.env` are wrong |

---

## Good to know

- `features/frappe/components/FrappeCalendarDashboard.jsx` is not used anywhere. You can delete it or start using it.
- The shop pages (products, cart, checkout) are not in this app yet. They will come as new folders
  under `features/` once the server has the product and order APIs.