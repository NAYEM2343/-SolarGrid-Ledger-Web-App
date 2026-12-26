import { fireEvent, screen, waitFor } from '@testing-library/react';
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
});
