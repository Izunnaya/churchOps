/*
  Nothing protected renders until the server has said who you are.

  The gate is the server's answer to `/me`, not the presence of a token. A
  token is a fifteen-minute snapshot and the account behind it can be disabled
  or lose a role inside that window — `scopeToChurch` re-reads the account on
  every request for exactly that reason (finding F-21) — so a client that
  trusted its own token would keep rendering a screen the server has already
  stopped answering.

  While the answer is in flight this renders nothing rather than a signed-out
  state. Flashing the sign-in page at someone who is signed in is a bug people
  report as "it logged me out", and on a slow vestry connection it would be the
  normal experience.
*/

import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useSession } from "@/api/AuthApi";

const ProtectedRoute = () => {
  const { user, isLoading } = useSession();
  const location = useLocation();

  if (isLoading) return null;

  /*
    `state` carries where they were going, so sign-in can return them there.
    `replace` keeps the protected URL out of history: a Back press after
    signing out must not put a protected screen back on screen, which Build
    Spec 16.10 asks for directly.
  */
  if (!user) {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
