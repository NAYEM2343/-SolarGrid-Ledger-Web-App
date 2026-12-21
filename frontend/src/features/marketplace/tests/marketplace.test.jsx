import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../../app/App.jsx';
import { ApiError } from '../../../services/apiClient.js';
import { fetchZones } from '../../dashboard/services/dashboardService.js';
import {
  cancelListing, createListing, fetchListing, fetchListingCapacity, fetchListings, fetchParticipants,
  updateListing,
} from '../services/marketplaceService.js';

vi.mock('../services/marketplaceService.js', () => ({
  fetchListings: vi.fn(), fetchListing: vi.fn(), fetchParticipants: vi.fn(),
  fetchListingCapacity: vi.fn(), createListing: vi.fn(), updateListing: vi.fn(), cancelListing: vi.fn(),
}));
vi.mock('../../dashboard/services/dashboardService.js', () => ({
  fetchZones: vi.fn(), fetchZoneSummary: vi.fn(), fetchReadings: vi.fn(),
}));

const PARTICIPANTS = [
  { id: 1, name: 'Amina Rahman', role: 'prosumer', zone: { id: 1, name: 'Riverside Cluster' } },
  { id: 2, name: 'Selina Karim', role: 'consumer', zone: { id: 1, name: 'Riverside Cluster' } },
  { id: 3, name: 'Tariq Hossain', role: 'prosumer', zone: { id: 1, name: 'Riverside Cluster' } },
];

const listing = (overrides = {}) => ({
  id: 1,
  seller: { id: 1, name: 'Amina Rahman', role: 'prosumer' },
  zone: { id: 1, name: 'Riverside Cluster' },
  quantityKwh: 40, remainingKwh: 40, soldKwh: 0, pricePerKwh: 8.5, remainingValue: 340,
  status: 'open',
  createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', expiresAt: '2026-12-24T00:00:00.000Z',
  actions: { canEdit: false, canCancel: false },
  ...overrides,
});

const listMeta = (overrides = {}) => ({
  page: 1, limit: 10, total: 2, totalPages: 1, unit: 'kWh', currency: 'credits', isDemoData: true, ...overrides,
});

const CAPACITY = {
  participantId: 1, role: 'prosumer', verifiedSurplusKwh: 100, committedKwh: 40, availableKwh: 60, canCreateListing: true,
};

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </MemoryRouter>,
  );
}

const lastListingsCall = () => fetchListings.mock.calls.at(-1);

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
  fetchParticipants.mockResolvedValue({ data: PARTICIPANTS, meta: {} });
  fetchZones.mockResolvedValue({ data: [{ id: 1, name: 'Riverside Cluster' }, { id: 2, name: 'Hillcrest Cluster' }], meta: {} });
  fetchListings.mockResolvedValue({
    data: [listing(), listing({ id: 2, seller: { id: 3, name: 'Tariq Hossain', role: 'prosumer' }, remainingKwh: 12.5, pricePerKwh: 9.25, remainingValue: 115.63 })],
    meta: listMeta(),
  });
  fetchListingCapacity.mockResolvedValue({ data: CAPACITY, meta: {} });
});

async function chooseParticipant(name) {
  const select = await screen.findByLabelText('Acting as');
  await screen.findByRole('option', { name: new RegExp(name) });
  fireEvent.change(select, { target: { value: String(PARTICIPANTS.find((p) => p.name === name).id) } });
}

describe('marketplace list', () => {
  it('shows loading, then sellers, zones, available kWh, prices and status with explicit units', async () => {
    renderAt('/marketplace');
    expect(screen.getByText('Loading listings…')).toBeInTheDocument();

    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Available (kWh)' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Price (credits/kWh)' })).toBeInTheDocument();
    const row = within(table).getByRole('row', { name: /Amina Rahman/ });
    expect(row).toHaveTextContent('Riverside Cluster');
    expect(row).toHaveTextContent('40.00');
    expect(row).toHaveTextContent('8.50');
    expect(row).toHaveTextContent('340.00');
    expect(row).toHaveTextContent('Open');
    expect(screen.getByText('Listings')).toBeInTheDocument();
    expect(screen.getByText('(2 found)')).toBeInTheDocument();
  });

  it('labels seeded listings as demonstration data and the demo participant picker as not authentication', async () => {
    renderAt('/marketplace');
    expect(await screen.findByText('Demonstration data.')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveAccessibleName('Energy listings (demonstration data)');
    expect(screen.getByText(/there is no sign-in/i)).toBeInTheDocument();
    expect(screen.getByText(/This is not authentication/i)).toBeInTheDocument();
  });

  it('asks the API for open listings by default, newest first, 10 per page', async () => {
    renderAt('/marketplace');
    await screen.findByRole('table');
    expect(lastListingsCall()[0]).toMatchObject({ status: 'open', sort: 'newest', limit: 10, page: '1' });
  });

  it('shows the empty state and offers to reset active filters', async () => {
    fetchListings.mockResolvedValue({ data: [], meta: listMeta({ total: 0, totalPages: 0 }) });
    renderAt('/marketplace?zoneId=2');
    expect(await screen.findByRole('heading', { name: 'No listings match these filters' })).toBeInTheDocument();

    fetchListings.mockClear();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reset filters' }).at(-1));
    await waitFor(() => expect(lastListingsCall()[0].zoneId).toBe(''));
  });

  it('shows the API error and recovers on retry', async () => {
    fetchListings.mockRejectedValueOnce(new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Please check the submitted fields.', details: [{ field: 'sort', message: 'Must be one of: newest.' }] }));
    renderAt('/marketplace?sort=bogus');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Listings could not be loaded');
    expect(alert).toHaveTextContent('sort:');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('reports an unreachable backend', async () => {
    fetchListings.mockRejectedValue(new ApiError({ code: 'NETWORK_ERROR', message: 'Could not reach the SolarGrid API. Check that the backend is running, then try again.' }));
    renderAt('/marketplace');
    expect(await screen.findByRole('alert')).toHaveTextContent(/backend is running/);
  });
});

describe('marketplace filters, sorting and paging', () => {
  it('applies zone, status, seller, ranges and sort only when "Apply filters" is pressed', async () => {
    renderAt('/marketplace');
    await screen.findByRole('table');
    await screen.findByRole('option', { name: 'Hillcrest Cluster' });
    fetchListings.mockClear();

    fireEvent.change(screen.getByLabelText('Microgrid zone'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Seller name'), { target: { value: ' amina ' } });
    fireEvent.change(screen.getByLabelText('Minimum available (kWh)'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Maximum available (kWh)'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Minimum price (credits per kWh)'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Maximum price (credits per kWh)'), { target: { value: '9.5' } });
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'price_asc' } });
    expect(fetchListings).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(fetchListings).toHaveBeenCalled());
    expect(lastListingsCall()[0]).toMatchObject({
      zoneId: '2', status: '', q: 'amina', minKwh: '5', maxKwh: '50', minPrice: '6', maxPrice: '9.5', sort: 'price_asc',
    });
  });

  it('blocks invalid filter values with messages and makes no request', async () => {
    renderAt('/marketplace');
    await screen.findByRole('table');
    fetchListings.mockClear();

    fireEvent.change(screen.getByLabelText('Minimum price (credits per kWh)'), { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText('Maximum price (credits per kWh)'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Minimum available (kWh)'), { target: { value: '-3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

    expect(screen.getByLabelText('Minimum price (credits per kWh)')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/Minimum price must not be above the maximum/)).toBeInTheDocument();
    expect(screen.getByText(/Minimum kWh must be a number of 0 or more/)).toBeInTheDocument();
    expect(fetchListings).not.toHaveBeenCalled();
  });

  it('reads filters from the URL', async () => {
    renderAt('/marketplace?zoneId=1&status=filled&minPrice=7&sort=expiry_soonest&page=2');
    await screen.findByRole('table');
    expect(lastListingsCall()[0]).toMatchObject({ zoneId: '1', status: 'filled', minPrice: '7', sort: 'expiry_soonest', page: '2' });
    expect(screen.getByLabelText('Status')).toHaveValue('filled');
    expect(screen.getByLabelText('Sort by')).toHaveValue('expiry_soonest');
  });

  it('pages forward and back', async () => {
    fetchListings.mockResolvedValue({ data: [listing()], meta: listMeta({ total: 25, totalPages: 3 }) });
    renderAt('/marketplace');
    await screen.findByRole('table');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(lastListingsCall()[0].page).toBe('2'));
  });
});

describe('demo participant', () => {
  it('re-queries as the chosen participant and marks their listings', async () => {
    renderAt('/marketplace');
    await screen.findByRole('table');
    expect(screen.getByText(/No participant chosen/)).toBeInTheDocument();
    fetchListings.mockClear();

    await chooseParticipant('Amina Rahman');
    await waitFor(() => expect(lastListingsCall()[1]).toMatchObject({ actingParticipantId: '1' }));
    expect(await screen.findByText('Your listing')).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.tagName === 'SPAN' && /Acting as Amina Rahman, a prosumer/.test(el.textContent ?? '')),
    ).toBeInTheDocument();
  });

  it('survives a participants failure without breaking browsing', async () => {
    fetchParticipants.mockRejectedValue(new ApiError({ code: 'NETWORK_ERROR', message: 'down' }));
    renderAt('/marketplace');
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByText(/Participants could not be loaded: down/)).toBeInTheDocument();
  });
});

describe('listing details and cancel', () => {
  const asSeller = (overrides = {}) => listing({ actions: { canEdit: true, canCancel: true }, ...overrides });

  it('shows every figure the API returned', async () => {
    fetchListing.mockResolvedValue({ data: listing({ soldKwh: 15, remainingKwh: 25, quantityKwh: 40, remainingValue: 212.5 }), meta: {} });
    renderAt('/marketplace/1');
    expect(await screen.findByText('Total offered')).toBeInTheDocument();
    const details = screen.getByText('Total offered').closest('dl');
    expect(details).toHaveTextContent('Amina Rahman (prosumer)');
    expect(details).toHaveTextContent('Riverside Cluster');
    expect(details).toHaveTextContent('40.00 kWh');
    expect(details).toHaveTextContent('15.00 kWh');
    expect(details).toHaveTextContent('25.00 kWh');
    expect(details).toHaveTextContent('8.50 credits per kWh');
    expect(details).toHaveTextContent('212.50 credits');
    expect(details).toHaveTextContent('2026-12-24 00:00 UTC');
  });

  it('shows Edit and Cancel only when the server says the acting participant may', async () => {
    fetchListing.mockResolvedValue({ data: asSeller(), meta: {} });
    renderAt('/marketplace/1');
    expect(await screen.findByRole('link', { name: 'Edit listing' })).toHaveAttribute('href', '/marketplace/1/edit');
    expect(screen.getByRole('button', { name: 'Cancel listing' })).toBeInTheDocument();
  });

  it('explains why a non-seller sees no actions', async () => {
    fetchListing.mockResolvedValue({ data: listing(), meta: {} });
    renderAt('/marketplace/1');
    expect(await screen.findByText(/Choose a demo participant above to manage your own listings/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit listing' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel listing' })).not.toBeInTheDocument();

    await chooseParticipant('Selina Karim');
    expect(await screen.findByText(/Only the seller, Amina Rahman, can edit or cancel this listing/)).toBeInTheDocument();
  });

  it.each([
    ['filled', /all of its energy has been sold/],
    ['cancelled', /cancelled by the seller/],
    ['expired', /has expired/],
  ])('explains an unavailable (%s) listing and offers no actions', async (status, message) => {
    fetchListing.mockResolvedValue({ data: listing({ status, remainingKwh: 0 }), meta: {} });
    renderAt('/marketplace/1');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel listing' })).not.toBeInTheDocument();
  });

  it('cancels only after an explicit confirmation, then shows the new status and a success message', async () => {
    window.sessionStorage.setItem('solargrid.demoParticipantId', '1');
    fetchListing.mockResolvedValueOnce({ data: asSeller(), meta: {} });
    cancelListing.mockResolvedValue({ data: listing({ status: 'cancelled' }), meta: {} });
    renderAt('/marketplace/1');

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel listing' }));
    expect(cancelListing).not.toHaveBeenCalled();
    expect(screen.getByText('Cancel this listing?')).toBeInTheDocument();

    fetchListing.mockResolvedValue({ data: listing({ status: 'cancelled' }), meta: {} });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel listing' }));

    expect(await screen.findByText('The listing was cancelled.')).toBeInTheDocument();
    expect(cancelListing).toHaveBeenCalledWith('1', { actingParticipantId: '1' });
    expect(await screen.findByText(/cancelled by the seller/)).toBeInTheDocument();
  });

  it('keeps the listing when "Keep listing" is chosen', async () => {
    fetchListing.mockResolvedValue({ data: asSeller(), meta: {} });
    renderAt('/marketplace/1');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel listing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep listing' }));
    expect(cancelListing).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel listing' })).toBeInTheDocument();
  });

  it('shows the server\'s reason when a cancel is refused', async () => {
    fetchListing.mockResolvedValue({ data: asSeller(), meta: {} });
    cancelListing.mockRejectedValue(new ApiError({ status: 409, code: 'LISTING_NOT_OPEN', message: 'This listing is filled and can no longer be changed.' }));
    renderAt('/marketplace/1');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel listing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel listing' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The listing could not be cancelled');
    expect(alert).toHaveTextContent('filled and can no longer be changed');
  });

  it('shows a clear error for a missing listing', async () => {
    fetchListing.mockRejectedValue(new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Listing 99 was not found.' }));
    renderAt('/marketplace/99');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This listing could not be loaded');
    expect(alert).toHaveTextContent('Listing 99 was not found.');
  });

  it('does not offer a buy control', async () => {
    fetchListing.mockResolvedValue({ data: listing(), meta: {} });
    renderAt('/marketplace/1');
    await screen.findByText('Total offered');
    expect(screen.queryByRole('button', { name: /buy|purchase|trade/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Buying from listings is not part of this release/)).toBeInTheDocument();
  });
});

describe('create listing', () => {
  it('asks for a demo participant first', async () => {
    renderAt('/marketplace/new');
    expect(await screen.findByText(/Choose a demo participant above to create a listing/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Quantity to offer (kWh)')).not.toBeInTheDocument();
  });

  it('explains that non-prosumers cannot list', async () => {
    window.sessionStorage.setItem('solargrid.demoParticipantId', '2');
    renderAt('/marketplace/new');
    expect(await screen.findByText(/Selina Karim is a consumer. Only prosumers can create listings/)).toBeInTheDocument();
    expect(fetchListingCapacity).not.toHaveBeenCalled();
  });

  it('explains when a prosumer has nothing left to offer', async () => {
    window.sessionStorage.setItem('solargrid.demoParticipantId', '1');
    fetchListingCapacity.mockResolvedValue({ data: { ...CAPACITY, availableKwh: 0, committedKwh: 100 }, meta: {} });
    renderAt('/marketplace/new');
    expect(await screen.findByText('No energy available to list')).toBeInTheDocument();
    expect(screen.queryByLabelText('Quantity to offer (kWh)')).not.toBeInTheDocument();
  });

  async function openForm() {
    window.sessionStorage.setItem('solargrid.demoParticipantId', '1');
    renderAt('/marketplace/new');
    return screen.findByLabelText('Quantity to offer (kWh)');
  }
  const fill = (quantity, price) => {
    fireEvent.change(screen.getByLabelText('Quantity to offer (kWh)'), { target: { value: quantity } });
    fireEvent.change(screen.getByLabelText('Price (credits per kWh)'), { target: { value: price } });
  };
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Create listing' }));

  it('shows the server-computed capacity and a clearly labelled estimate', async () => {
    await openForm();
    // Shown in the summary notice and again as the quantity field's hint.
    const mentions = screen.getAllByText(/You can offer up to/);
    expect(mentions).toHaveLength(2);
    expect(mentions[0]).toHaveTextContent('60.00 kWh');
    expect(mentions[1]).toHaveTextContent('60 kWh');
    expect(screen.getByText(/Enter a valid quantity and price/)).toBeInTheDocument();
    fill('6', '7.75');
    expect(screen.getByText(/Estimated value: 46.50 credits. This is a preview only; the server calculates the final value/)).toBeInTheDocument();
  });

  it.each([
    ['negative quantity', ['-5', '8'], 'Quantity to offer (kWh)', /Negative values are not allowed/],
    ['zero quantity', ['0', '8'], 'Quantity to offer (kWh)', /greater than zero/],
    ['quantity above what is available', ['60.5', '8'], 'Quantity to offer (kWh)', /above the 60 kWh/],
    ['negative price', ['5', '-1'], 'Price (credits per kWh)', /Negative values are not allowed/],
    ['price with 3 decimals', ['5', '8.255'], 'Price (credits per kWh)', /at most 2 decimal/],
    ['empty fields (both flagged)', ['', ''], 'Quantity to offer (kWh)', /is required/],
  ])('blocks %s without calling the API', async (_label, [quantity, price], field, message) => {
    await openForm();
    fill(quantity, price);
    submit();
    const input = screen.getByLabelText(field);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByText(message).length).toBeGreaterThanOrEqual(1);
    expect(input).toHaveFocus();
    expect(createListing).not.toHaveBeenCalled();
  });

  it('submits only quantity and price, then shows the new listing with a success message', async () => {
    createListing.mockResolvedValue({ data: listing({ id: 9 }), meta: {} });
    fetchListing.mockResolvedValue({ data: listing({ id: 9 }), meta: {} });
    await openForm();
    fill('10', '8.75');
    submit();

    expect(await screen.findByText('Your listing was created.')).toBeInTheDocument();
    expect(createListing).toHaveBeenCalledWith({ quantityKwh: 10, pricePerKwh: 8.75 }, { actingParticipantId: '1' });
    const body = createListing.mock.calls[0][0];
    for (const forbidden of ['sellerId', 'participantId', 'zoneId', 'status', 'totalPrice', 'remainingKwh']) {
      expect(body).not.toHaveProperty(forbidden);
    }
    expect(screen.getByRole('heading', { name: 'Listing 9' })).toBeInTheDocument();
  });

  it('includes an expiry only when one is chosen', async () => {
    createListing.mockResolvedValue({ data: listing({ id: 9 }), meta: {} });
    fetchListing.mockResolvedValue({ data: listing({ id: 9 }), meta: {} });
    await openForm();
    fill('10', '8.75');
    const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    fireEvent.change(screen.getByLabelText('Expires at the end of (UTC date)'), { target: { value: date } });
    submit();
    await waitFor(() => expect(createListing).toHaveBeenCalled());
    expect(createListing.mock.calls[0][0]).toEqual({ quantityKwh: 10, pricePerKwh: 8.75, expiresAt: `${date}T23:59:59Z` });
  });

  it('shows the server\'s refusal and keeps what was typed', async () => {
    createListing.mockRejectedValue(new ApiError({
      status: 409, code: 'INSUFFICIENT_SURPLUS', message: 'You can offer at most 12 kWh: your verified surplus minus energy already listed or sold.',
      details: [{ field: 'quantityKwh', message: 'At most 12 kWh is available to list.' }],
    }));
    await openForm();
    fill('10', '8.75');
    submit();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The listing could not be created');
    expect(alert).toHaveTextContent('You can offer at most 12 kWh');
    expect(screen.getByText('At most 12 kWh is available to list.')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity to offer (kWh)')).toHaveValue('10');
    expect(screen.getByRole('button', { name: 'Create listing' })).toBeEnabled();
  });
});

describe('edit listing', () => {
  const seller = (overrides = {}) => listing({ actions: { canEdit: true, canCancel: true }, ...overrides });

  it('refuses non-sellers with an explanation, and shows no form', async () => {
    fetchListing.mockResolvedValue({ data: listing(), meta: {} });
    renderAt('/marketplace/1/edit');
    expect(await screen.findByText('This listing cannot be edited')).toBeInTheDocument();
    expect(screen.queryByLabelText('Price (credits per kWh)')).not.toBeInTheDocument();
  });

  it('refuses unavailable listings', async () => {
    fetchListing.mockResolvedValue({ data: listing({ status: 'filled' }), meta: {} });
    renderAt('/marketplace/1/edit');
    expect(await screen.findByText(/all of its energy has been sold/)).toBeInTheDocument();
  });

  it('prefills the form, and says so when nothing changed', async () => {
    fetchListing.mockResolvedValue({ data: seller(), meta: {} });
    renderAt('/marketplace/1/edit');
    expect(await screen.findByLabelText('Quantity to offer (kWh)')).toHaveValue('40');
    expect(screen.getByLabelText('Price (credits per kWh)')).toHaveValue('8.5');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText('Change at least one field before saving.')).toBeInTheDocument();
    expect(updateListing).not.toHaveBeenCalled();
  });

  it('sends only the changed field and returns to the listing with a success message', async () => {
    window.sessionStorage.setItem('solargrid.demoParticipantId', '1');
    fetchListing.mockResolvedValue({ data: seller(), meta: {} });
    updateListing.mockResolvedValue({ data: seller({ pricePerKwh: 9 }), meta: {} });
    renderAt('/marketplace/1/edit');

    fireEvent.change(await screen.findByLabelText('Price (credits per kWh)'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Your changes were saved.')).toBeInTheDocument();
    expect(updateListing).toHaveBeenCalledWith('1', { pricePerKwh: 9 }, { actingParticipantId: '1' });
  });

  it('blocks invalid edits and shows server refusals', async () => {
    fetchListing.mockResolvedValue({ data: seller(), meta: {} });
    renderAt('/marketplace/1/edit');
    const quantity = await screen.findByLabelText('Quantity to offer (kWh)');

    fireEvent.change(quantity, { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText(/Negative values are not allowed/)).toBeInTheDocument();
    expect(updateListing).not.toHaveBeenCalled();

    updateListing.mockRejectedValue(new ApiError({
      status: 400, code: 'VALIDATION_ERROR', message: 'Please check the submitted fields.',
      details: [{ field: 'quantityKwh', message: 'Must be greater than the 15 kWh already sold. Cancel the listing instead.' }],
    }));
    fireEvent.change(quantity, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/greater than the 15 kWh already sold/)).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('The listing could not be updated');
  });
});
