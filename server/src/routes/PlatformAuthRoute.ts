import { Router } from "express";
import { authenticateOwner } from "../middleware/authenticateOwner";
import { limitOwnerLoginAttempts } from "../middleware/limitOwnerLoginAttempts";
import { validate } from "../middleware/validate";
import * as controller from "../controllers/PlatformAuthController";

/// Wiring only (CONVENTIONS section 2, BLUEPRINT section 3). Every handler
/// body is in `controllers/PlatformAuthController.ts`.
export const platformAuthRouter = Router();

platformAuthRouter.post(
  "/login",
  limitOwnerLoginAttempts,
  validate({ body: controller.platformLoginSchema }),
  controller.login,
);

/*
  Refresh and logout carry their own credential in the body and must not sit
  behind `authenticateOwner`: the whole point of refreshing is that the access
  token has expired, and signing out with a dead access token has to work or a
  session can never be ended from the browser that holds it.

  Refresh is throttled on the same bucket as login. It takes a secret from the
  body and answers differently depending on whether that secret is good, which
  is the definition of something worth guessing at.
*/
platformAuthRouter.post(
  "/refresh",
  limitOwnerLoginAttempts,
  validate({ body: controller.platformRefreshSchema }),
  controller.refresh,
);

platformAuthRouter.post(
  "/logout",
  validate({ body: controller.platformLogoutSchema }),
  controller.logout,
);

platformAuthRouter.get("/me", authenticateOwner, controller.me);
