import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/password-forms";
import { requireUser } from "@/lib/auth";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <Gate />
    </Suspense>
  );
}

// The reset email link signs the user in, so this page needs a session.
async function Gate() {
  await requireUser("/account/reset-password");
  return <ResetPasswordForm />;
}
