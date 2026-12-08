import cookieParser from 'cookie-parser';
import express from 'express';
import { errorHandler, notFound } from './common/http/errors.js';
import { healthRouter } from './modules/health/controller/HealthController.js';
import type { IHealthService } from './modules/health/service/HealthService.js';
import { authRouter } from './modules/identity/controller/AuthController.js';
import { userRouter } from './modules/identity/controller/UserController.js';
import type { IAuthService } from './modules/identity/service/AuthService.js';
import type { IUserService } from './modules/identity/service/UserService.js';
import { groupRouter } from './modules/project/controller/GroupController.js';
import type { IProjectTeamService } from './modules/project/service/ProjectTeamService.js';
import { taskRouter } from './modules/task/controller/TaskController.js';
import type { ITaskService } from './modules/task/service/TaskService.js';

export type AppServices = {
  health: IHealthService;
  auth: IAuthService;
  users: IUserService;
  groups?: IProjectTeamService;
  tasks?: ITaskService;
};

export function createApp(services: AppServices) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(healthRouter(services.health));
  api.use(authRouter(services.auth));
  api.use(userRouter(services.users, services.auth));
  if (services.groups) api.use(groupRouter(services.groups, services.auth));
  if (services.tasks) api.use(taskRouter(services.tasks, services.auth));
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
