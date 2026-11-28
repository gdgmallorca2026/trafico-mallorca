import { useEffect, useState } from 'react';
import type { Health, Stats } from '../../shared/types';
import { api } from './api';
import { fmtHour } from './format';
import { PALETTES, useDarkMode } from './theme';
import { usePlanner } from './usePlanner';
import { AnalysisPanel } from './components/AnalysisPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { MapView } from './components/MapView';
import { RoutePanel } from './components/RoutePanel';
import { TabButtons, type Tab } from './components/TabIcon';

export default function App() {
  const dark = useDarkMode();
  const palette = dark ? PALETTES.dark : PALETTES.light;
  const planner = usePlanner();
  const [tab, setTab] = useState<Tab>('ruta');
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
  }, []);

  // "En directo" only when Google answered; a fallback result means simulated traffic.
  const lastSource = planner.result?.alternatives[0]?.source;
  const live = lastSource ? lastSource === 'google' : health?.traffic === 'google';

  // Stats feed both the analysis panel and the "places" map; refresh after each new request.
  useEffect(() => {
    if (tab === 'ruta') return;
    api.stats(30).then(setStats).catch((e) => setStatsError(e.message));
  }, [tab, planner.result?.requestId]);

  const { origin, destination } = planner;
  const mapLabel =
    tab === 'ruta'
      ? origin && destination
        ? `${origin.name} → ${destination.name} · ${planner.result && !planner.stale ? planner.result.departure.slice(11, 16) : fmtHour(planner.hourIdx / 2)}`
        : 'Toca el mapa para fijar origen y destino'
      : 'Lugares más consultados';

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Ruta Mallorca</span>
        <TabButtons tab={tab} onChange={setTab} className="tabs-top" />
        <span className={`live-pill ${live ? '' : 'is-sim'}`} title={live ? 'Google Routes API' : 'Sin conexión con Google: tráfico simulado'}>
          <i />
          {live ? 'Tráfico en directo' : 'Tráfico simulado'}
        </span>
      </header>

      <div className="body">
        <aside className="side">
          <div className="sheet-handle" />
          <div className="side-scroll">
            {tab === 'ruta' && <RoutePanel planner={planner} palette={palette} />}
            {tab === 'historial' && (
              <HistoryPanel
                palette={palette}
                refreshKey={planner.result?.requestId}
                onOpen={(row) => {
                  planner.openFromHistory(row);
                  setTab('ruta');
                }}
              />
            )}
            {tab === 'analisis' && <AnalysisPanel stats={stats} palette={palette} error={statsError} />}
          </div>
        </aside>

        <MapView
          palette={palette}
          dark={dark}
          mode={tab === 'ruta' ? 'route' : 'places'}
          label={mapLabel}
          origin={origin}
          destination={destination}
          alternatives={planner.result?.alternatives ?? []}
          selected={planner.selected}
          places={stats?.places ?? []}
          onMapClick={tab === 'ruta' ? planner.mapClick : () => {}}
          onSelect={planner.choose}
        />
      </div>

      <TabButtons tab={tab} onChange={setTab} className="tabs-bottom" />
    </div>
  );
}
