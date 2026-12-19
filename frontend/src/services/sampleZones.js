/** Fictional microgrid zones used by every sample-data page until the zones API exists. */
export const SAMPLE_ZONES = [
  { id: 'ZN-01', name: 'North Rooftop Cluster', gridStatus: 'online' },
  { id: 'ZN-02', name: 'Riverside Estate', gridStatus: 'online' },
  { id: 'ZN-03', name: 'Market Street Block', gridStatus: 'maintenance' },
  { id: 'ZN-04', name: 'Campus Loop', gridStatus: 'online' },
];

export const zoneName = (zoneId) => SAMPLE_ZONES.find((zone) => zone.id === zoneId)?.name ?? zoneId;
