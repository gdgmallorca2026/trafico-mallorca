import { useEffect, useState } from 'react';
import type { HistoryRow } from '../../../shared/types';
import { api } from '../api';
import { fmtWhen, isToday, toMinutes } from '../format';
import type { Palette } from '../theme';

type Filter = 'todas' | 'hoy' | 'denso';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'hoy', label: 'Hoy' },
  { id: 'denso', label: 'Tráfico denso' },
];

export function HistoryPanel({ palette, onOpen, refreshKey }: { palette: Palette; onOpen: (row: HistoryRow) => void; refreshKey: unknown }) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState<Filter>('todas');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .history('', 200)
      .then((r) => {
        setRows(r.rows);
        setTotal(r.total);
      })
      .catch((e) => setError(e.message));
  }, [refreshKey]);

  const visible = rows.filter((r) => filter === 'todas' || (filter === 'hoy' ? isToday(r.createdAt) : r.congestionLevel === 'denso'));

  return (
    <div className="stack">
      <div className="row-between">
        <span className="panel-title">Historial</span>
        <span className="meta">{total} consultas</span>
      </div>
      <div className="chips">
        {FILTERS.map((f) => (
          <button key={f.id} className={`chip ${filter === f.id ? 'active' : ''}`} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="hist-list">
        {visible.slice(0, 60).map((r) => (
          <button key={r.id} className="hist-item" onClick={() => onOpen(r)}>
            <span className="hist-dot" style={{ background: palette.traffic[r.congestionLevel] }} />
            <span className="hist-main">
              <span className="hist-title">{r.originName} → {r.destName}</span>
              <span className="meta">
                {fmtWhen(r.createdAt)} · {r.summary || `${Math.round(r.distanceM / 1000)} km`}
              </span>
            </span>
            <span className="hist-side">
              <span className="hist-min">{toMinutes(r.trafficDurationS)} min</span>
              <span className="hist-delay" style={{ color: palette.trafficText[r.congestionLevel] }}>
                {r.delayS >= 60 ? `+${toMinutes(r.delayS)} tráfico` : 'fluido'}
              </span>
            </span>
          </button>
        ))}
        {!visible.length && !error && <div className="empty">No hay consultas con este filtro.</div>}
      </div>
    </div>
  );
}
