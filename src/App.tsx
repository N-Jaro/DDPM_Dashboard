import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import { AuthProvider, useAuth } from "./v2/AuthContext";
import { AppShell } from "./v2/components/AppShell";
import { IssuesPage } from "./v2/pages/IssuesPage";
import { LineReportPage } from "./v2/pages/LineReportPage";
import { LoginPage } from "./v2/pages/LoginPage";
import { MobileOfficerPage } from "./v2/pages/MobileOfficerPage";
import { OverviewPage } from "./v2/pages/OverviewPage";
import { RegisterPage } from "./v2/pages/RegisterPage";
import { ResourcesPage } from "./v2/pages/ResourcesPage";
import { UsersPage } from "./v2/pages/UsersPage";
import {
  isMobileViewport,
  prefersDesktop,
  setPreferDesktop,
} from "./v2/utils/device";

function RequireDesktopOrRedirect({ children }: { children: React.ReactNode }) {
  const [searchParams] = useSearchParams();
  const forceDesktop = searchParams.get("desktop") === "1";
  const forceMobile = searchParams.get("mobile") === "1";

  if (forceDesktop) {
    setPreferDesktop(true);
    return <>{children}</>;
  }
  if (forceMobile) {
    setPreferDesktop(false);
    return <Navigate to="/mobile" replace />;
  }
  if (isMobileViewport() && !prefersDesktop()) {
    return <Navigate to="/mobile" replace />;
  }
  return <>{children}</>;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-base font-medium">
        กำลังโหลดระบบศูนย์ติดตามภัยแล้ง จังหวัดขอนแก่น...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/line-report" element={<LineReportPage />} />
          <Route
            path="/mobile"
            element={
              <RequireAuth>
                <MobileOfficerPage />
              </RequireAuth>
            }
          />
          <Route
            element={
              <RequireAuth>
                <RequireDesktopOrRedirect>
                  <AppShell />
                </RequireDesktopOrRedirect>
              </RequireAuth>
            }
          >
            <Route path="/" element={<OverviewPage />} />
            <Route path="/issues" element={<IssuesPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/users" element={<UsersPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
