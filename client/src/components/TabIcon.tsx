export type Tab = 'ruta' | 'historial' | 'analisis';

export const TABS: { id: Tab; label: string }[] = [
  { id: 'ruta', label: 'Ruta' },
  { id: 'historial', label: 'Historial' },
  { id: 'analisis', label: 'Análisis' },
];

/** Outline glyphs from the design: circle, square, diamond. */
export function TabIcon({ tab }: { tab: Tab }) {
  return <span className={`tab-icon tab-icon--${tab}`} aria-hidden />;
}

export function TabButtons({ tab, onChange, className }: { tab: Tab; onChange: (t: Tab) => void; className: string }) {
  return (
    <nav className={className}>
      {TABS.map((t) => (
        <button key={t.id} className={t.id === tab ? 'active' : ''} onClick={() => onChange(t.id)} aria-current={t.id === tab}>
          <TabIcon tab={t.id} />
          {t.label}
        </button>
      ))}
    </nav>
  );
}
