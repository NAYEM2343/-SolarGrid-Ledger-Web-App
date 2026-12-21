import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSession } from '../../services/session.jsx';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { authReady, isAuthenticated, actor, portal } = useSession();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="boot-screen">
        <span className="pulse-dot boot-dot" />
        <p className="muted-text">Connecting to SolarGrid API…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (allowedRoles && !allowedRoles.includes(actor?.role)) {
    const home = portal === 'admin' ? '/admin/overview' : '/user/dashboard';
    return <Navigate to={home} replace />;
  }

  return children || <Outlet />;
}
