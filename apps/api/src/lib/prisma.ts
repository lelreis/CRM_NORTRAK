import { PrismaClient } from "@prisma/client";
import { env } from "../env.js";

// URL montada a partir de DB_HOST, DB_PORT, DB_USER, DB_PASSWORD e DB_NAME
export const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
