import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { SignupPage } from './pages/SignupPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { MyDocumentsPage } from './pages/MyDocumentsPage.jsx';
import { SharedWithMePage } from './pages/SharedWithMePage.jsx';
import { UploadDocumentPage } from './pages/UploadDocumentPage.jsx';
import { DocumentDetailsPage } from './pages/DocumentDetailsPage.jsx';
import { AuditLogsPage } from './pages/AuditLogsPage.jsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.jsx';
import { ProfilePage } from './pages/ProfilePage.jsx';

function AppRoutes() {
  const { user } = useAuth();

  // Keying Routes by user identity forces full state reset on logout or user switch
  return (
    <Routes key={user?.id || 'anonymous'}>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/documents" element={<MyDocumentsPage />} />
        <Route path="/shared" element={<SharedWithMePage />} />
        <Route path="/upload" element={<UploadDocumentPage />} />
        <Route path="/documents/:id" element={<DocumentDetailsPage />} />
        <Route path="/audit-logs" element={<AuditLogsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>

      <Route element={<ProtectedRoute requireAdmin />}>
        <Route path="/admin" element={<AdminDashboardPage />} />
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
