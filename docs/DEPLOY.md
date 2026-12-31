# Publishing on Cloudflare

Fits the free plan. Run once, from the project folder:

1. `npx wrangler d1 create orderlamp` and `npx wrangler d1 create orderlamp-assistant`. Put the ids where the `wrangler.jsonc` files say `set-on-first-deploy`.
2. `npx wrangler d1 migrations apply orderlamp --remote -c api/wrangler.jsonc` and the same for `orderlamp-assistant` with `-c assistant/wrangler.jsonc`.
3. `npx wrangler deploy -c assistant/wrangler.jsonc` and `npx wrangler deploy -c housekeeping/wrangler.jsonc`
4. `npx wrangler pages project create orderlamp --production-branch main`, then `npx wrangler pages secret put SESSION_SECRET --project-name orderlamp`, with a long random value.
5. `npm run build:cloudflare`, then `cd web && npx wrangler pages deploy --branch main`

`build:cloudflare` leaves the whole site in `dist/web`: the screens and `_worker.js`, which is the API in one file. Uploading that folder on the Cloudflare dashboard works too.

Then measure the live copy: `npm run eval -- https://ADDRESS` and `TEST_URL=https://ADDRESS npm test`.
