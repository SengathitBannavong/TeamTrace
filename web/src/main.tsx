import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from './auth/AuthContext';
import { RequireAuth, RoleHomeRedirect } from './auth/RequireAuth';
import { AppLayout } from './components/AppLayout';
import { AdminHomePage } from './pages/admin/AdminHomePage';
import { InstructorHomePage } from './pages/instructor/InstructorHomePage';
import { InstructorPeerReviewPage } from './pages/instructor/InstructorPeerReviewPage';
import { InstructorFeedbackPage } from './pages/instructor/InstructorFeedbackPage';
import { InstructorFlagPage } from './pages/instructor/InstructorFlagPage';
import { InstructorFlagsPage } from './pages/instructor/InstructorFlagsPage';
import { InstructorGroupPage } from './pages/instructor/InstructorGroupPage';
import { InstructorStudentPage } from './pages/instructor/InstructorStudentPage';
import { InstructorPendingFlagsPage } from './pages/instructor/InstructorPendingFlagsPage';
import { InstructorProjectLayout } from './pages/instructor/InstructorProjectLayout';
import { InstructorProjectPage } from './pages/instructor/InstructorProjectPage';
import { InstructorGroupingPage } from './pages/instructor/InstructorGroupingPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { ProjectGroupsPage } from './pages/group/ProjectGroupsPage';
import { GroupRepositoryPage } from './pages/group/GroupRepositoryPage';
import { UiKitPage } from './pages/dev/UiKitPage';
import { StudentHomePage } from './pages/student/StudentHomePage';
import { StudentGroupsPage } from './pages/student/StudentGroupsPage';
import { StudentPeerReviewPage } from './pages/student/StudentPeerReviewPage';
import { StudentProjectLayout } from './pages/student/StudentProjectLayout';
import { StudentFeedbackPage } from './pages/student/StudentFeedbackPage';
import { StudentFlagPage } from './pages/student/StudentFlagPage';
import { StudentFlagsPage } from './pages/student/StudentFlagsPage';
import { StudentIndicatorsPage } from './pages/student/StudentIndicatorsPage';
import { LeaderGroupIndicatorsPage } from './pages/student/LeaderGroupIndicatorsPage';
import { TaskBoardPage } from './pages/task/TaskBoardPage';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route index element={<RoleHomeRedirect />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route element={<StudentProjectLayout />}>
                <Route path="groups/:groupId/repository" element={<GroupRepositoryPage />} />
                <Route path="groups/:groupId/tasks" element={<TaskBoardPage />} />
                <Route element={<RequireAuth roles={['STUDENT']} />}>
                  <Route
                    path="student/projects/:projectId/groups"
                    element={<ProjectGroupsPage />}
                  />
                  <Route
                    path="student/groups/:groupId/indicators"
                    element={<LeaderGroupIndicatorsPage />}
                  />
                </Route>
              </Route>
              {import.meta.env.DEV && <Route path="dev/ui" element={<UiKitPage />} />}
              <Route element={<RequireAuth roles={['STUDENT']} />}>
                <Route path="student" element={<StudentHomePage />} />
                <Route path="student/groups" element={<StudentGroupsPage />} />
                <Route path="student/feedback" element={<StudentFeedbackPage />} />
                <Route path="student/peer-review" element={<StudentPeerReviewPage />} />
                <Route path="student/indicators" element={<StudentIndicatorsPage />} />
                <Route path="student/flags" element={<StudentFlagsPage />} />
                <Route path="student/flags/:flagId" element={<StudentFlagPage />} />
              </Route>
              <Route element={<RequireAuth roles={['INSTRUCTOR']} />}>
                <Route path="instructor" element={<InstructorHomePage />} />
                <Route path="instructor/archive" element={<InstructorHomePage archive />} />
                <Route path="instructor/flags" element={<InstructorPendingFlagsPage />} />
                <Route path="instructor/projects/:projectId" element={<InstructorProjectLayout />}>
                  <Route index element={<InstructorProjectPage />} />
                  <Route path="flags" element={<InstructorFlagsPage />} />
                  <Route path="grouping" element={<InstructorGroupingPage />} />
                  <Route path="peer-review" element={<InstructorPeerReviewPage />} />
                  <Route path="feedback" element={<InstructorFeedbackPage />} />
                </Route>
                <Route
                  path="instructor/projects/:projectId/groups/:groupId"
                  element={<InstructorGroupPage />}
                />
                <Route
                  path="instructor/projects/:projectId/flags/:flagId"
                  element={<InstructorFlagPage />}
                />
                <Route
                  path="instructor/projects/:projectId/groups/:groupId/members/:memberId"
                  element={<InstructorStudentPage />}
                />
              </Route>
              <Route element={<RequireAuth roles={['ADMIN']} />}>
                <Route path="admin" element={<AdminHomePage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
