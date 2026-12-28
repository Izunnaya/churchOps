import type { AccessTokenPayload } from "../lib/auth";
import type { OwnerAccessTokenPayload } from "../lib/ownerAuth";

/*
  What the middleware puts on a request, declared once, in a file that is a
  declaration rather than a module with code in it.

  These three used to be declared inside the middleware that sets each one —
  `user` in authenticate.ts, `churchId` in scopeToChurch.ts, `operator` in
  authenticateOwner.ts. That reads well and compiles here, because
  server/tsconfig.json includes all of src. It breaks for anyone who compiles a
  subset: `declare global` inside a module applies only when that module is in
  the program, so frontend/tsconfig.test.json — which reaches server code
  through the imports in frontend/tests and so pulls in the controllers without
  the middleware — reported `Property 'user' does not exist on type 'Request'`
  seventeen times, and `npm run build` in frontend failed on it.

  A .d.ts that both projects include carries the augmentation whether or not
  the middleware is in the program. The middleware still owns the *setting* of
  each field; this file only says what the field is.
*/
declare global {
  namespace Express {
    interface Request {
      /// The verified session. Set by `authenticate`, from the bearer token.
      user?: AccessTokenPayload;

      /// The church this request acts for. Set by `scopeToChurch`, from the
      /// verified session, and nowhere else in the application.
      churchId?: string;

      /// The verified platform operator. Set by `authenticateOwner`, and never
      /// on a request that carries `user`: the two tokens are signed with
      /// different secrets and refused on each other's routes (DEC-14).
      operator?: OwnerAccessTokenPayload;
    }
  }
}
