import { unsupportedMethods } from "@/lib/api/respond";
import { env } from "@/env";
import { resendEventStore } from "@/lib/webhooks/resend-store";
import { createResendWebhookHandler } from "@/lib/webhooks/resend";

export const POST = createResendWebhookHandler({
  secret: () => env.RESEND_WEBHOOK_SECRET,
  store: () => resendEventStore,
});

export const { GET, PUT, PATCH, DELETE, HEAD, OPTIONS } = unsupportedMethods(["POST"]);
