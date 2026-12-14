import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-sm">
        <h1 className="mb-1 text-xl font-semibold">Survivor CRM</h1>
        <p className="mb-6 text-sm text-muted-foreground">Devam etmek için giriş yapın.</p>
        <LoginForm />
      </div>
    </main>
  );
}
