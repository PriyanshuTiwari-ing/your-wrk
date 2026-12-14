import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/server/security/auth-guard";
import { requireAdminPage } from "@/server/security/auth-guard-page";
import { SetupMfa } from "../../../../_components/SetupMfa";

/**
 * Needs a session (requireAdmin with `mfa: false`) but not two-factor, since this is where it is set up. An admin
 * who already has it goes to the dashboard.
 */
async function Setup() {
  await requireAdminPage({ mfa: false });
  const session = await getSession();
  if (session?.user.twoFactorEnabled === true) redirect("/admin");
  return <SetupMfa />;
}

export default function SecuritySetupPage() {
  return (
    <>
      <h1 className="text-h2 font-display text-ink">Set up two-factor</h1>
      <Suspense fallback={null}>
        <Setup />
      </Suspense>
    </>
  );
}
