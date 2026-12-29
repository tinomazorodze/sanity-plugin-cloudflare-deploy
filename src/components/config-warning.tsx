import { Card, Stack, Flex, Heading, Text, Box } from "@sanity/ui";
import { WarningOutlineIcon } from "@sanity/icons/WarningOutline";

interface ConfigWarningProps {
  errors: string[];
}

export function ConfigWarning({ errors }: ConfigWarningProps) {
  return (
    <Card tone="caution" padding={[3, 4, 4]} radius={3} border>
      <Stack gap={4}>
        <Flex align="center" gap={2}>
          <WarningOutlineIcon style={{ fontSize: "1.5em" }} />
          <Heading size={2}>Configuration Required</Heading>
        </Flex>

        <Text size={1}>
          The Cloudflare Deploy plugin requires at least one configured target
          and a deployment endpoint. For cross-origin Studios, use the secure
          Cloudflare Worker deploy proxy.
        </Text>

        {errors.length > 0 && (
          <Card padding={3} radius={2} tone="critical">
            <Stack gap={1}>
              <Text size={1} weight="semibold">
                Configuration Issues:
              </Text>
              {errors.map((err) => (
                <Text key={err} size={1}>
                  • {err}
                </Text>
              ))}
            </Stack>
          </Card>
        )}

        <Stack gap={2}>
          <Text size={1} weight="semibold">
            Recommended setup: secure Cloudflare Pages deploy proxy
          </Text>
          <Text size={1}>
            1. Deploy the included Access-protected Worker example from the
            package repository.
          </Text>
          <Text size={1}>
            2. Create a Deploy Hook for each Pages project and store the URLs
            in the Worker secret named <strong>DEPLOY_HOOKS</strong>.
          </Text>
          <Text size={1}>
            3. Protect the Worker hostname with Cloudflare Access and allow
            your Studio origin in the Worker configuration.
          </Text>
          <Text size={1}>
            4. Configure the public Worker endpoint in your Sanity Studio:
          </Text>

          <Box paddingTop={1}>
            <pre className="p-3 bg-zinc-900 text-zinc-200 rounded text-xs overflow-x-auto font-mono">
              {`// sanity.config.ts
import { cloudflareDeployTool } from "sanity-plugin-cloudflare-deploy";

export default defineConfig({
  // ...
  plugins: [
    cloudflareDeployTool({
      deployProxy: {
        endpoint: process.env.SANITY_STUDIO_CLOUDFLARE_DEPLOY_PROXY!,
      },
      targets: [
        {
          name: "production",
          label: "Production",
          environment: "production",
        },
      ],
    }),
  ],
});`}
            </pre>
          </Box>
        </Stack>
      </Stack>
    </Card>
  );
}
