import { Router } from "express";
import { Role } from "../generated/prisma/enums";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { scopeToChurch } from "../middleware/scopeToChurch";
import { validate } from "../middleware/validate";
import * as controller from "../controllers/OfferingController";

/// Wiring only (CONVENTIONS section 2, BLUEPRINT section 3). Every handler
/// body, and every schema it validates against, is in
/// `controllers/OfferingController.ts`.
export const offeringsRouter = Router();

offeringsRouter.use(authenticate);
offeringsRouter.use(scopeToChurch);

/// Finance is visible to the Secretary and the Pastor, and writable only by the
/// Treasurer. The Pastor's only write is approval, which has its own route.
const canView = authorize(Role.TREASURER, Role.SECRETARY, Role.PASTOR);
const canEdit = authorize(Role.TREASURER);

// --- history -------------------------------------------------------------

offeringsRouter.get("/", canView, validate({ query: controller.listQuery }), controller.list);

offeringsRouter.get("/:id", canView, controller.detail);

// --- draft ---------------------------------------------------------------

offeringsRouter.post("/", canEdit, validate({ body: controller.startSchema }), controller.start);

// --- categories ----------------------------------------------------------

offeringsRouter.post(
  "/:id/categories",
  canEdit,
  validate({ body: controller.addCategorySchema }),
  controller.addCategory,
);

offeringsRouter.patch(
  "/:id/categories/:categoryId",
  canEdit,
  validate({ body: controller.updateCategorySchema }),
  controller.updateCategory,
);

offeringsRouter.delete("/:id/categories/:categoryId", canEdit, controller.removeCategory);

// --- state changes -------------------------------------------------------

offeringsRouter.post("/:id/finalize", canEdit, controller.finalize);

offeringsRouter.post("/:id/approve", authorize(Role.PASTOR), controller.approve);

offeringsRouter.post(
  "/:id/comments",
  authorize(Role.PASTOR, Role.SECRETARY, Role.TREASURER),
  validate({ body: controller.commentSchema }),
  controller.comment,
);

offeringsRouter.post(
  "/:id/revisions",
  canEdit,
  validate({ body: controller.reviseSchema }),
  controller.revise,
);
