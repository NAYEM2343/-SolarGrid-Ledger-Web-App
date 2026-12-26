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
        { id: 1, fullName: 'Amina Rahman', email: 'amina@example.test', role: 'prosumer', zoneId: 1, walletBalance: 538.75, isActive: true },
        { id: 3, fullName: 'Selina Karim', email: 'selina@example.test', role: 'consumer', zoneId: 1, walletBalance: 106.34, isActive: false },
      ],
      admins: [
        { id: 10, fullName: 'Kamal Sarker', email: 'kamal@example.test', role: 'operator', zoneId: 1, walletBalance: 0, isActive: true },
      ],
    });
  });

  it('renders demo accounts with SC credits and disables suspended accounts', async () => {
    renderWithSession(<LoginPage />, {
      session: { actor: null, actorId: null, portal: null, isAuthenticated: false },
      route: '/login',
    });
    expect(await screen.findByText('Amina Rahman')).toBeInTheDocument();
    expect(screen.getByText('538.75 SC')).toBeInTheDocument();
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
  });

  it('submits email login and displays API errors', async () => {
    const login = vi.fn().mockRejectedValue(new Error('Account deactivated.'));
    renderWithSession(<LoginPage />, {
      session: { actor: null, actorId: null, portal: null, isAuthenticated: false, login },
      route: '/login',
    });
    await screen.findByText('Amina Rahman');
    fireEvent.change(screen.getByPlaceholderText('amina.rahman@example.test'), {
      target: { value: 'amina@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enter Resident Portal/i }));
    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: 'amina@example.test' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Account deactivated.');
  });
});
