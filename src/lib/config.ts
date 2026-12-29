import type {
  CloudflareApiConfig,
  CloudflareDeployToolConfig,
  NormalizedDeployTarget,
} from "../types";
import { DEFAULT_TOOL_NAME, DEFAULT_TOOL_TITLE } from "./constants";

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0) return false;

  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeConfig(config?: CloudflareDeployToolConfig): {
  targets: NormalizedDeployTarget[];
  defaultTargetName: string;
  enableHistory: boolean;
  title: string;
  name: string;
} {
  const rootConfig = config || {};
  const targets: NormalizedDeployTarget[] = [];
  const deployProxyEndpoint = rootConfig.deployProxy?.endpoint;

  if (Array.isArray(rootConfig.targets) && rootConfig.targets.length > 0) {
    for (const target of rootConfig.targets) {
      if (target && (target.deployHook || deployProxyEndpoint)) {
        targets.push({
          name: target.name || "production",
          label: target.label || target.name || "Production",
          deployHook: target.deployHook,
          deployProxyEndpoint,
          environment: target.environment || target.name || "production",
          cloudflare: target.cloudflare || rootConfig.cloudflare,
        });
      }
    }
  }

  // Single-target setup. The proxy can replace a direct hook entirely.
  if (
    targets.length === 0 &&
    (rootConfig.deployHook || deployProxyEndpoint)
  ) {
    const targetName = rootConfig.targetName || "Production";
    targets.push({
      name: targetName.toLowerCase().replace(/\s+/g, "-"),
      label: targetName,
      deployHook: rootConfig.deployHook,
      deployProxyEndpoint,
      environment: "production",
      cloudflare: rootConfig.cloudflare,
    });
  }

  const defaultTargetName =
    rootConfig.defaultTarget &&
    targets.some((target) => target.name === rootConfig.defaultTarget)
      ? rootConfig.defaultTarget
      : targets[0]?.name || "production";

  return {
    targets,
    defaultTargetName,
    enableHistory: rootConfig.enableHistory ?? true,
    title: rootConfig.title ?? DEFAULT_TOOL_TITLE,
    name: rootConfig.name ?? DEFAULT_TOOL_NAME,
  };
}

export function validateConfig(config?: CloudflareDeployToolConfig): string[] {
  const errors: string[] = [];

  if (!config) {
    errors.push("Plugin configuration is missing.");
    return errors;
  }

  const hasDeployHook = Boolean(config.deployHook);
  const hasTargets = Array.isArray(config.targets) && config.targets.length > 0;
  const hasValidProxy = isHttpsUrl(config.deployProxy?.endpoint);

  if (config.deployProxy && !hasValidProxy) {
    errors.push("'deployProxy.endpoint' must be a valid HTTPS URL.");
  }

  if (!hasDeployHook && !hasTargets && !hasValidProxy) {
    errors.push(
      "Missing deployment target. Provide 'deployProxy.endpoint', 'deployHook', or an array of 'targets'.",
    );
  }

  if (hasTargets) {
    config.targets?.forEach((target, index) => {
      if (!target.name) {
        errors.push(`Target at index ${index} is missing required 'name'.`);
      }

      if (!target.deployHook && !hasValidProxy) {
        errors.push(
          `Target '${target.name || index}' needs a 'deployHook' URL or a root-level 'deployProxy.endpoint'.`,
        );
      }
    });

    if (
      config.defaultTarget &&
      !config.targets?.some((target) => target.name === config.defaultTarget)
    ) {
      errors.push(
        `defaultTarget '${config.defaultTarget}' was not found in targets list.`,
      );
    }
  }

  const checkCloudflareConfig = (cf?: CloudflareApiConfig, context = "root") => {
    if (!cf) return;
    if (!cf.accountId || typeof cf.accountId !== "string") {
      errors.push(
        `Cloudflare API config (${context}) is missing valid 'accountId'.`,
      );
    }
    if (!cf.apiToken || typeof cf.apiToken !== "string") {
      errors.push(
        `Cloudflare API config (${context}) is missing valid 'apiToken'.`,
      );
    }
    if (!cf.projectName || typeof cf.projectName !== "string") {
      errors.push(
        `Cloudflare API config (${context}) is missing valid 'projectName'.`,
      );
    }
  };

  checkCloudflareConfig(config.cloudflare, "plugin config");
  config.targets?.forEach((target) => {
    if (target.cloudflare) {
      checkCloudflareConfig(target.cloudflare, `target '${target.name}'`);
    }
  });

  return errors;
}
