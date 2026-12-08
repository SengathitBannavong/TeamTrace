import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { EventBus } from './common/event/EventBus.js';
import { createPrisma } from './common/persistence/prisma.js';
import { PrismaHealthRepository } from './modules/health/repository/HealthRepository.js';
import { HealthService } from './modules/health/service/HealthService.js';
import { PrismaNotificationRepository } from './modules/identity/repository/NotificationRepository.js';
import { PrismaUserRepository } from './modules/identity/repository/UserRepository.js';
import { AuthService } from './modules/identity/service/AuthService.js';
import { registerNotificationListeners } from './modules/identity/service/NotificationListener.js';
import { NotificationService } from './modules/identity/service/NotificationService.js';
import { BcryptPasswordHasher } from './modules/identity/service/PasswordHasher.js';
import { JwtTokenService } from './modules/identity/service/TokenService.js';
import { UserService } from './modules/identity/service/UserService.js';
import { PrismaProjectTeamRepository } from './modules/project/repository/ProjectTeamRepository.js';
import { ProjectTeamService } from './modules/project/service/ProjectTeamService.js';
import { PrismaTaskRepository } from './modules/task/repository/TaskRepository.js';
import { TaskService } from './modules/task/service/TaskService.js';

// Composition root: the only place that wires concrete classes together.
const config = loadConfig();
const prisma = createPrisma(config.DATABASE_URL);

const events = new EventBus();
const users = new PrismaUserRepository(prisma);
const hasher = new BcryptPasswordHasher();
const notifications = new NotificationService(new PrismaNotificationRepository(prisma));
registerNotificationListeners(events, notifications);

const projectTeam = new ProjectTeamService(new PrismaProjectTeamRepository(prisma));
const tasks = new TaskService(new PrismaTaskRepository(prisma), projectTeam, events);

const app = createApp({
  health: new HealthService(new PrismaHealthRepository(prisma)),
  auth: new AuthService(
    users,
    hasher,
    new JwtTokenService(config.JWT_SECRET, config.JWT_EXPIRES_IN_HOURS),
  ),
  users: new UserService(users, hasher),
  groups: projectTeam,
  tasks,
});

app.listen(config.PORT, () => {
  console.log(`TeamTrace API on http://localhost:${config.PORT}/api/v1`);
});
