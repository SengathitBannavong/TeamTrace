import cookieParser from 'cookie-parser';
import express from 'express';
import { errorHandler, notFound } from './common/http/errors.js';
import { gitAccountRouter } from './modules/git/controller/GitAccountController.js';
import type { IGitAccountService } from './modules/git/service/GitAccountService.js';
import { gitRouter } from './modules/git/controller/GitController.js';
import { gitClaimRouter } from './modules/git/controller/GitClaimController.js';
import type { IGitClaimService } from './modules/git/service/GitClaimService.js';
import type { IGitRepositoryService } from './modules/git/service/GitRepositoryService.js';
import { healthRouter } from './modules/health/controller/HealthController.js';
import type { IHealthService } from './modules/health/service/HealthService.js';
import { authRouter } from './modules/identity/controller/AuthController.js';
import { userRouter } from './modules/identity/controller/UserController.js';
import { notificationRouter } from './modules/identity/controller/NotificationController.js';
import type { INotificationService } from './modules/identity/service/NotificationService.js';
import type { IAuthService } from './modules/identity/service/AuthService.js';
import type { IUserService } from './modules/identity/service/UserService.js';
import { groupJoinRouter } from './modules/project/controller/GroupJoinController.js';
import type { IGroupJoinService } from './modules/project/service/GroupJoinService.js';
import { feedbackRouter } from './modules/feedback/controller/FeedbackController.js';
import type { IFeedbackService } from './modules/feedback/service/FeedbackService.js';
import { groupManagementRouter } from './modules/project/controller/GroupManagementController.js';
import type { IGroupService } from './modules/project/service/GroupService.js';
import { projectRouter } from './modules/project/controller/ProjectController.js';
import type { IProjectService } from './modules/project/service/ProjectService.js';
import { taskRouter } from './modules/task/controller/TaskController.js';
import type { IPointSuggestionService } from './modules/task/service/PointSuggestionService.js';
import type { ITaskService } from './modules/task/service/TaskService.js';
import { peerReviewRouter } from './modules/peerreview/controller/PeerReviewController.js';
import type { IPeerReviewService } from './modules/peerreview/service/PeerReviewService.js';

import { analysisRouter } from './modules/analysis/controller/AnalysisController.js';
import { flagRouter } from './modules/analysis/controller/FlagController.js';
import type { IFlagReviewService } from './modules/analysis/service/FlagReviewService.js';
import type { IContributionAnalysisService } from './modules/analysis/service/ContributionAnalysisService.js';

export type AppServices = {
  health: IHealthService;
  auth: IAuthService;
  users: IUserService;
  groupJoin?: IGroupJoinService;
  groupManagement?: IGroupService;
  projects?: IProjectService;
  git?: IGitRepositoryService;
  gitAccount?: IGitAccountService;
  gitClaims?: IGitClaimService;
  tasks?: ITaskService;
  pointSuggestions?: IPointSuggestionService;
  feedback?: IFeedbackService;
  peerReview?: IPeerReviewService;
  notifications?: INotificationService;
  analysis?: IContributionAnalysisService;
  flags?: IFlagReviewService;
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
  if (services.groupJoin) api.use(groupJoinRouter(services.groupJoin, services.auth));
  if (services.groupManagement) {
    api.use(groupManagementRouter(services.groupManagement, services.auth));
  }
  if (services.git) api.use(gitRouter(services.git, services.auth));
  if (services.gitClaims) api.use(gitClaimRouter(services.gitClaims, services.auth));
  if (services.gitAccount) api.use(gitAccountRouter(services.gitAccount, services.auth));
  if (services.projects) {
    api.use(projectRouter(services.projects, services.auth, services.groupManagement));
  }
  if (services.tasks) api.use(taskRouter(services.tasks, services.auth, services.pointSuggestions));
  if (services.feedback) api.use(feedbackRouter(services.feedback, services.auth));
  if (services.peerReview) api.use(peerReviewRouter(services.peerReview, services.auth));
  if (services.notifications) api.use(notificationRouter(services.notifications, services.auth));
  if (services.analysis) api.use(analysisRouter(services.analysis, services.auth));
  if (services.flags) api.use(flagRouter(services.flags, services.auth));
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
