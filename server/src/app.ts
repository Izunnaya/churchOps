import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./lib/env";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { preventResponseCaching } from "./middleware/preventResponseCaching";
import { refusePreflightFromUnknownOrigin } from "./middleware/refusePreflightFromUnknownOrigin";
import { authRouter } from "./routes/AuthRoute";
import { incomeCategoriesRouter } from "./routes/IncomeCategoryRoute";
import { offeringsRouter } from "./routes/OfferingRoute";
import { ownerChurchesRouter } from "./routes/OwnerChurchRoute";
import { platformAuthRouter } from "./routes/PlatformAuthRoute";

/*
  The Express application, with no server attached.

  It is separate from index.ts so a test can exercise it through supertest
  without binding a port — two suites binding 4000 at once is a flake nobody
  enjoys diagnosing, and a test that needs a free port is a test that fails for
  reasons unrelated to the code.

  The order below is the whole of this file's job and it is not arbitrary.
  helmet sets its headers on every response, including the refusals;
  preventResponseCaching does the same for the two directives that keep a
  shared cache out of one church's figures; the preflight refusal answers a
  cross-origin probe from an unknown origin before cors can describe this app
  to it; cors decides who may read a real response; express.json parses the
  body; /health and the routers answer; and the two handlers at the bottom turn
  anything left — an unmatched route or a thrown error — into the one error
  envelope.
*/
export const app = express();

/*
  First, so the headers are on the 404s and the 500s too, not only on the
  successful responses.

  helmet's defaults are what is wanted here: nosniff, a same-origin frame
  policy, a strict referrer policy and HSTS. It also removes the X-Powered-By
  header Express sets, which announces the framework and its version range to
  anyone fingerprinting the host for known Express issues.

  The frame policy is SAMEORIGIN, which is helmet's default and the approved
  one (CONVENTIONS section 6). DENY would have to be asked for by name —
  `helmet({ xFrameOptions: { action: "deny" } })` — and is not what runs here.
*/
app.use(helmet());

/*
  Who `req.ip` is, which decides whose budget the login throttle spends.

  Left off, Express reports the socket address. Behind a proxy that is the
  proxy, so every caller in the world shares one budget and the first flood
  locks everyone out. Set to a hop count, Express walks that many entries back
  from the right of X-Forwarded-For and reports the one the proxy appended.

  The hop count is `trust proxy`'s only safe form here. `true` believes the
  whole header, so a caller who sends their own X-Forwarded-For gets a new
  address — and a new allowance — on every attempt, which removes the throttle
  rather than fixing it. TRUST_PROXY_HOPS defaults to 0, so a server reached
  directly, and every local run, behaves as before.
*/
if (env.trustProxyHops > 0) {
  app.set("trust proxy", env.trustProxyHops);
}

app.use(preventResponseCaching);
app.use(refusePreflightFromUnknownOrigin);

/*
  An explicit allow-list, set before the first router rather than after it.
  The default `cors()` answers every origin with `*`, which pairs badly with a
  session carried in an Authorization header: any page on the internet could
  read a church's figures with a token it had got hold of. CORS_ORIGIN holds
  the deployed frontend; local work falls back to the Vite dev server.
*/
app.use(cors({ origin: env.corsOrigins }));
app.use(express.json());

/// Liveness only. It deliberately does not touch the database: that is what
/// the startup connection check in index.ts is for, and a liveness probe that
/// fails when Postgres is down is answering a different question.
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

/*
  The feature routers.

  The two church-owned routers authenticate and then resolve the caller's
  church from the verified session before any of their own handlers run, so
  neither has an endpoint that takes a church as a parameter. The auth router
  deliberately does neither at the router level: /login, /forgot-password,
  /reset-password and /verify-email have to be reachable by someone who is not
  signed in, so /me and /change-password carry `authenticate` on themselves
  instead.

  The paths are plural and match Build Spec section 10, which is also what
  `frontend/src/lib/api-client.ts` is written against.
*/
app.use("/api/auth", authRouter);
app.use("/api/offerings", offeringsRouter);
app.use("/api/income-categories", incomeCategoriesRouter);

/*
  The platform operator surface. Mounted under its own prefix, never under
  `/api/auth`, so it is reachable but never mistaken for the church-facing
  surface above: a platform operator is a separate account in a separate
  table (DEC-14/19), and none of the church routers' middleware runs here.
*/
app.use("/api/owner/auth", platformAuthRouter);
app.use("/api/owner/churches", ownerChurchesRouter);

/*
  Last, and in this order. notFoundHandler turns an unmatched route into the
  same `{ error: { code, message } }` envelope every other failure uses, rather
  than Express's default HTML page — which is what a client would otherwise
  have to parse during an incident. It answers with the same fixed sentence a
  missing row gets, so neither one tells the caller the other exists.
*/
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
