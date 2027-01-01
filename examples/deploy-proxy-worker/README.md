# Cloudflare Pages Deploy Proxy

A small Cloudflare Worker that triggers Pages Deploy Hooks on behalf of
sanity-plugin-cloudflare-deploy. Deploy Hook URLs remain in Worker secrets and
are never included in the Sanity Studio JavaScript bundle.

## Requirements

- A Cloudflare Pages project with a Deploy Hook for each target.
- A Cloudflare Worker with a custom hostname (for example,
  `deploy-proxy.example.com`).
- A Cloudflare Access **Self-hosted** application protecting the entire Worker
  hostname/path.
- An Access policy restricting use to the intended team members or email
  identities.
- The Access application AUD tag and team domain.

The Worker also verifies the signed `Cf-Access-Jwt-Assertion` against the
Access team's remote JWKS, issuer, and application audience. This protects the
Worker even if someone attempts to call its `workers.dev` address directly.

## Configure

1. Install dependencies:

   ```sh
   npm install
   ```

2. In `wrangler.toml`, set:
   - `TEAM_DOMAIN`: `https://<team-name>.cloudflareaccess.com`
   - `POLICY_AUD`: the Access application's AUD tag
   - `ALLOWED_ORIGINS`: exact Studio origins, without paths or trailing slash

3. Create an Access Self-hosted application for the Worker custom hostname.
   Apply an Allow policy limited to the people who may trigger deployments.
   Protect all paths, including `/health` and `/deploy`.

4. Create a new Deploy Hook in each Pages project. If an existing hook URL has
   been exposed, delete it and create a replacement first.

5. Prepare a temporary secrets file for the first deployment. Each inner JSON
   key must use `workspace:targetName` format. Workspace values are `ibzim`,
   `ibsa`, or `ibng`; target names must match the Sanity plugin target `name` exactly, including its case.
   Create `secrets.json` in this directory (it is ignored by Git):

   ```json
   {
     "DEPLOY_HOOKS": "{\"ibzim:Production\":\"https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/NEW_IBZIM_HOOK_ID\",\"ibsa:Production\":\"https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/NEW_IBSA_HOOK_ID\",\"ibng:Production\":\"https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/NEW_IBNG_HOOK_ID\"}"
   }
   ```

   Add the equivalent entries for each Pages project. For IBSA and IBNG, use
   `workspace=ibsa` and `workspace=ibng` in their respective plugin endpoints.
   Never commit this file or paste real hook URLs into source control.

6. Deploy the Worker and upload the secret in the same operation:

   ```sh
   npx wrangler deploy --secrets-file secrets.json
   ```

   After deployment succeeds, securely delete the local file. Wrangler stores
   the value as an encrypted Worker secret. For later secret rotation, use:

   ```sh
   npx wrangler secret put DEPLOY_HOOKS
   ```

7. Add the Worker hostname to the Access application and verify its policy.
   Visit `https://<worker-host>/health` in a browser and complete the Access
   login. A successful response is JSON with `ok: true`.

8. Configure the plugin:

   ```ts
   cloudflareDeployTool({
     deployProxy: {
       // Use a distinct workspace query value for each Sanity workspace.
       endpoint: "https://deploy-proxy.example.com/deploy?workspace=ibzim",
     },
     targets: [
       {
         name: "Production",
         label: "Production",
         environment: "production",
         // Cloudflare API config remains optional and is used only for tracking.
       },
       {
         name: "Staging",
         label: "Staging",
         environment: "staging",
       },
     ],
   })
   ```

The browser sends a CORS-safelisted `text/plain` POST with credentials included.
The Worker validates the Access assertion, selects a hook from its server-side
secret map, triggers Cloudflare server-to-server, and returns HTTP 202 with
`{ "accepted": true }` only after Cloudflare returns a successful response.

## Security notes

- Never put Deploy Hook URLs in `SANITY_STUDIO_*` variables or client code.
- Never commit `DEPLOY_HOOKS`, `.dev.vars`, or real hook URLs.
- Cloudflare Access is not replaced by CORS: the Worker verifies the Access JWT
  signature, issuer, and AUD claim.
- Keep the Access policy restrictive. CORS only controls which browser origins
  may read responses; it is not authentication.
- Rotate Deploy Hooks immediately if their URLs are exposed.
- Use HTTPS for the Worker custom domain and the Studio.
- The legacy direct `deployHook` plugin option remains supported for
  compatibility, but browser CORS restrictions make it unsuitable for this
  cross-origin Studio use case. Prefer this proxy.

## Troubleshooting

- **401 from `/health` or `/deploy`**: complete Access login, check the
  Worker is behind the correct Access application, and verify the issuer and
  AUD settings.
- **CORS error**: add the exact Studio origin to `ALLOWED_ORIGINS`; no wildcard
  origins are supported.
- **Unknown target**: ensure the request target's `name` matches a key in
  `DEPLOY_HOOKS`.
- **502 from the proxy**: the Worker could not reach the hook or Cloudflare
  rejected it. Inspect Worker logs and verify the rotated Deploy Hook URL.

## Scope of this proxy

This Worker protects Deploy Hook URLs and solves the browser CORS issue for
triggering. It does not proxy Cloudflare Pages deployment-status API calls.
The current plugin's optional `cloudflare.apiToken` is still used by
browser-side tracking code and can be exposed in the Studio bundle. Do not put a
privileged or long-lived API token in `SANITY_STUDIO_*` variables. Server-side
status tracking is tracked separately in SPCD-6.
