import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { badRequest } from "../lib/errors";

type Schemas = {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
};

/// Field-level messages go straight to the form, so the validation state the
/// design calls for on every action screen has something to render.
export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    for (const key of ["body", "query", "params"] as const) {
      const schema = schemas[key];
      if (!schema) continue;

      const result = schema.safeParse(req[key]);
      if (!result.success) {
        const fields: Record<string, string> = {};
        for (const issue of result.error.issues) {
          const path = issue.path.join(".") || key;
          if (!fields[path]) fields[path] = issue.message;
        }
        return next(badRequest("Please check the highlighted fields.", { fields }));
      }

      if (key === "query") replaceQuery(req, result.data);
      else req[key] = result.data as never;
    }
    next();
  };
}

/*
  `req.query` is the one of the three that cannot be assigned.

  Express 5 defines it on the request prototype as a getter with no setter
  (`express/lib/request.js:217`), and the getter re-parses the query string and
  returns a NEW object on every access — `req.query === req.query` is false.
  So the `Object.assign(req.query, parsed)` that used to be here wrote into a
  throwaway object and the handler read the raw strings: every `z.coerce` and
  every `.default()` on a query schema was silently discarded, and
  `GET /api/offerings?take=25` reached Prisma with the string "25" and answered
  500. Plain assignment is not the alternative — with no setter on the
  prototype accessor it throws in a module's strict mode.

  Redefining the property as a plain value is the documented Express 5 pattern
  for this, and it is why the prototype descriptor is `configurable: true`.
  Every handler goes on reading `req.query` as it reads `req.body`, so nothing
  downstream has to know this happened.

  `body` and `params` are not accessors at all — nothing defines them on the
  prototype; body-parser and the router assign them as ordinary own properties
  — so the assignment above has always worked for those two. Verified, not
  assumed, on express 5.2.1.
*/
function replaceQuery(req: Request, parsed: unknown): void {
  Object.defineProperty(req, "query", {
    value: parsed,
    configurable: true,
    writable: true,
    enumerable: true,
  });
}
