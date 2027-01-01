import { createRemoteJWKSet, jwtVerify } from "jose";

interface Env {
  /** Full Cloudflare Access team issuer, e.g. https://example.cloudflareaccess.com */
  TEAM_DOMAIN: string;
  /** AUD tag from the Cloudflare Access self-hosted application. */
  POLICY_AUD: string;
  /** Comma-separated exact Studio origins, no paths. */
  ALLOWED_ORIGINS: string;
  /** JSON object mapping workspace:target keys to Deploy Hook URLs. Store as a Worker secret. */
  DEPLOY_HOOKS: string;
}

const jwksByIssuer = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getJwks(issuer: string) {
  let jwks = jwksByIssuer.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    jwksByIssuer.set(issuer, jwks);
  }
  return jwks;
}

function allowedOrigins(env: Env): Set<string> {
  return new Set(
    env.ALLOWED_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
}

function corsHeaders(origin: string): Headers {
  return new Headers({
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  });
}

function json(
  body: Record<string, unknown>,
  status: number,
  origin?: string,
): Response {
  const headers = origin ? corsHeaders(origin) : new Headers();
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

async function verifyAccess(request: Request, env: Env): Promise<void> {
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion) {
    throw new Error("Cloudflare Access identity assertion is missing.");
  }

  const issuer = env.TEAM_DOMAIN.replace(/\/$/, "");
  if (!issuer.startsWith("https://") || !env.POLICY_AUD) {
    throw new Error("The Worker Access issuer or audience is not configured.");
  }

  await jwtVerify(assertion, getJwks(issuer), {
    issuer,
    audience: env.POLICY_AUD,
  });
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === "string")
  );
}

function loadDeployHooks(env: Env): Record<string, string> {
  let hooks: unknown;
  try {
    hooks = JSON.parse(env.DEPLOY_HOOKS);
  } catch {
    throw new Error("DEPLOY_HOOKS must contain a valid JSON object.");
  }

  if (!isStringRecord(hooks)) {
    throw new Error("DEPLOY_HOOKS must be an object containing only string values.");
  }

  return hooks;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const allowed = allowedOrigins(env);
    const url = new URL(request.url);
    const isHealthNavigation = url.pathname === "/health" && request.method === "GET" && !origin;

    // A top-level navigation to /health has no Origin header. Allow that one
    // route so a user can complete the Access login before returning to Studio.
    if ((origin && !allowed.has(origin)) || (!origin && !isHealthNavigation)) {
      return new Response("Origin is not allowed.", {
        status: 403,
        headers: { "Cache-Control": "no-store" },
      });
    }

    // The Studio sends a CORS-safelisted text/plain POST, so browsers do not
    // need to send a preflight. Keep OPTIONS for diagnostics and other clients.
    if (request.method === "OPTIONS" && origin) {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (url.pathname === "/health" && request.method === "GET") {
      try {
        await verifyAccess(request, env);
        return json({ ok: true, service: "cloudflare-pages-deploy-proxy" }, 200, origin || undefined);
      } catch {
        return json({ ok: false, error: "Cloudflare Access authentication is required." }, 401, origin || undefined);
      }
    }

    // All API calls require an explicit allowed Studio Origin. This check is
    // separate from Access authentication; CORS is not an authentication layer.
    if (!origin) {
      return new Response("Origin is required.", {
        status: 403,
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (url.pathname !== "/deploy" || request.method !== "POST") {
      return json({ accepted: false, error: "Not found." }, 404, origin);
    }

    try {
      await verifyAccess(request, env);
    } catch {
      return json(
        {
          accepted: false,
          error:
            "Cloudflare Access authentication failed. Open the proxy health URL, sign in, and retry.",
        },
        401,
        origin,
      );
    }

    if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("text/plain")) {
      return json(
        { accepted: false, error: "Expected a text/plain target name." },
        415,
        origin,
      );
    }

    const targetName = (await request.text()).trim();
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(targetName)) {
      return json({ accepted: false, error: "Invalid deployment target." }, 400, origin);
    }

    let hooks: Record<string, string>;
    try {
      hooks = loadDeployHooks(env);
    } catch (error) {
      return json(
        {
          accepted: false,
          outcome: "rejected",
          error: error instanceof Error ? error.message : "Worker configuration is invalid.",
        },
        500,
        origin,
      );
    }

    const workspace = url.searchParams.get("workspace");
    if (!workspace || !["ibzim", "ibsa", "ibng"].includes(workspace)) {
      return json({ accepted: false, outcome: "rejected", error: "A valid workspace query parameter is required." }, 400, origin);
    }

    const hookKey = `${workspace}:${targetName}`;
    const deployHook = hooks[hookKey];
    if (!deployHook || !/^https:\/\/api\.cloudflare\.com\/client\/v4\/pages\/webhooks\/deploy_hooks\/[\w-]+$/.test(deployHook)) {
      return json(
        { accepted: false, outcome: "rejected", error: `No valid Deploy Hook is configured for workspace '${workspace}' and target '${targetName}'.` },
        404,
        origin,
      );
    }

    try {
      const upstream = await fetch(deployHook, {
        method: "POST",
        signal: AbortSignal.timeout(15_000),
      });

      if (!upstream.ok) {
        return json(
          {
            accepted: false,
            outcome: "rejected",
            error: `Cloudflare rejected the Deploy Hook request (HTTP ${upstream.status}).`,
          },
          502,
          origin,
        );
      }

      return json({ accepted: true, target: targetName }, 202, origin);
    } catch {
      return json(
        {
          accepted: false,
          outcome: "unknown",
          error: "The Worker could not confirm Cloudflare's response. The deployment may have been triggered; check Cloudflare before retrying.",
        },
        502,
        origin,
      );
    }
  },
};
