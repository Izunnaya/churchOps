import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { PlatformOperatorStatus } from "../generated/prisma/enums";
import { verifyPassword } from "../lib/auth";
import { signOwnerAccessToken } from "../lib/ownerAuth";
import { unauthorized } from "../lib/errors";

/*
  Sign-in for a platform operator, DEC-14/19 (CONVENTIONS section 6). A
  separate surface from the church `AuthController` on purpose: a
  `PlatformOperator` carries no `churchId`, holds no church role, and is
  reached by its own routes rather than scoped through `scopeToChurch`.

  Scope for this slice, per DEC-15, is sign-in and "who am I" only. There is
  no endpoint that creates an operator (see REVIEW-FINDINGS F-17 for the same
  call on church accounts) and nothing here reads platform metadata yet.
*/

/// One exported schema per request type, at the top of the controller that
/// uses it (BLUEPRINT section 3).
export const platformLoginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

function presentOperator(operator: { id: string; email: string; status: PlatformOperatorStatus }) {
  return { id: operator.id, email: operator.email, status: operator.status };
}

export async function login(req: Request, res: Response) {
  const { email, password: plain } = req.body as z.infer<typeof platformLoginSchema>;

  const operator = await prisma.platformOperator.findUnique({ where: { email } });

  // One message for a wrong email, a wrong password and a disabled account,
  // so none of the three can be told apart from the response.
  const invalid = unauthorized("That email or password is not right.");
  if (!operator) throw invalid;
  if (!(await verifyPassword(plain, operator.passwordHash))) throw invalid;
  if (operator.status === PlatformOperatorStatus.DISABLED) throw invalid;

  const accessToken = signOwnerAccessToken(operator.id);

  res.json({
    data: {
      accessToken,
      operator: presentOperator(operator),
    },
  });
}

export async function me(req: Request, res: Response) {
  const operator = await prisma.platformOperator.findUnique({
    where: { id: req.operator!.sub },
  });

  // The operator named in a verified token can only disappear or be disabled
  // between tokens being issued and used; either way, the same refusal every
  // other missing or inaccessible row gets.
  if (!operator || operator.status === PlatformOperatorStatus.DISABLED) {
    throw unauthorized("Your session has expired. Please sign in again.");
  }

  res.json({ data: presentOperator(operator) });
}
