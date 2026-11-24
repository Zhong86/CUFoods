import Link from "next/link";

// Mock form; wire to supabase.auth.signInWithPassword / signUp next.
export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const isSignup = mode === "signup";
  return (
    <div className="card mx-auto max-w-sm p-6">
      <h1 className="text-xl font-bold">{isSignup ? "Create an account" : "Welcome back"}</h1>
      <form className="mt-4 space-y-3 text-sm">
        {isSignup && (
          <>
            <input className="input" placeholder="Full name" />
            <fieldset className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
                <input type="radio" name="role" defaultChecked className="accent-brand-500" />
                Student
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
                <input type="radio" name="role" className="accent-brand-500" />
                Tenant
              </label>
            </fieldset>
          </>
        )}
        <input className="input" type="email" placeholder="Campus email" />
        <input className="input" type="password" placeholder="Password" />
        <button
          type="button"
          className="w-full rounded-xl bg-brand-500 py-2.5 font-semibold text-white hover:bg-brand-600"
        >
          {isSignup ? "Sign Up" : "Login"}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        {isSignup ? "Already have an account? " : "New to CU Foods? "}
        <Link href={isSignup ? "/login" : "/signup"} className="text-brand-600 hover:underline">
          {isSignup ? "Login" : "Sign Up"}
        </Link>
      </p>
    </div>
  );
}
