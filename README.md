# FlowLedger — To-Do & Financial Manager

A full-stack personal productivity and finance PWA with user accounts so you can log in and sync your progress across devices.

## Project Structure

```
flowledger/
├── frontend/
│   ├── index.html          # App layout, views, mobile bottom nav, and modals
│   ├── manifest.json       # PWA install manifest
│   ├── sw.js               # Service worker for app shell caching
│   ├── icons/icon.svg      # App icon
│   ├── css/styles.css      # Multi-theme styling
│   └── js/
│       ├── api.js          # Auth & sync client
│       └── app.js          # UI state, tasks, finances, calendar, and spotlight tour
├── backend/
│   ├── package.json        # Express, bcryptjs, jsonwebtoken, cors
│   ├── db.js               # JSON file persistence (uses DATA_DIR or backend/data)
│   └── server.js           # REST API + static frontend host
├── package.json            # Root scripts for Railway auto-detection
├── railway.json            # Railway deployment config
├── .gitignore
└── README.md
```

## Quick Start (Local)

```bash
cd backend
npm install
npm start
```

Open `http://localhost:3000`.

## Deploy to Railway (Free Plan)

1. Push the `flowledger/` folder to a GitHub repository.
2. Go to Railway, click **New Project → Deploy from GitHub repo**, and select your repo.
3. Open your service **Variables** tab and add:
   - `JWT_SECRET`: any long random string (e.g., `my-super-secret-flowledger-key-2026`)
   - `DATA_DIR`: `/data`
4. Open your service **Volumes** (or right-click canvas → **Add Volume**), set **Mount Path** to `/data` so your accounts and `db.json` persist across deploys.
5. Under **Settings → Networking**, click **Generate Domain** to get your `https://*.up.railway.app` link.
6. Open that HTTPS link on your phone or desktop and tap **Install** (or **Add to Home Screen** on iOS).
