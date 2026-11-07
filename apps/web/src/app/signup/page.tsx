import AuthForm from "@/components/auth-form";

export default function SignupPage() {
  return (
    <main className="flex items-start justify-center px-4 py-16">
      <AuthForm mode="signup" />
    </main>
  );
}
