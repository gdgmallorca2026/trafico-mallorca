import type { CongestionLevel, Stats } from '../../../shared/types';
import { LEVEL_LABEL, levelOf } from '../format';
import type { Palette } from '../theme';

const pad = (n: number) => String(n).padStart(2, '0');
const LEVELS: CongestionLevel[] = ['fluido', 'moderado', 'denso'];

export function AnalysisPanel({ stats, palette, error }: { stats: Stats | null; palette: Palette; error: string | null }) {
  if (error) return <div className="error">{error}</div>;
  if (!stats) return <div className="empty">Cargando…</div>;

  const { totals } = stats;
  const hours = Array.from({ length: 24 }, (_, h) => stats.byHour.find((b) => b.hour === h));
  const maxCount = Math.max(1, ...hours.map((b) => b?.count ?? 0));
  const peak = hours.reduce((best, b, h) => ((b?.count ?? 0) > (hours[best]?.count ?? 0) ? h : best), 0);
  const top = stats.topRoutes.slice(0, 5);
  const levelCount = (l: CongestionLevel) => stats.levels.find((x) => x.level === l)?.count ?? 0;

  return (
    <div className="stack stack--loose">
      <span className="panel-title">Análisis</span>

      <div className="kpis">
        <div className="kpi"><strong>{totals.requests}</strong><span>Peticiones</span></div>
        <div className="kpi"><strong>{Math.round(totals.avgDurationMin)} min</strong><span>Duración media</span></div>
        <div className="kpi"><strong>+{String(totals.avgDelayMin).replace('.', ',')}</strong><span>Min. de retraso</span></div>
      </div>

      <div className="stack stack--tight">
        <div className="row-between">
          <span className="label">Peticiones por hora de salida</span>
          <span className="meta">Punta {pad(peak)}–{pad(peak + 1)} h</span>
        </div>
        <div className="hour-bars">
          {hours.map((b, h) => (
            <div
              key={h}
              title={b ? `${h} h · ${b.count} peticiones · +${b.avgDelayMin} min` : `${h} h · sin datos`}
              style={{
                height: b ? `${(b.count / maxCount) * 100}%` : '3%',
                background: b ? palette.traffic[levelOf(b.avgCongestion)] : 'var(--line)',
              }}
            />
          ))}
        </div>
        <div className="ticks">
          <span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span>
        </div>
      </div>

      <div className="stack stack--tight">
        <span className="label">Rutas más consultadas</span>
        {top.map((t) => (
          <div key={t.origin + t.dest} className="top-route">
            <div className="row-between">
              <span className="top-route-name">{t.origin} → {t.dest}</span>
              <span className="meta">{t.count}</span>
            </div>
            <div className="bar-track"><div className="bar-fill" style={{ width: `${(t.count / top[0].count) * 100}%` }} /></div>
          </div>
        ))}
      </div>

      <div className="stack stack--tight">
        <span className="label">Tráfico en las consultas</span>
        <div className="level-bar">
          {LEVELS.map((l) => (
            <div key={l} style={{ flex: levelCount(l), background: palette.traffic[l] }} />
          ))}
        </div>
        <div className="legend-row">
          {LEVELS.map((l) => (
            <span key={l}>
              <i style={{ background: palette.traffic[l] }} />
              {LEVEL_LABEL[l]} <span className="meta">{Math.round((levelCount(l) / Math.max(1, totals.requests)) * 100)}%</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
