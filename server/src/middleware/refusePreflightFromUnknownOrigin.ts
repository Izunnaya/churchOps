import type { NextFunction, Request, Response } from "express";
import { env } from "../lib/env";

/*
  A preflight from an origin that is not on the allow-list never reaches cors.

  cors answers one with 204 plus Access-Control-Allow-Methods and
  Access-Control-Allow-Headers and no Access-Control-Allow-Origin. That is
  effective — the missing origin header is what makes the browser throw the
  response away — but it publishes the method and header list this app accepts
  to every origin on the internet, and it reads as permission to anyone
  eyeballing it.

  `Vary: Origin` is set by hand because this response no longer passes through
  cors, which used to set it on exactly this one. Without it, a shared cache
  that stored the bare 204 from a hostile origin would serve it back for the
  real frontend's preflight, and every write from the app would fail for the
  lifetime of that cache entry.

  Only the preflight is short-circuited. A request with no Origin header is not
  a browser cross-origin request at all, and a simple cross-origin request is
  still answered by the router and still unreadable to the page that sent it,
  because cors withholds the header the browser needs to hand it over.
*/
export function refusePreflightFromUnknownOrigin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const origin = req.headers.origin;

  if (req.method === "OPTIONS" && origin && !env.corsOrigins.includes(origin)) {
    res.vary("Origin");
    res.status(204).end();
    return;
  }

  next();
}
