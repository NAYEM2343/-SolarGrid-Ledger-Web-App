import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { SessionContext } from '../services/session.jsx';

export const mockZones = [
  { id: 1, name: 'Riverside Cluster', location: 'Riverside', capacityKw: 250, gridStatus: 'online' },
  { id: 2, name: 'Hillcrest Cluster', location: 'Hillcrest', capacityKw: 180, gridStatus: 'online' },
  { id: 3, name: 'Lakeside Cluster', location: 'Lakeside', capacityKw: 320, gridStatus: 'degraded' },
];

export const mockParticipants = [
  { id: 1, name: 'Amina Rahman', role: 'prosumer', zoneId: 1, walletBalance: 538.75, isActive: true },
  { id: 3, name: 'Selina Karim', role: 'consumer', zoneId: 1, walletBalance: 106.34, isActive: true },
  { id: 10, name: 'Kamal Sarker', role: 'operator', zoneId: 1, walletBalance: 0, isActive: true },
];

export function makeSession(overrides = {}) {
  const actor = overrides.actor ?? mockParticipants[0];
  const zones = overrides.zones ?? mockZones;
  return {
    health: { status: 'ready', dataSource: 'mock', isDemoData: true },
    participants: mockParticipants,
    zones,
    actorId: actor ? actor.id : null,
    setActorId: vi.fn(),
    actor,
    portal: actor?.role === 'operator' ? 'admin' : actor ? 'user' : null,
    isAuthenticated: Boolean(actor && actor.isActive !== false),
    authReady: true,
    capacity: { verifiedSurplusKwh: 300, committedKwh: 65, availableKwh: 235, canCreateListing: true },
    bootError: '',
    login: vi.fn(),
    logout: vi.fn(),
    refreshSession: vi.fn(async () => {}),
    refreshCapacity: vi.fn(async () => {}),
    zoneName: (id) => zones.find((z) => Number(z.id) === Number(id))?.name || `Zone #${id}`,
    ...overrides,
  };
}

export function renderWithSession(ui, { session = {}, route = '/' } = {}) {
  const value = makeSession(session);
  return {
    session: value,
    ...render(
      <MemoryRouter initialEntries={[route]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SessionContext.Provider value={value}>{ui}</SessionContext.Provider>
      </MemoryRouter>,
    ),
  };
}
