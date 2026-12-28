import { Router } from "express";
import { authenticateOwner } from "../middleware/authenticateOwner";
import { validate } from "../middleware/validate";
import * as controller from "../controllers/OwnerChurchController";

/*
  Wiring only (CONVENTIONS section 2, BLUEPRINT section 3). Every handler body,
  and every schema it validates against, is in
  `controllers/OwnerChurchController.ts`.

  `authenticateOwner` guards the whole router and `scopeToChurch` is absent on
  purpose: an operator has no church to be scoped to, and running these behind
  it would be asking for a church id that does not exist. The guard is the
  router's rather than each route's so a route added below cannot be the one
  that forgets it.
*/
export const ownerChurchesRouter = Router();

ownerChurchesRouter.use(authenticateOwner);

ownerChurchesRouter.get("/", controller.list);

ownerChurchesRouter.post(
  "/",
  validate({ body: controller.createChurchSchema }),
  controller.create,
);

ownerChurchesRouter.get("/:id", controller.show);

ownerChurchesRouter.patch(
  "/:id",
  validate({ body: controller.updateChurchSchema }),
  controller.update,
);
