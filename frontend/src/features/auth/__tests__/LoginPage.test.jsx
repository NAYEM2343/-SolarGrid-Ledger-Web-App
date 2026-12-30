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

  it('renders demo accounts with taka balances, IDs, access codes, and disables suspended accounts', async () => {
    renderWithSession(<LoginPage />, {
      session: { actor: null, actorId: null, portal: null, isAuthenticated: false },
      route: '/login',
    });
    expect(await screen.findByText('Amina Rahman')).toBeInTheDocument();
    expect(screen.getByText('৳538.75')).toBeInTheDocument();
    expect(screen.getByText(/#1 · SG-ABC234/)).toBeInTheDocument();
    const suspendedBtn = screen.getByText('Selina Karim').closest('button');
    expect(suspendedBtn).toBeDisabled();
    expect(screen.getByText('Suspended')).toBeInTheDocument();
  });

  it('switches to Admin Console tab and filters resident roles cleanly', async () => {
    renderWithSession(<LoginPage />, {
      session: { actor: null, actorId: null, portal: null, isAuthenticated: false },
      route: '/login',
    });
    await screen.findByText('Amina Rahman');
    fireEvent.click(screen.getByRole('button', { name: /Prosumer \(1\)/i }));
    expect(screen.queryByText('Selina Karim')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Admin Console' }));
    expect(await screen.findByText('Kamal Sarker')).toBeInTheDocument();
    expect(screen.getByText('GRID OPERATOR')).toBeInTheDocument();
    expect(screen.getByText(/ID #10 · SG-OPS789/)).toBeInTheDocument();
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
    fireEvent.click(screen.getByText('Amina Rahman').closest('button'));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ participantId: 1, accessCode: 'SG-ABC234' }),
    );
  });
});
