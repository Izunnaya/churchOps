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

platformAuthRouter.get("/me", authenticateOwner, controller.me);
