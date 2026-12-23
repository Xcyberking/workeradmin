# APIs Cloner — Premium Cloudflare Workers Studio

Modern, responsive Cloudflare Workers management, cloning, ZIP hosting, and live API testing studio built with Next.js 14.

## Key Features
- **Unified Studio Design & 5 Premium Themes**: Royal Blue, Midnight Violet, Emerald Night, Rose Sunset, and Black Gold — applied seamlessly across every screen, editor, modal, and hosting panel.
- **Responsive Shell**: Sticky desktop sidebar navigation (`>= 960px`) + mobile bottom navigation bar and slide-over drawer (`< 960px`).
- **Overview Dashboard**: KPI summary cards (Total Workers, APIs, Tools, Subdomain status), quick actions strip, search, category pill filters, sorting (Recently Updated / Name A–Z), and Grid/List view toggle.
- **1-Click Worker Cloning**: Duplicate any Worker's full multi-module bundle into a new Worker with auto-enabled `workers.dev` route (secrets are never copied for security).
- **Pro Code Editor**: Line-number gutter, language/line/size stats, Tab indentation, find-in-code (`Ctrl/Cmd+F`), word wrap toggle, JSON formatting, revert unsaved changes, copy, download, and `Ctrl/Cmd+S` save & deploy while preserving existing bindings and `main_module`.
- **Pro API Endpoint Tester**:
  - Supports `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, and `HEAD`
  - Masked/revealable URL bar with connected Worker quick-picker
  - Multi-row Query Params and custom Request Headers editors (with JSON & Bearer presets)
  - JSON body formatter, `cURL` export, and response inspector (`Pretty`, `Raw`, `Headers`)
  - Direct browser fetch with automatic SSRF-protected Edge Proxy fallback for CORS
  - Request history with one-click replay and response download
- **Hosting Manager (Multi-Module ZIP & Env Control Center)**:
  - Inventory of all Cloudflare Workers and Pages projects (read-only)
  - **Create New Worker Project from ZIP** (safe: refuses to overwrite an existing Worker)
  - **Update Existing Worker via ZIP** with drag-and-drop upload (preserves ENV variables & secrets)
  - Auto-strips single root wrapper folders and reads `main` from `wrangler.toml`, `wrangler.json`, or `wrangler.jsonc`
  - Supports `.js`, `.mjs`, `.cjs`, `.json`, `.html`, `.css`, `.txt`, `.wasm`, and `.bin` (up to 9 MB / 80 files; excludes `.env`, `node_modules`, `.git`, `.wrangler`)
  - Multi-module Files IDE (filter, edit, add, delete non-entry modules)
  - **Batch ENV Variables**: Add/edit multiple rows and save in a single PATCH request, with mask/reveal toggle
  - **Encrypted Secrets**: List, add, rotate, and delete Worker secrets
  - **Deployment History & Rollback**: Timeline view with live traffic percentage and 1-click rollback
- **In-App Modals & Notifications**: Custom confirmation dialogs, clone dialog, and dismissible toast notifications (no native `confirm`/`alert`).

## Cloudflare API Token Permissions
Create a scoped API Token (never a Global API Key) with:
- **Workers Scripts**: Read & Edit
- **Account Settings / Subdomains** as needed for `workers.dev` management
- **Cloudflare Pages**: Read (optional, for read-only Pages inventory)

Credentials are stored locally in your browser. Use a dedicated, least-privilege token and disconnect on shared devices.

## Run Locally
```bash
npm install
npm run dev
```

Owner: Anand Singh
