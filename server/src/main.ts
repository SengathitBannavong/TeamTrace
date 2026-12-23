import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPrisma } from './common/persistence/prisma.js';
import { EventBus } from './common/event/EventBus.js';
import { PrismaGitAccountRepository } from './modules/git/repository/GitAccountRepository.js';
import { GitAccountService } from './modules/git/service/GitAccountService.js';
import { GitHubOAuthState } from './modules/git/service/GitHubOAuthState.js';
import { PrismaRepositoryLinkRepository } from './modules/git/repository/RepositoryLinkRepository.js';
import { PrismaEmailClaimRepository } from './modules/git/repository/EmailClaimRepository.js';
import { GitClaimService } from './modules/git/service/GitClaimService.js';
import { GitDataQuery } from './modules/git/service/GitDataQuery.js';
import { PrismaGitDataRepository } from './modules/git/repository/GitDataRepository.js';
import { GitRepositoryService } from './modules/git/service/GitRepositoryService.js';
import { GitSyncService } from './modules/git/service/GitSyncService.js';
import { PrismaGitSyncRepository } from './modules/git/repository/GitSyncRepository.js';
import { PrismaHealthRepository } from './modules/health/repository/HealthRepository.js';
import { HealthService } from './modules/health/service/HealthService.js';
import { PrismaUserRepository } from './modules/identity/repository/UserRepository.js';
import { AuthService } from './modules/identity/service/AuthService.js';
import { BcryptPasswordHasher } from './modules/identity/service/PasswordHasher.js';
import { JwtTokenService } from './modules/identity/service/TokenService.js';
import { UserService } from './modules/identity/service/UserService.js';
import { PrismaJoinRequestRepository } from './modules/project/repository/JoinRequestRepository.js';
import { GroupJoinService } from './modules/project/service/GroupJoinService.js';
import { PrismaGroupRepository } from './modules/project/repository/GroupRepository.js';
import { GroupService } from './modules/project/service/GroupService.js';
import { PrismaProjectRepository } from './modules/project/repository/ProjectRepository.js';
import { RandomJoinCodeGenerator } from './modules/project/service/JoinCodeGenerator.js';
import { ProjectService } from './modules/project/service/ProjectService.js';
import { FeedbackService } from './modules/feedback/service/FeedbackService.js';
import { PrismaFeedbackRepository } from './modules/feedback/repository/FeedbackRepository.js';
import { NotificationListener } from './modules/identity/service/NotificationListener.js';
import { PrismaNotificationRepository } from './modules/identity/repository/NotificationRepository.js';
import { NotificationService } from './modules/identity/service/NotificationService.js';
import { CoInstructorService } from './modules/project/service/co-instructor.service.js';
import { PrismaCoInstructorRepository } from './modules/project/repository/co-instructor.repository.js';
import { PrismaTaskRepository } from './modules/task/repository/TaskRepository.js';
import { TaskService } from './modules/task/service/TaskService.js';
import { ProjectCloseScheduler } from './infrastructure/scheduler/ProjectCloseScheduler.js';
import {
  SyncScheduler,
  startSyncSchedulerAfterRecovery,
} from './infrastructure/scheduler/SyncScheduler.js';
import { GitHubBoundary } from './subsystem/github/GitHubBoundary.js';
import { GitHubSubsystemController } from './subsystem/github/GitHubSubsystemController.js';
import type { IGitSource } from './subsystem/github/IGitSource.js';
import { UnconfiguredGitSource } from './subsystem/github/UnconfiguredGitSource.js';
import { GitHubOAuthBoundary } from './subsystem/github/GitHubOAuthBoundary.js';
import { GitHubOAuthController } from './subsystem/github/GitHubOAuthController.js';
import { GitHubOAuthSubsystem } from './subsystem/github/GitHubOAuthSubsystem.js';
import type { IGitHubOAuth } from './subsystem/github/IGitHubOAuth.js';
import { UnconfiguredGitHubOAuth } from './subsystem/github/UnconfiguredGitHubOAuth.js';
import { GitHubSubsystem } from './subsystem/github/GitHubSubsystem.js';
import { PrismaPeerReviewRepository } from './modules/peerreview/repository/PeerReviewRepository.js';
import { PeerReviewService } from './modules/peerreview/service/PeerReviewService.js';

import { PrismaAnalysisRepository } from './modules/analysis/repository/AnalysisRepository.js';
import { PrismaFlagRepository } from './modules/analysis/repository/FlagRepository.js';
import { FlagReviewService } from './modules/analysis/service/FlagReviewService.js';
import { AnalysisTriggerListener } from './modules/analysis/service/AnalysisTriggerListener.js';
import { ContributionAnalysisService } from './modules/analysis/service/ContributionAnalysisService.js';
import { PeerReviewQuery } from './modules/peerreview/service/PeerReviewQuery.js';
import { TaskQuery } from './modules/task/service/TaskQuery.js';
import { AnomalyDetectionController } from './subsystem/anomaly/AnomalyDetectionController.js';
import { AnomalyDetectionSubsystem } from './subsystem/anomaly/AnomalyDetectionSubsystem.js';
import { IsolationForestBoundary } from './subsystem/anomaly/IsolationForestBoundary.js';

import { LLMBoundary } from './subsystem/llm/LLMBoundary.js';
import { LLMSubsystem } from './subsystem/llm/LLMSubsystem.js';
import { LLMSubsystemController } from './subsystem/llm/LLMSubsystemController.js';
import { PointSuggestionService } from './modules/task/service/PointSuggestionService.js';

// Composition root: the only place that wires concrete classes together.
const config = loadConfig();
const prisma = createPrisma(config.DATABASE_URL);
const events = new EventBus();
const notificationRepository = new PrismaNotificationRepository(prisma);
new NotificationListener(notificationRepository).subscribe(events);

const users = new PrismaUserRepository(prisma);
const hasher = new BcryptPasswordHasher();

const groupService = new GroupService(new PrismaGroupRepository(prisma), events);
const feedbackService = new FeedbackService(
  new PrismaFeedbackRepository(prisma),
  groupService,
  events,
);
const projectRepository = new PrismaProjectRepository(prisma);
const userService = new UserService(users, hasher);
const coInstructorService = new CoInstructorService(
  projectRepository,
  new PrismaCoInstructorRepository(prisma),
  userService,
);
const githubConfigured = Boolean(config.GITHUB_APP_ID && config.GITHUB_APP_PRIVATE_KEY_PATH);
// Without GitHub credentials the git endpoints still start; GitHub-backed ones answer 503.
const github: IGitSource =
  config.GITHUB_APP_ID && config.GITHUB_APP_PRIVATE_KEY_PATH
    ? new GitHubSubsystem(
        new GitHubSubsystemController(
          new GitHubBoundary(config.GITHUB_APP_ID, config.GITHUB_APP_PRIVATE_KEY_PATH),
        ),
      )
    : new UnconfiguredGitSource();
const oauthSettings =
  config.GITHUB_OAUTH_CLIENT_ID &&
  config.GITHUB_OAUTH_CLIENT_SECRET &&
  config.GITHUB_OAUTH_CALLBACK_URL
    ? { clientId: config.GITHUB_OAUTH_CLIENT_ID, callbackUrl: config.GITHUB_OAUTH_CALLBACK_URL }
    : null;
const githubOAuth: IGitHubOAuth =
  oauthSettings && config.GITHUB_OAUTH_CLIENT_SECRET
    ? new GitHubOAuthSubsystem(
        new GitHubOAuthController(
          new GitHubOAuthBoundary(oauthSettings.clientId, config.GITHUB_OAUTH_CLIENT_SECRET),
        ),
      )
    : new UnconfiguredGitHubOAuth();
const gitAccounts = new PrismaGitAccountRepository(prisma);
const gitSyncRepository = new PrismaGitSyncRepository(prisma);
const gitSyncService = new GitSyncService(gitSyncRepository, github, events);
const gitDataQuery = new GitDataQuery(new PrismaGitDataRepository(prisma));
const taskRepository = new PrismaTaskRepository(prisma);
const peerReviewRepository = new PrismaPeerReviewRepository(prisma);
const projectService = new ProjectService(
  projectRepository,
  new RandomJoinCodeGenerator(),
  coInstructorService,
);
const analysisRepository = new PrismaAnalysisRepository(prisma);
await analysisRepository.failInterruptedRuns();
const analysisService = new ContributionAnalysisService(
  analysisRepository,
  groupService,
  projectService,
  new TaskQuery(taskRepository),
  gitDataQuery,
  new PeerReviewQuery(peerReviewRepository),
  new AnomalyDetectionSubsystem(new AnomalyDetectionController(new IsolationForestBoundary())),
  events,
);
new AnalysisTriggerListener(analysisService).subscribe(events);

const app = createApp({
  health: new HealthService(new PrismaHealthRepository(prisma)),
  auth: new AuthService(
    users,
    hasher,
    new JwtTokenService(config.JWT_SECRET, config.JWT_EXPIRES_IN_HOURS),
  ),
  users: userService,
  groupJoin: new GroupJoinService(new PrismaJoinRequestRepository(prisma), events),
  groupManagement: groupService,
  projects: projectService,
  git: new GitRepositoryService(
    new PrismaRepositoryLinkRepository(prisma),
    groupService,
    github,
    gitSyncService,
    gitDataQuery,
    gitAccounts,
  ),
  gitClaims: new GitClaimService(new PrismaEmailClaimRepository(prisma), groupService, events),
  gitAccount: new GitAccountService(
    gitAccounts,
    githubOAuth,
    new GitHubOAuthState(config.JWT_SECRET),
    oauthSettings,
  ),
  tasks: new TaskService(taskRepository, groupService, events),
  // UC28 is on only when an API key, endpoint and model are configured.
  pointSuggestions:
    config.LLM_API_KEY && config.LLM_BASE_URL && config.LLM_MODEL
      ? new PointSuggestionService(
          new LLMSubsystem(
            new LLMSubsystemController(
              new LLMBoundary(
                config.LLM_API_KEY,
                config.LLM_BASE_URL,
                config.LLM_MODEL,
                config.LLM_TIMEOUT_MS,
              ),
            ),
          ),
          groupService,
        )
      : undefined,
  feedback: feedbackService,
  peerReview: new PeerReviewService(peerReviewRepository, events),
  notifications: new NotificationService(notificationRepository),
  analysis: analysisService,
  flags: new FlagReviewService(new PrismaFlagRepository(prisma), groupService, events),
});

await new ProjectCloseScheduler(projectService).start();

if (githubConfigured) {
  const scheduler = new SyncScheduler(config.SYNC_CRON, gitSyncService);
  await startSyncSchedulerAfterRecovery(gitSyncRepository, scheduler);
} else {
  console.log('GitHub sync disabled');
}

app.listen(config.PORT, (error) => {
  if (error) throw error; // Express 5 passes listen errors here, for example EADDRINUSE
  console.log(`TeamTrace API on http://localhost:${config.PORT}/api/v1`);
});
