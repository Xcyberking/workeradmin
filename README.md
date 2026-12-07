# APIs Cloner — Worker Admin

Premium Cloudflare Workers & API management studio (Next.js).

## Features
- Cloudflare Workers: create, edit/deploy, download, delete, categories (API / Tools / Other), subdomain manager
- **5 premium themes**: Royal Blue, Midnight Violet, Emerald Night, Rose Sunset, Black Gold (choice is saved)
- **API Tester** (works even without Cloudflare login)
  - Base URL + `q` param builder: `https://postalcodeapi.cyberkingapi.workers.dev/?q={value}`
  - Live response (pretty JSON), status, time, size, "API is working" indicator
  - Copy API URL, copy final test URL, copy response, open in new tab
  - Quick-test chips + recent test history
  - Browser request first; if blocked by CORS, falls back to a server proxy (private/local addresses are blocked)
- Copy URL button on every worker card

## Run
```bash
npm install
npm run dev
```

Owner: Anand Singh


## Cloudflare Control Center
- Hamburger navigation keeps the main controls in a compact corner drawer on mobile.
- Cloudflare resource overview for Zones, Workers KV namespaces, D1 databases and R2 buckets.
- DNS manager: list records, create supported DNS record types and delete selected records.
- Existing Worker create/edit/deploy/download/delete, categories, subdomain manager, themes and API tester are retained.

Connect with a Cloudflare API token scoped to the account and zones you intend to manage. Do not put tokens in source code or commit them to GitHub. Grant only the permissions required by the modules you use.
