import AuthForm from "@/components/auth-form";

export default function LoginPage() {
  return (
    <main className="flex items-start justify-center px-4 py-16">
      <AuthForm mode="login" />
    </main>
  );
}
