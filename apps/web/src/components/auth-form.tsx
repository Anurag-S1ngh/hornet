"use client";

import { Button } from "@hornet/ui/components/button";
import { Input } from "@hornet/ui/components/input";
import { Label } from "@hornet/ui/components/label";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

type AuthFormProps = {
  mode: "login" | "signup";
};

export default function AuthForm({ mode }: AuthFormProps) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const login = useMutation(trpc.auth.login.mutationOptions());
  const signup = useMutation(trpc.auth.signup.mutationOptions());
  const mutation = mode === "login" ? login : signup;

  const isSignup = mode === "signup";

  function handleSuccess() {
    queryClient.invalidateQueries({ queryKey: trpc.auth.session.queryKey() });
    queryClient.invalidateQueries({ queryKey: trpc.auth.me.queryKey() });
    router.push("/dashboard");
    router.refresh();
  }

  function handleError(error: { message: string }) {
    toast.error(error.message);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSignup) {
      signup.mutate({ name, email, password }, { onSuccess: handleSuccess, onError: handleError });
      return;
    }

    login.mutate({ email, password }, { onSuccess: handleSuccess, onError: handleError });
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      {isSignup ? (
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete={isSignup ? "new-password" : "current-password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          required
        />
      </div>

      {mutation.error ? <p className="text-sm text-destructive">{mutation.error.message}</p> : null}

      <Button className="w-full" type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? "Please wait..." : isSignup ? "Create account" : "Sign in"}
      </Button>
    </form>
  );
}
