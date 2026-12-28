/*
  Nothing in the platform console renders until the server has said who the
  operator is.

  The same shape as the church ProtectedRoute, and separate from it for the same
  reason the sessions are separate: a church user signing in must not open the
  console, and an operator signing in must not open a church. Asking
  `useSession` here would admit the wrong account type on the right token.

  The gate is the server's answer to `/api/owner/auth/me`, not the presence of a
  token. An operator can be set DISABLED inside the life of a token they already
  hold, which is why PlatformAuthController.me re-reads the row rather than
  trusting what the token says.

  While the answer is in flight this renders nothing rather than a signed-out
  state. Flashing the sign-in form at somebody who is signed in reads as "it
  logged me out", and on a slow connection it would be the normal experience.
*/

import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useOwnerSession } from "@/api/OwnerAuthApi";

const OwnerProtectedRoute = () => {
  const { operator, isLoading } = useOwnerSession();
  const location = useLocation();

  if (isLoading) return null;

  /*
    `state` carries where they were going, so sign-in can return them there.
    `replace` keeps the console URL out of history, so a Back press after
    signing out cannot put the console back on screen.
  */
  if (!operator) {
    return (
      <Navigate to="/owner/sign-in" replace state={{ from: location.pathname }} />
    );
  }

  return <Outlet />;
};

export default OwnerProtectedRoute;
