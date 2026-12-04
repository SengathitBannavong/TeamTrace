import { defineConfig } from 'prisma/config';

// The schema is pulled from db/ddl.sql (spec/06-database.md); never edit schema.prisma by hand.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
