import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminDirectoryPage from '../AdminDirectoryPage.jsx';
import { api } from '../../../services/liveApi.js';
import { mockParticipants, renderWithSession } from '../../../test/renderWithSession.jsx';

vi.mock('../../../services/liveApi.js', async () => {
  const actual = await vi.importActual('../../../services/liveApi.js');
  return {
    ...actual,
    api: {
      ...actual.api,
      updateZoneStatus: vi.fn(),
      updateParticipantStatus: vi.fn(),
      createParticipant: vi.fn(),
    },
  };
});

describe('AdminDirectoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires confirmation before setting a zone offline and surfaces backend errors honestly', async () => {
    api.updateZoneStatus.mockRejectedValue(new Error('UPDATE command denied for solargrid_app'));
    renderWithSession(<AdminDirectoryPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });

    const select = screen.getByLabelText('Grid status for Riverside Cluster');
    fireEvent.change(select, { target: { value: 'offline' } });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Set offline' }));
    await waitFor(() => expect(api.updateZoneStatus).toHaveBeenCalledWith(1, 'offline', 10));
    expect(await screen.findByRole('alert')).toHaveTextContent('UPDATE command denied for solargrid_app');
  });

  it('filters participants and confirms suspension before calling API', async () => {
    api.updateParticipantStatus.mockResolvedValue({ id: 3, isActive: false });
    renderWithSession(<AdminDirectoryPage />, { session: { actor: mockParticipants[2], portal: 'admin' } });

    fireEvent.change(screen.getByLabelText('Search Name'), { target: { value: 'Selina' } });
    expect(screen.queryByText('Amina Rahman')).not.toBeInTheDocument();
    expect(screen.getByText('Selina Karim')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Suspend Account' }));
    await waitFor(() => expect(api.updateParticipantStatus).toHaveBeenCalledWith(3, false, 10));
    expect(await screen.findByRole('status')).toHaveTextContent('Selina Karim is now Suspended.');
  });

  it('validates the Add user form, blocks double submits, and refreshes directory on success', async () => {
    let resolveCreate;
    api.createParticipant.mockImplementation(
      () => new Promise((res) => { resolveCreate = res; }),
    );
    const refreshSession = vi.fn().mockResolvedValue(undefined);
    renderWithSession(<AdminDirectoryPage />, {
      session: { actor: mockParticipants[2], portal: 'admin', refreshSession },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    const dialog = screen.getByRole('dialog');
    const modal = within(dialog);

    // Empty submit triggers client field errors without calling API.
    fireEvent.click(modal.getByRole('button', { name: 'Create User' }));
    expect(modal.getByText('Full name is required.')).toBeInTheDocument();
    expect(modal.getByText('Email address is required.')).toBeInTheDocument();
    expect(api.createParticipant).not.toHaveBeenCalled();

    fireEvent.change(modal.getByLabelText('Full name'), { target: { value: '  Nadia Islam  ' } });
    fireEvent.change(modal.getByLabelText('Email / Gmail address'), { target: { value: 'NADIA.ISLAM@example.test' } });
    fireEvent.change(modal.getByLabelText('Role'), { target: { value: 'consumer' } });
    fireEvent.change(modal.getByLabelText('Microgrid zone'), { target: { value: '2' } });

    const submitBtn = modal.getByRole('button', { name: 'Create User' });
    fireEvent.click(submitBtn);
    // Second rapid click is blocked while request is in flight.
    fireEvent.click(modal.getByRole('button', { name: 'Adding user…' }));
    expect(api.createParticipant).toHaveBeenCalledTimes(1);
    expect(api.createParticipant).toHaveBeenCalledWith(
      { name: 'Nadia Islam', email: 'nadia.islam@example.test', role: 'consumer', zoneId: 2 },
      10,
    );

    resolveCreate({
      id: 11,
      name: 'Nadia Islam',
      email: 'nadia.islam@example.test',
      role: 'consumer',
      zoneId: 2,
      zone: { id: 2, name: 'Hillcrest Cluster' },
      walletBalance: 0,
      isActive: true,
      accessCode: 'SG-NEW123',
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Added Nadia Islam (ID #11, nadia.islam@example.test)',
    );
    expect(screen.getByRole('status')).toHaveTextContent('Unique access code: SG-NEW123.');
    expect(refreshSession).toHaveBeenCalledTimes(1);
    // Panel stays open showing User ID and unique access code until Done is clicked.
    expect(modal.getByText('User created — login credentials')).toBeInTheDocument();
    expect(modal.getByText('#11')).toBeInTheDocument();
    expect(modal.getByText('SG-NEW123')).toBeInTheDocument();
    fireEvent.click(modal.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('displays server duplicate-email error inline on the email field', async () => {
    const dupErr = new Error('A participant with this email already exists.');
    dupErr.status = 409;
    dupErr.code = 'EMAIL_ALREADY_EXISTS';
    dupErr.details = [{ field: 'email', message: 'An account with this email already exists.' }];
    api.createParticipant.mockRejectedValue(dupErr);

    renderWithSession(<AdminDirectoryPage />, {
      session: { actor: mockParticipants[2], portal: 'admin' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Amina Clone' } });
    fireEvent.change(screen.getByLabelText('Email / Gmail address'), { target: { value: 'amina.rahman@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create User' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
