import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPrisma } from './common/persistence/prisma.js';
import { PrismaHealthRepository } from './modules/health/repository/HealthRepository.js';
import { HealthService } from './modules/health/service/HealthService.js';
import { PrismaUserRepository } from './modules/identity/repository/UserRepository.js';
import { AuthService } from './modules/identity/service/AuthService.js';
import { BcryptPasswordHasher } from './modules/identity/service/PasswordHasher.js';

// Composition root: the only place that wires concrete classes together.
const config = loadConfig();
const prisma = createPrisma(config.DATABASE_URL);

const app = createApp({
  health: new HealthService(new PrismaHealthRepository(prisma)),
  auth: new AuthService(new PrismaUserRepository(prisma), new BcryptPasswordHasher()),
});

app.listen(config.PORT, () => {
  console.log(`TeamTrace API on http://localhost:${config.PORT}/api/v1`);
});
