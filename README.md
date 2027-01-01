# sanity-plugin-cloudflare-deploy

> This plugin is still in development. The plugin is safe for internal personal usage. Certain API features are still being revised for maximum security in corporate environments.

## Installation

```sh
npm install sanity-plugin-cloudflare-deploy
```

## Usage

### Recommended: Secure Deploy Hook Triggering

Cloudflare Pages Deploy Hooks do not expose the CORS response headers required by
a cross-origin browser request from Sanity Studio. For Studio deployments, use
the included Access-protected Cloudflare Worker proxy instead of calling a
Deploy Hook URL directly from the browser.

The proxy keeps Deploy Hook URLs in Cloudflare Worker secrets, validates the
Cloudflare Access JWT, triggers Pages server-to-server, and returns a
CORS-enabled response to the Studio.

See [the deploy proxy Worker example](examples/deploy-proxy-worker/README.md)
for the complete setup, including Access policies, secrets and deployment.

Configure the plugin with the proxy endpoint and target names:

```ts
cloudflareDeployTool({
  deployProxy: {
    endpoint: "https://deploy-proxy.example.com/deploy?workspace=ibzim",
  },
  targets: [
    {
      name: "Production",
      label: "Production",
      environment: "production",
    },
    {
      name: "Staging",
      label: "Staging",
      environment: "staging",
    },
  ],
});
```

The target `name` must exactly match the case-sensitive key in the Worker secret named
`DEPLOY_HOOKS`. Use a distinct `workspace` query value in each Studio workspace endpoint. Visit the Worker `/health` URL and complete Cloudflare Access
sign-in before triggering a deployment from Studio.

The previous direct `deployHook` configuration remains available for
backward compatibility, but browser CORS restrictions can cause requests to
appear failed even if Cloudflare receives them. Prefer `deployProxy` for
cross-origin Studio deployments.

### 1. Legacy Direct Setup (not recommended for cross-origin Studios)

Add `cloudflareDeployTool` to the `plugins` array in `sanity.config.ts`:

```ts
import { defineConfig } from "sanity";
import { cloudflareDeployTool } from "sanity-plugin-cloudflare-deploy";

export default defineConfig({
  name: "default",
  title: "My Project",
  projectId: "your-project-id",
  dataset: "production",
  plugins: [
    cloudflareDeployTool({
      deployHook:
        process.env.SANITY_STUDIO_CLOUDFLARE_DEPLOY_HOOK ||
        "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/...",
      targetName: "Production",
    }),
  ],
});
```

### 2. Legacy Multi-Target Direct Setup

You can configure multiple deployment targets for different environments:

```ts
import { defineConfig } from "sanity";
import { cloudflareDeployTool } from "sanity-plugin-cloudflare-deploy";

export default defineConfig({
  // ...
  plugins: [
    cloudflareDeployTool({
      title: "Deployments",
      defaultTarget: "production",
      targets: [
        {
          name: "production",
          label: "Production Site",
          environment: "production",
          deployHook:
            "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/xxx-prod-hook",
        },
        {
          name: "staging",
          label: "Staging Preview",
          environment: "staging",
          deployHook:
            "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/yyy-staging-hook",
        },
      ],
    }),
  ],
});
```

### 3. Optional: Live Build Status Tracking via Cloudflare API

> **Security warning:** In this version, the Cloudflare API token used by browser-side live tracking is included in the Studio client bundle. Do not use a privileged or long-lived API token here. Server-side tracking is being addressed separately; the deploy proxy above protects Deploy Hook URLs only and does not proxy the Pages status API.


By providing Cloudflare API credentials, the plugin will poll Cloudflare's API to track live build stages, status changes (building, success, failure), and link directly to preview URLs:

```ts
import { defineConfig } from "sanity";
import { cloudflareDeployTool } from "sanity-plugin-cloudflare-deploy";

export default defineConfig({
  // ...
  plugins: [
    cloudflareDeployTool({
      deployHook:
        "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/...",
      targetName: "Production",
      cloudflare: {
        accountId: process.env.SANITY_STUDIO_CF_ACCOUNT_ID!,
        apiToken: process.env.SANITY_STUDIO_CF_API_TOKEN!,
        projectName: "my-pages-project",
      },
    }),
  ],
});
```

### Configuration Options

| Option          | Type                       | Default               | Description                                                          |
| --------------- | -------------------------- | --------------------- | -------------------------------------------------------------------- |
| `deployHook`    | `string`                   | `undefined`           | Legacy direct hook URL. Prefer `deployProxy` for Studio deployments. |
| `targetName`    | `string`                   | `"Production"`        | Label for the default deployment target.                             |
| `deployProxy`   | `{ endpoint: string }`     | `undefined`           | Secure Worker proxy endpoint; target hook URLs stay server-side.      |
| `targets`       | `CloudflareDeployTarget[]` | `[]`                  | List of deployment targets for multi-target environments.            |
| `defaultTarget` | `string`                   | `undefined`           | The name of the target selected by default.                          |
| `title`         | `string`                   | `"Cloudflare Deploy"` | Custom title displayed in the Studio tool navigation.                |
| `enableHistory` | `boolean`                  | `true`                | Persist and display deployment history in Sanity Studio.             |
| `cloudflare`    | `CloudflareApiConfig`      | `undefined`           | Cloudflare account & API credentials for live build status tracking. |

## License

[MIT](LICENSE) © Tino Mazorodze

## Develop & test

This plugin uses [@sanity/plugin-kit](https://github.com/sanity-io/plugins/tree/main/packages/@sanity/plugin-kit)
with default configuration for build & watch scripts.

See [Testing a plugin in Sanity Studio](https://github.com/sanity-io/plugins/tree/main/packages/@sanity/plugin-kit#testing-a-plugin-in-sanity-studio)
on how to run this plugin with hotreload in the studio.
