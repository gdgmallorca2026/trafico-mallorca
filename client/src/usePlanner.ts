import { useCallback, useEffect, useState } from 'react';
import type { HistoryRow, Place, RouteResponse } from '../../shared/types';
import { api } from './api';
import { currentHalfHourIdx, todayAt } from './format';

export interface Planner {
  places: Place[];
  origin: Place | null;
  destination: Place | null;
  hourIdx: number; // 0..47, half-hour steps
  result: RouteResponse | null;
  resultsHour: number;
  selected: number;
  stale: boolean;
  loading: boolean;
  error: string | null;
  setOrigin: (p: Place | null) => void;
  setDestination: (p: Place | null) => void;
  setHourIdx: (i: number) => void;
  swap: () => void;
  calculate: () => void;
  choose: (index: number) => void;
  mapClick: (lat: number, lon: number) => void;
  openFromHistory: (row: HistoryRow) => void;
}

export function usePlanner(): Planner {
  const [places, setPlaces] = useState<Place[]>([]);
  const [origin, setOriginState] = useState<Place | null>(null);
  const [destination, setDestinationState] = useState<Place | null>(null);
  const [hourIdx, setHourIdxState] = useState(currentHalfHourIdx());
  const [result, setResult] = useState<RouteResponse | null>(null);
  const [resultsHour, setResultsHour] = useState(hourIdx / 2);
  const [selected, setSelected] = useState(0);
  const [stale, setStale] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (o: Place | null, d: Place | null, idx: number) => {
    if (!o || !d) return;
    if (o.lat === d.lat && o.lon === d.lon) {
      setError('Elige un origen y un destino distintos.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const r = await api.route({ origin: o, destination: d, departure: todayAt(idx / 2) });
      setResult(r);
      setResultsHour(idx / 2);
      setSelected(0);
      setStale(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Design default: Palma → Sóller.
  useEffect(() => {
    api
      .places()
      .then((ps) => {
        setPlaces(ps);
        setOriginState((cur) => cur ?? ps.find((p) => p.name === 'Palma') ?? null);
        setDestinationState((cur) => cur ?? ps.find((p) => p.name === 'Sóller') ?? null);
      })
      .catch((e) => setError(e.message));
  }, []);

  const markStale = () => result && setStale(true);

  return {
    places,
    origin,
    destination,
    hourIdx,
    result,
    resultsHour,
    selected,
    stale,
    loading,
    error,
    setOrigin: (p) => {
      setOriginState(p);
      markStale();
    },
    setDestination: (p) => {
      setDestinationState(p);
      markStale();
    },
    setHourIdx: (i) => {
      setHourIdxState(i);
      markStale();
    },
    swap: () => {
      setOriginState(destination);
      setDestinationState(origin);
      markStale();
    },
    calculate: () => run(origin, destination, hourIdx),
    choose: (index) => {
      setSelected(index);
      if (result) api.choose(result.requestId, index).catch(() => {});
    },
    // Map click: first sets origin, then destination, then starts over.
    mapClick: (lat, lon) => {
      const p: Place = { name: `Punto ${lat.toFixed(3)}, ${lon.toFixed(3)}`, lat, lon };
      if (!origin || destination) {
        setOriginState(p);
        setDestinationState(null);
      } else setDestinationState(p);
      markStale();
    },
    openFromHistory: (row) => {
      const o = { name: row.originName, lat: row.originLat, lon: row.originLon };
      const d = { name: row.destName, lat: row.destLat, lon: row.destLon };
      const idx = Number(row.departureAt.slice(11, 13)) * 2 + (Number(row.departureAt.slice(14, 16)) >= 30 ? 1 : 0);
      setOriginState(o);
      setDestinationState(d);
      setHourIdxState(idx);
      run(o, d, idx);
    },
  };
}
