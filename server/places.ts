import type { Place } from '../shared/types';

// Predefined points of interest: no external geocoder needed for the demo.
export const PLACES: Place[] = [
  { name: 'Palma', lat: 39.5696, lon: 2.6502 },
  { name: 'Aeropuerto PMI', lat: 39.5517, lon: 2.7388 },
  { name: 'Platja de Palma', lat: 39.531, lon: 2.718 },
  { name: 'Marratxí', lat: 39.642, lon: 2.753 },
  { name: 'Magaluf', lat: 39.511, lon: 2.535 },
  { name: 'Santa Ponça', lat: 39.509, lon: 2.479 },
  { name: 'Andratx', lat: 39.5757, lon: 2.42 },
  { name: 'Valldemossa', lat: 39.71, lon: 2.622 },
  { name: 'Deià', lat: 39.748, lon: 2.649 },
  { name: 'Sóller', lat: 39.7667, lon: 2.715 },
  { name: 'Inca', lat: 39.721, lon: 2.911 },
  { name: 'Sa Pobla', lat: 39.769, lon: 3.023 },
  { name: 'Pollença', lat: 39.8771, lon: 3.0161 },
  { name: 'Port de Pollença', lat: 39.9076, lon: 3.0839 },
  { name: 'Alcúdia', lat: 39.853, lon: 3.121 },
  { name: 'Manacor', lat: 39.5696, lon: 3.2096 },
  { name: 'Cala Millor', lat: 39.596, lon: 3.383 },
  { name: 'Cala Ratjada', lat: 39.708, lon: 3.463 },
  { name: 'Artà', lat: 39.693, lon: 3.35 },
  { name: 'Felanitx', lat: 39.469, lon: 3.148 },
  { name: "Cala d'Or", lat: 39.372, lon: 3.232 },
  { name: 'Santanyí', lat: 39.354, lon: 3.128 },
  { name: 'Campos', lat: 39.431, lon: 3.019 },
  { name: 'Llucmajor', lat: 39.49, lon: 2.891 },
];

// Rough bounding box of Mallorca, used to reject requests outside the island.
export const MALLORCA_BBOX = { minLat: 39.25, maxLat: 39.98, minLon: 2.3, maxLon: 3.5 };

export function isInMallorca(p: Place): boolean {
  const b = MALLORCA_BBOX;
  return p.lat >= b.minLat && p.lat <= b.maxLat && p.lon >= b.minLon && p.lon <= b.maxLon;
}
