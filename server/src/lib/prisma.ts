import { PrismaClient } from "../generated/prisma/client";

/// Imported for its side effect: `./env` is what loads `.env` — or `.env.test`
/// under a test run — and the constructor below reads `DATABASE_URL` from the
/// environment. Without this the client works only when something else happens
/// to import `./env` first, and a script that imports the client directly fails
/// with "Environment variable not found: DATABASE_URL" for no visible reason.
import "./env";

/// One client for the whole process. Controllers import it directly; there is no
/// data-access layer above it.
const prisma = new PrismaClient();

export default prisma;
export { prisma };
