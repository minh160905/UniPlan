import {
  matchPath,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import type { Location } from "react-router";
import { lazy, Suspense } from 'react';
const Workspace = lazy(() => import('./Workspace'));
const WorkspacePage = lazy(() => import('./Workspace').then(module => ({ default: module.WorkspacePage })));
const AuthScreen = lazy(() => import('../features/auth/AuthScreen').then(module => ({ default: module.AuthScreen })));
const AccountLinkPage = lazy(() => import('../features/auth/AccountLinkPage').then(module => ({ default: module.AccountLinkPage })));
import { CurrentUser, useSession } from "./session";
import { errorMessage, isRecord } from "../client";
import { safeReturnPath } from "../lib/routes";

function SessionBoundary({
  publicRoute = false,
  registering = false,
}: {
  publicRoute?: boolean;
  registering?: boolean;
}) {
  const session = useSession();
  const location = useLocation();
  if (session.isPending)
    return <div className="startup-state min-h-screen grid place-content-center justify-items-center p-4 text-center">Đang tải UniPlan…</div>;
  if (session.isError)
    return (
      <div className="startup-state min-h-screen grid place-content-center justify-items-center p-4 text-center">
        <p role="alert">{errorMessage(session.error)}</p>
        <button className="primary-btn" onClick={() => session.refetch()}>
          Thử lại
        </button>
      </div>
    );
  if (publicRoute)
    return session.data ? (
      <Navigate
        to={safeReturnPath(
          isRecord(location.state) ? location.state.from : null,
        )}
        replace
      />
    ) : (
      <AuthScreen
        key={registering ? "register" : "login"}
        registering={registering}
      />
    );
  if (!session.data)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  return (
    <CurrentUser user={session.data}>
      <Outlet />
    </CurrentUser>
  );
}
function NotFound() {
  const navigate = useNavigate();
  return (
    <div className="content-page">
      <h2>Không tìm thấy trang</h2>
      <p>Đường dẫn này không tồn tại trong UniPlan.</p>
      <button className="secondary-btn" onClick={() => navigate("/dashboard")}>
        Về tổng quan
      </button>
    </div>
  );
}
export function AppRouter() {
  const location = useLocation();
  const detail = matchPath("/deadlines/:id", location.pathname);
  const id =
    detail?.params.id && /^\d+$/.test(detail.params.id)
      ? detail.params.id
      : null;
  const candidate: unknown = isRecord(location.state)
    ? location.state.background
    : null;
  const background =
    id &&
    isRecord(candidate) &&
    typeof candidate.pathname === "string" &&
    candidate.pathname.startsWith("/")
      ? (candidate as unknown as Location)
      : null;
  return (
    <Suspense fallback={<div className="startup-state min-h-screen grid place-content-center justify-items-center p-4 text-center">Đang tải UniPlan…</div>}><Routes location={background ?? location}>
      <Route path="/login" element={<SessionBoundary publicRoute />} />
      <Route path="/forgot-password" element={<AccountLinkPage mode="request" />} />
      <Route path="/reset-password" element={<AccountLinkPage mode="reset" />} />
      <Route path="/confirm-email" element={<AccountLinkPage mode="confirm" />} />
      <Route
        path="/register"
        element={<SessionBoundary publicRoute registering />}
      />
      <Route element={<SessionBoundary />}>
        <Route
          element={<Workspace detailId={id} background={Boolean(background)} />}
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route
            path="dashboard"
            element={<WorkspacePage page="dashboard" />}
          />
          <Route
            path="statistics"
            element={<WorkspacePage page="statistics" />}
          />
          <Route
            path="deadlines"
            element={<WorkspacePage page="deadlines" />}
          />
          <Route
            path="deadlines/:id"
            element={id ? <WorkspacePage page="deadlines" /> : <NotFound />}
          />
          <Route path="subjects" element={<WorkspacePage page="subjects" />} />
          <Route
            path="semesters"
            element={<WorkspacePage page="semesters" />}
          />
          <Route path="calendar" element={<WorkspacePage page="calendar" />} />
          <Route path="profile" element={<WorkspacePage page="profile" />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes></Suspense>
  );
}
