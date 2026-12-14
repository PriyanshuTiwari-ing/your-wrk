import { Body, Container, Head, Html, Preview } from "@react-email/components";
import type { ReactNode } from "react";

/**
 * Shared frame for the emails. Email clients ignore external CSS and custom properties, so the site's
 * colours and fonts are repeated here as plain inline values (the light theme of app/globals.css).
 * Web fonts do not load in most clients: the stacks fall back to system fonts.
 */
export const colors = {
  canvas: "#f5f4ef",
  hairline: "#d8d5cc",
  ink: "#141413",
  muted: "#595751",
  accent: "#b53d24",
} as const;

export const fonts = {
  sans: 'Inter, "Segoe UI", -apple-system, Helvetica, Arial, sans-serif',
  display: '"Plus Jakarta Sans", Inter, "Segoe UI", -apple-system, Helvetica, Arial, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace',
} as const;

export function Layout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ margin: 0, backgroundColor: colors.canvas, color: colors.ink, fontFamily: fonts.sans }}>
        <Container style={{ maxWidth: "560px", margin: "0 auto", padding: "32px 24px" }}>{children}</Container>
      </Body>
    </Html>
  );
}
