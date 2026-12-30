import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '../LoginPage.jsx';
import { api } from '../../../services/liveApi.js';
import { renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      authAccounts: vi.fn(),
    },
  };
});

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.authAccounts.mockResolvedValue({
      users: [
        { id: 1, fullName: 'Amina Rahman', email: 'amina@example.test', role: 'prosumer', zoneId: 1, walletBalance: 538.75, isActive: true, accessCode: 'SG-ABC234' },
        { id: 3, fullName: 'Selina Karim', email: 'selina@example.test', role: 'consumer', zoneId: 1, walletBalance: 106.34, isActive: false, accessCode: 'SG-DEF567' },
      ],
      admins: [
        { id: 10, fullName: 'Kamal Sarker', email: 'kamal@example.test', role: 'operator', zoneId: 1, walletBalance: 0, isActive: true, accessCode: 'SG-OPS789' },
      ],
    });
  });

  it('renders 2 primary one-click demo logins (user and admin) plus expandable extra accounts', async () => {
    renderWithSession(<LoginPage />, {
      session: { actor: null, actorId: null, portal: null, isAuthenticated: false },
      route: '/login',
    });
    const userBtn = await screen.findByTestId('demo-login-user');
    const adminBtn = screen.getByTestId('demo-login-admin');
    expect(userBtn).toHaveTextContent('Demo User · Amina Rahman');
    expect(userBtn).toHaveTextContent('৳538.75');
    expect(userBtn).toHaveTextContent('#1 · SG-ABC234');
    expect(adminBtn).toHaveTextContent('Demo Admin · Grid operator');
    expect(adminBtn).toHaveTextContent('Kamal Sarker');
    expect(adminBtn).toHaveTextContent('ID #10 · SG-OPS789');

    // Expand extra accounts to verify suspended accounts stay disabled
    fireEvent.click(screen.getByText(/More resident accounts for testing/i));
    const suspendedBtn = screen.getByText('Selina Karim').closest('button');
    expect(suspendedBtn).toBeDisabled();
    expect(screen.getByText('Suspended')).toBeInTheDocument();
  });

  it('filters extra resident roles and switches to Admin Console tab cleanly', async () => {
    renderWithSession(<LoginPage />, {
      session: { actor: null, actorId: null, portal: null, isAuthenticated: false },
      route: '/login',
    });
    await screen.findByTestId('demo-login-user');
    fireEvent.click(screen.getByText(/More resident accounts for testing/i));
    fireEvent.click(screen.getByRole('button', { name: /Prosumer \(1\)/i }));
    expect(screen.queryByText('Selina Karim')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Admin Console' }));
    expect(screen.getByRole('button', { name: /Enter Admin Console/i })).toBeInTheDocument();
    expect(screen.getByTestId('demo-login-admin')).toBeInTheDocument();
  });

  it('submits Email / Gmail login with unique access code and displays API errors', async () => {
    const login = vi.fn().mockRejectedValue(new Error('Account deactivated.'));
    renderWithSession(<LoginPage />, {
      session: { actor: null, actorId: null, portal: null, isAuthenticated: false, login },
      route: '/login',
    });
    await screen.findByText('Amina Rahman');
    fireEvent.change(screen.getByLabelText(/Resident email \/ Gmail/i), {
      target: { value: 'amina@gmail.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enter Resident Portal/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter your unique access code');
    expect(login).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Unique access code/i), {
      target: { value: 'sg-abc234' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enter Resident Portal/i }));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ email: 'amina@gmail.com', accessCode: 'SG-ABC234' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Account deactivated.');
  });

  it('supports User ID login mode and Quick Demo Access with accessCode', async () => {
    const login = vi.fn().mockResolvedValue({
      participant: { id: 1, role: 'prosumer' },
      portal: 'user',
    });
    renderWithSession(<LoginPage />, {
      session: { actor: null, actorId: null, portal: null, isAuthenticated: false, login },
      route: '/login',
    });
    await screen.findByText('Amina Rahman');

    fireEvent.click(screen.getByRole('button', { name: 'User ID' }));
    fireEvent.change(screen.getByLabelText(/Resident User ID/i), { target: { value: 'abc' } });
    fireEvent.change(screen.getByLabelText(/Unique access code/i), { target: { value: 'SG-ABC234' } });
    fireEvent.click(screen.getByRole('button', { name: /Enter Resident Portal/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid numeric User ID');

    fireEvent.change(screen.getByLabelText(/Resident User ID/i), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Enter Resident Portal/i }));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ participantId: 1, accessCode: 'SG-ABC234' }),
    );

    login.mockClear();
    fireEvent.click(screen.getByTestId('demo-login-user'));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ participantId: 1, accessCode: 'SG-ABC234' }),
    );
    login.mockClear();
    fireEvent.click(screen.getByTestId('demo-login-admin'));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ participantId: 10, accessCode: 'SG-OPS789' }),
    );
  });
});
