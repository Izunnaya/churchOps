/*
  Sign in as the platform operator.

  NOT FROM A FRAME. The canvas has no owner sign-in artboard — O1 to O7 all
  begin with the operator already inside — and CLAUDE.md says to build from real
  frames rather than invent screens. This is the exception it has to be: the
  console was reachable by anyone who typed /owner, and a door had to exist
  before the lock could. It is built only from the owner kit's own tokens and
  components, so it is consistent with the rest; it introduces no new visual
  idea that a designer would then have to undo. Replace it with the frame when
  there is one.

  Outside OwnerLayout on purpose. The shell carries navigation to churches,
  WhatsApp health and notifications, and none of that is reachable yet by
  somebody who has not signed in — rendering it around this form would show the
  console's own structure to whoever asked for the URL.

  The failure copy never says which half was wrong, because the server answers a
  wrong email and a wrong password identically and repeating the distinction
  here would hand back what that refusal is protecting.
*/

import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { ownerSignInProblem, useOwnerSignIn } from "@/api/OwnerAuthApi";
import { PrimaryButton } from "@/owner/components/Buttons";
import Field from "@/owner/components/Field";

type FromState = { from?: string } | null;

const OwnerSignInPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, isSigningIn } = useOwnerSignIn();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  /// Where the guard turned them away from, so sign-in returns them there
  /// rather than always to the churches list.
  const intended = (location.state as FromState)?.from ?? "/owner";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await signIn({ email: email.trim(), password });
      navigate(intended, { replace: true });
    } catch (error) {
      toast.error(ownerSignInProblem(error));
    }
  };

  const incomplete = email.trim().length === 0 || password.length === 0;

  return (
    <div className="flex min-h-dvh items-center justify-center bg-owner-page px-4 py-10 text-owner-ink">
      <form onSubmit={handleSubmit} noValidate className="w-full max-w-sm">
        <h1 className="text-owner-ink owner-page-title">Church Operations</h1>
        <p className="mt-1.5 text-owner-ink-3 text-body">
          Sign in to the platform console.
        </p>

        <div className="mt-9 grid gap-5">
          <Field
            label="Email"
            type="email"
            autoComplete="username"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <Field
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>

        {/*
          Disabled while empty and while the request is in flight. The second
          matters more than it looks: a double submit on a slow connection is
          two sign-in attempts, and the throttle counts both against this
          operator's own allowance.
        */}
        <PrimaryButton type="submit" disabled={incomplete || isSigningIn} className="mt-8 w-full">
          {isSigningIn ? "Signing in…" : "Sign in"}
        </PrimaryButton>

        <p className="mt-6 text-owner-ink-3 text-secondary">
          Operator accounts are created by whoever runs this platform. There is
          no sign-up and no password reset here yet.
        </p>
      </form>
    </div>
  );
};

export default OwnerSignInPage;
