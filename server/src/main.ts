import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPrisma } from './common/persistence/prisma.js';
import { PrismaHealthRepository } from './modules/health/repository/HealthRepository.js';
import { HealthService } from './modules/health/service/HealthService.js';
import { PrismaUserRepository } from './modules/identity/repository/UserRepository.js';
import { AuthService } from './modules/identity/service/AuthService.js';
import { BcryptPasswordHasher } from './modules/identity/service/PasswordHasher.js';
import { JwtTokenService } from './modules/identity/service/TokenService.js';
import { UserService } from './modules/identity/service/UserService.js';
import { PrismaGroupRepository } from './modules/project/repository/GroupRepository.js';
import { GroupService } from './modules/project/service/GroupService.js';
import { PrismaProjectRepository } from './modules/project/repository/ProjectRepository.js';
import { RandomJoinCodeGenerator } from './modules/project/service/JoinCodeGenerator.js';
import { ProjectService } from './modules/project/service/ProjectService.js';

// Composition root: the only place that wires concrete classes together.
const config = loadConfig();
const prisma = createPrisma(config.DATABASE_URL);

const users = new PrismaUserRepository(prisma);
const hasher = new BcryptPasswordHasher();

const app = createApp({
  health: new HealthService(new PrismaHealthRepository(prisma)),
  auth: new AuthService(
    users,
    hasher,
    new JwtTokenService(config.JWT_SECRET, config.JWT_EXPIRES_IN_HOURS),
  ),
  users: new UserService(users, hasher),
  groupManagement: new GroupService(new PrismaGroupRepository(prisma)),
  projects: new ProjectService(new PrismaProjectRepository(prisma), new RandomJoinCodeGenerator()),
});

app.listen(config.PORT, () => {
  console.log(`TeamTrace API on http://localhost:${config.PORT}/api/v1`);
});
