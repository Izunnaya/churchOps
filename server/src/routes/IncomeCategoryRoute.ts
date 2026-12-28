import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { scopeToChurch } from "../middleware/scopeToChurch";
import { validate } from "../middleware/validate";
import * as controller from "../controllers/IncomeCategoryController";

/// Wiring only (CONVENTIONS section 2, BLUEPRINT section 3). Every handler
/// body, and every schema it validates against, is in
/// `controllers/IncomeCategoryController.ts`.
export const incomeCategoriesRouter = Router();

incomeCategoriesRouter.use(authenticate);
incomeCategoriesRouter.use(scopeToChurch);

incomeCategoriesRouter.get("/", authorize(...controller.MAY_READ), controller.list);

incomeCategoriesRouter.post(
  "/",
  authorize(...controller.MAY_WRITE),
  validate({ body: controller.createIncomeCategorySchema }),
  controller.create,
);

incomeCategoriesRouter.patch(
  "/:id",
  authorize(...controller.MAY_WRITE),
  validate({ body: controller.updateIncomeCategorySchema }),
  controller.update,
);

incomeCategoriesRouter.post(
  "/:id/rates",
  authorize(...controller.MAY_WRITE),
  validate({ body: controller.addBucketRateSchema }),
  controller.addRate,
);

incomeCategoriesRouter.delete("/:id", authorize(...controller.MAY_WRITE), controller.retire);
