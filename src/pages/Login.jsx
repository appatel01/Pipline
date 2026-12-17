
import { useState } from "react";
import { supabase } from "../lib/supabase";
import { Sparkles, ArrowRight } from "lucide-react";

export default function Login() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleGoogleLogin() {
    try {
      setLoading(true);
      setError("");

      // Tell App.jsx to open SetupIntro after Google login.
      sessionStorage.setItem(
        "piplineShowSetupAfterGoogle",
        "true"
      );

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (error) {
        throw error;
      }

    } catch (err) {
      console.error("Google authentication error:", err);

      sessionStorage.removeItem(
        "piplineShowSetupAfterGoogle"
      );

      setError(err.message || "Unable to connect to Google.");
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-card">

        <div className="login-mascot">
          <Sparkles size={30} />
        </div>

        <h1>Welcome to Pipline.</h1>

        <p>
          Your AI career agent for students.

          Find opportunities, improve your resume,
          discover clients and build your future
          with Pip.
        </p>

        <button
          className="google-login-button"
          onClick={handleGoogleLogin}
          disabled={loading}
        >
          {loading ? (
            "Connecting to Google..."
          ) : (
            <>
              <svg
                width="21"
                height="21"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.71 7.18l7.19 5.59c4.2-3.88 6.56-9.6 6.56-17.24z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.91-5.81l-7.19-5.59c-2 1.35-4.57 2.15-8.72 2.15-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>

              Continue with Google

              <ArrowRight size={18} />
            </>
          )}
        </button>

        {error && (
          <p className="login-error">
            {error}
          </p>
        )}

        <div className="login-divider">
          <span>SECURE SIGN IN</span>
        </div>

        <small>
          By continuing, you agree to use Pipline responsibly.
          Your account is protected by Google authentication.
        </small>

      </div>
    </main>
  );
}
