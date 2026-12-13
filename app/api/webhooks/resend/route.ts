import { env } from "@/env";
import { resendEventStore } from "@/lib/webhooks/resend-store";
import { createResendWebhookHandler } from "@/lib/webhooks/resend";

export const POST = createResendWebhookHandler({
  secret: () => env.RESEND_WEBHOOK_SECRET,
  store: () => resendEventStore,
});
