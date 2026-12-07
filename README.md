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
