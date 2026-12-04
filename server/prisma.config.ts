import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

if (existsSync('../.env')) process.loadEnvFile('../.env'); // Prisma 7 no longer reads .env itself

// The schema is pulled from db/ddl.sql (spec/06-database.md); never edit schema.prisma by hand.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
