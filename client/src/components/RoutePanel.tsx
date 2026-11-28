import type { Place, RouteAlternative } from '../../../shared/types';
import { fmtHour, LEVEL_LABEL, todayAt, toMinutes } from '../format';
import type { Palette } from '../theme';
import type { Planner } from '../usePlanner';

function PlaceField({ kind, label, places, value, onChange }: {
  kind: 'origin' | 'dest';
  label: string;
  places: Place[];
  value: Place | null;
  onChange: (p: Place | null) => void;
}) {
  const custom = value && !places.some((p) => p.name === value.name) ? value : null;
  return (
    <label className="place-field">
      <span className={`place-dot place-dot--${kind}`} />
      <span className="place-field-body">
        <span className="eyebrow">{label}</span>
        <select value={value?.name ?? ''} onChange={(e) => onChange(places.find((p) => p.name === e.target.value) ?? custom)}>
          {!value && <option value="">Elige o toca el mapa</option>}
          {custom && <option value={custom.name}>{custom.name}</option>}
          {places.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}

function routeLabel(r: RouteAlternative, first: RouteAlternative): string {
  if (r.index === 0) return 'Más rápida';
  return r.distanceM < first.distanceM ? 'Más corta' : 'Alternativa';
}

export function RoutePanel({ planner: p, palette }: { planner: Planner; palette: Palette }) {
  const alts = p.result?.alternatives ?? [];
  // The server moves past hours to tomorrow (Google only predicts the future).
  const tomorrow = p.result && p.result.departure.slice(0, 10) !== todayAt(0).slice(0, 10);
  const meta = p.stale
    ? 'Pulsa calcular para actualizar'
    : p.result
      ? `${alts.length} ${alts.length === 1 ? 'opción' : 'opciones'} · salida ${tomorrow ? 'mañana ' : ''}${p.result.departure.slice(11, 16)}`
      : '';

  return (
    <div className="stack">
      <div className="od">
        <div className="od-fields">
          <PlaceField kind="origin" label="Origen" places={p.places} value={p.origin} onChange={p.setOrigin} />
          <PlaceField kind="dest" label="Destino" places={p.places} value={p.destination} onChange={p.setDestination} />
        </div>
        <button className="swap" onClick={p.swap} aria-label="Intercambiar origen y destino">
          ⇅
        </button>
      </div>

      <div className="hour">
        <div className="row-between">
          <span className="label">Hora de salida</span>
          <span className="hour-value">{fmtHour(p.hourIdx / 2)}</span>
        </div>
        <input type="range" min={0} max={47} step={1} value={p.hourIdx} onChange={(e) => p.setHourIdx(Number(e.target.value))} />
        <div className="ticks">
          <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:30</span>
        </div>
      </div>

      <button className="btn-primary" onClick={p.calculate} disabled={!p.origin || !p.destination || p.loading}>
        {p.loading ? 'Calculando…' : 'Calcular ruta'}
      </button>

      {p.error && <div className="error">{p.error}</div>}

      <div className="row-between">
        <span className="label">Rutas propuestas</span>
        <span className="meta">{meta}</span>
      </div>

      <div className="routes" style={{ opacity: p.stale ? 0.45 : 1 }}>
        {alts.map((r) => (
          <button key={r.index} className={`route-card ${r.index === p.selected ? 'selected' : ''}`} onClick={() => p.choose(r.index)}>
            <div className="route-card-top">
              <div className="route-min">
                <strong>{toMinutes(r.trafficDurationS)}</strong>
                <span>min</span>
              </div>
              <div className="route-info">
                <div className="route-title">
                  <span className={`route-label ${r.index === 0 ? 'is-best' : ''}`}>{routeLabel(r, alts[0])}</span>
                  <span className="route-via">{r.summary || `${Math.round(r.distanceM / 1000)} km por carretera`}</span>
                </div>
                <div className="route-sub">
                  <span style={{ color: palette.trafficText[r.level], fontWeight: 700 }}>{LEVEL_LABEL[r.level]}</span>
                  {' · '}
                  {r.delayS >= 60 ? `+${toMinutes(r.delayS)} min` : 'sin retraso'}
                  {' · '}
                  {Math.round(r.distanceM / 1000)} km
                </div>
              </div>
            </div>
            <div className="seg-bar">
              {r.segments.map((s, i) => (
                <div key={i} style={{ flex: s.km, background: palette.traffic[s.level] }} />
              ))}
            </div>
            {r.source === 'fallback' && <div className="route-warn">Estimación sin servidor de rutas</div>}
          </button>
        ))}
        {!alts.length && !p.loading && <div className="empty">Elige un origen y un destino y pulsa calcular.</div>}
      </div>
    </div>
  );
}
