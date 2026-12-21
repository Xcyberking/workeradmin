# Cyber Hosting Manager — Worker Admin

Mobile-first Cloudflare Workers and API management studio built with Next.js 14.

## Existing features
- Connect a Cloudflare account using an API Token and Account ID
- List, create, edit/deploy, download, categorize, and delete Workers
- Manage the account `workers.dev` subdomain
- API endpoint tester with response preview, status, latency, and recent test history
- Search Workers and hide URLs until revealed
- Light/blue professional mobile interface and theme selection

## Hosting Manager (new)
Open the three-line menu and select **Hosting** after connecting Cloudflare. The Hosting panel includes an all-project inventory, ZIP-based Worker project creation, and per-Worker management.

- View all Workers in the connected Cloudflare account and open a Worker for management\n- Create a brand-new Worker project by entering a project name and uploading a ZIP (does not overwrite an existing Worker)\n- List Cloudflare Pages projects (read-only inventory; Pages ZIP deployment is not included yet)\n- Upload a project ZIP to an existing Worker and deploy it
- Read the project's `wrangler.toml` main entry when available
- Browse uploaded Worker modules
- Edit and redeploy text modules
- Add a new JavaScript/JSON/HTML/CSS/text module
- Delete non-entry modules
- Add multiple environment-variable rows with **+ Add ENV**, then save all rows in one action\n- List, add, update, and delete plain-text environment variables
- Add, replace, and delete Worker secrets
- View deployment history and roll back traffic to a previous version

### ZIP requirements
- Upload limit in the UI: 9 MB
- Maximum 80 files per ZIP
- Supported module formats: JS/MJS/CJS, JSON, HTML, CSS, TXT, WASM and BIN
- TypeScript and packages that require a build step must be compiled before upload
- The ZIP should contain the project files at its root (or a valid `main` path in `wrangler.toml`)
- `.env`, `node_modules`, `.git`, and `.wrangler` content is excluded
- Uploading a ZIP replaces the selected Worker bundle; it does not create a new Worker automatically

### Secrets and variables
Cloudflare does not return the plaintext value of an existing secret. The panel displays secret names only; enter a new value to replace a secret. Use secrets for credentials and other sensitive values, not plain-text variables.

## Cloudflare API Token permissions
Create a scoped API Token for the account you intend to manage. The Worker features require permissions for:
- Workers Scripts: Read
- Workers Scripts: Edit
- Workers Routes / Subdomains as needed for the existing subdomain controls

Do not use a Global API Key. Keep the API Token private and disconnect on shared devices. The current app stores the connected token in browser local storage, so use a dedicated, least-privilege token.

## Run locally
```bash
npm install
npm run dev
```

Owner: Xcyberking
\n## Additional permissions\nFor the Pages project inventory, add Cloudflare Pages: Read to the API Token. Worker project creation and management need Workers Scripts: Edit and Workers Scripts: Read. Secrets require the corresponding Worker secrets permission.\n