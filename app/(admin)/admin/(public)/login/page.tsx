import { Suspense } from "react";
import { safeAdminNext } from "@/shared/admin-next";
import { LoginForm } from "../../../_components/LoginForm";

async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <LoginForm next={safeAdminNext(params["next"])} forbidden={params["error"] === "forbidden"} reauth={params["reauth"] === "1"} />;
}

export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <>
      <h1 className="text-h2 font-display text-ink">Admin sign-in</h1>
      <Suspense fallback={null}>
        <Login searchParams={searchParams} />
      </Suspense>
    </>
  );
}
