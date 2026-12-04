import React from "react";

import { AuthLoginShell } from "@/components/auth/auth-login-shell";
import { GuestGuard } from "@/components/auth/guest-guard";
import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <AuthLoginShell>
      <GuestGuard>
        <LoginForm />
      </GuestGuard>
    </AuthLoginShell>
  );
}
