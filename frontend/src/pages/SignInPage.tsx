/*
  A1, sign in.

  Neutral product sign-in: no crest, no church name, no church picker. DEC-01
  is still formally open, but the designer brief settles the page itself —
  "Neutral product sign-in" — and DEC-02 removed the need to pick a church,
  because one account belongs to exactly one church and the username resolves
  to it. A church-branded variant would have to know which church before anyone
  has signed in, which is the thing that cannot be known.

  The failure copy never says which half was wrong. The server answers a wrong
  username and a wrong password identically so neither can be used to discover
  whether an account exists, and repeating that distinction here would hand it
  back.
*/

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { reportSignInProblem, useSignIn } from "@/api/AuthApi";

const SignInPage = () => {
  const navigate = useNavigate();
  const { signIn, isSigningIn } = useSignIn();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await signIn({ username: username.trim(), password });
      navigate("/", { replace: true });
    } catch (error) {
      reportSignInProblem(error);
    }
  };

  const incomplete = username.trim().length === 0 || password.length === 0;

  return (
    <div className="mx-auto w-full max-w-sm py-10">
      <h1 className="text-page-title text-ink">Sign in</h1>
      <p className="mt-2 text-body text-ink-2">Use the account your church gave you.</p>

      <form className="mt-7" onSubmit={handleSubmit} noValidate>
        <label className="block">
          <span className="text-secondary text-ink-2">Username</span>
          <input
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className="mt-1 h-field w-full rounded-card border-control border-line-3 bg-surface px-3 text-ink"
          />
        </label>

        {/*
          The label wraps the field only, not the toggle. A <label> lends its
          whole text to the accessible name, so a Show button inside it made a
          screen reader announce the field as "Password Show".
        */}
        <div className="mt-4">
          <label htmlFor="password" className="block text-secondary text-ink-2">
            Password
          </label>
          <div className="mt-1 flex items-center gap-2 rounded-card border-control border-line-3 bg-surface pr-2">
            <input
              id="password"
              type={passwordVisible ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-field min-w-0 flex-1 rounded-card bg-surface px-3 text-ink"
            />
            <button
              type="button"
              aria-pressed={passwordVisible}
              onClick={() => setPasswordVisible((shown) => !shown)}
              className="min-h-touch rounded-card px-2 text-secondary text-ink-3"
            >
              {passwordVisible ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={incomplete || isSigningIn}
          className="mt-6 flex min-h-touch w-full items-center justify-center rounded-card bg-accent-blue px-4 text-body font-semibold text-white disabled:bg-line-3 disabled:text-ink-4"
        >
          {isSigningIn ? "Signing in…" : "Sign in"}
        </button>
      </form>

      {/*
        The reset journey is slice 1.15 and the screen behind this does not
        exist yet. A link that goes nowhere is worse than none, so this says
        where to go instead, which is also true of the product today: an
        account is created and recovered by the church, not self-service.
      */}
      <p className="mt-6 text-hint text-ink-3">
        Forgotten your password? Ask your church secretary to reset it.
      </p>
    </div>
  );
};

export default SignInPage;
