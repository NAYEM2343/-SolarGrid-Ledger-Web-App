import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import ProtectedRoute from '../ProtectedRoute.jsx';
import { SessionContext } from '../../../services/session.jsx';
import { makeSession, mockParticipants } from '../../../test/renderWithSession.jsx';

function mountAt(path, sessionOverrides) {
  const value = makeSession(sessionOverrides);
  return render(
    <SessionContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/login" element={<h1>Login Screen</h1>} />
          <Route path="/user/dashboard" element={<h1>Resident Home</h1>} />
          <Route path="/admin/overview" element={<h1>Admin Home</h1>} />
          <Route element={<ProtectedRoute allowedRoles={['operator']} />}>
            <Route path="/admin/secret" element={<h1>Operator Secret</h1>} />
          </Route>
          <Route element={<ProtectedRoute allowedRoles={['prosumer', 'consumer']} />}>
            <Route path="/user/area" element={<h1>Resident Area</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>,
  );
}

describe('ProtectedRoute', () => {
  it('redirects unauthenticated visitors to /login', () => {
    mountAt('/admin/secret', { actor: null, actorId: null, portal: null, isAuthenticated: false });
    expect(screen.getByText('Login Screen')).toBeInTheDocument();
  });

  it('blocks residents from admin routes and redirects to /user/dashboard', () => {
    mountAt('/admin/secret', { actor: mockParticipants[0], portal: 'user' });
    expect(screen.getByText('Resident Home')).toBeInTheDocument();
  });

  it('blocks operators from resident routes and redirects to /admin/overview', () => {
    mountAt('/user/area', { actor: mockParticipants[2], portal: 'admin' });
    expect(screen.getByText('Admin Home')).toBeInTheDocument();
  });

  it('renders authorized route content for matching roles', () => {
    mountAt('/admin/secret', { actor: mockParticipants[2], portal: 'admin' });
    expect(screen.getByText('Operator Secret')).toBeInTheDocument();
  });
});
