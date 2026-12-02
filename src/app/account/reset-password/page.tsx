import { Suspense } from "react";
import { ExpiredResetLink, ResetPasswordForm } from "@/components/auth/password-forms";
import { getCurrentUser } from "@/lib/auth";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <Gate />
    </Suspense>
  );
}

// The reset email link signs the user in (so does being signed in already, from Akun).
// Without a session the link was opened too late or in another browser.
async function Gate() {
  return (await getCurrentUser()) ? <ResetPasswordForm /> : <ExpiredResetLink />;
}
