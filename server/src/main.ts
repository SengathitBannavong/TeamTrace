import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPrisma } from './common/persistence/prisma.js';
import { PrismaHealthRepository } from './modules/health/repository/HealthRepository.js';
import { HealthService } from './modules/health/service/HealthService.js';

// Composition root: the only place that wires concrete classes together.
const config = loadConfig();
const prisma = createPrisma(config.DATABASE_URL);

const app = createApp({
  health: new HealthService(new PrismaHealthRepository(prisma)),
});

app.listen(config.PORT, () => {
  console.log(`TeamTrace API on http://localhost:${config.PORT}/api/v1`);
});
