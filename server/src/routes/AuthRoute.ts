import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { limitLoginAttempts } from "../middleware/limitLoginAttempts";
import { validate } from "../middleware/validate";
import * as controller from "../controllers/AuthController";

/// Wiring only (CONVENTIONS section 2, BLUEPRINT section 3). Every handler
/// body, and every schema it validates against, is in
/// `controllers/AuthController.ts`.
export const authRouter = Router();

// --- signup cycle --------------------------------------------------------

authRouter.post(
  "/verify-email",
  validate({ body: controller.verifyEmailSchema }),
  controller.verifyEmail,
);

// --- sign in -------------------------------------------------------------

authRouter.post(
  "/login",
  limitLoginAttempts,
  validate({ body: controller.loginSchema }),
  controller.login,
);

authRouter.post("/refresh", validate({ body: controller.refreshSchema }), controller.refresh);

authRouter.post("/logout", validate({ body: controller.logoutSchema }), controller.logout);

// --- password ------------------------------------------------------------

authRouter.post(
  "/forgot-password",
  validate({ body: controller.forgotPasswordSchema }),
  controller.forgotPassword,
);

authRouter.post(
  "/reset-password",
  validate({ body: controller.resetPasswordSchema }),
  controller.resetPassword,
);

// --- profile -------------------------------------------------------------

authRouter.get("/me", authenticate, controller.me);

authRouter.post(
  "/change-password",
  authenticate,
  validate({ body: controller.changePasswordSchema }),
  controller.changePassword,
);
