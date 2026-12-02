import { Suspense } from "react";
import { ForgotPasswordForm } from "@/components/auth/password-forms";

export default function ForgotPasswordPage() {
  return (
    // ForgotPasswordForm reads ?error= from the URL (a dead reset link)
    <Suspense>
      <ForgotPasswordForm />
    </Suspense>
  );
}
