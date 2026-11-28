import { useEffect, useState } from 'react';
import type { CongestionLevel } from '../../shared/types';

// Palettes from the design: "Escritorio" (light) and "Medianoche" (dark).
// CSS uses the same values as custom properties (styles.css); these copies are
// for Leaflet, which needs literal colors.
export interface Palette {
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  traffic: Record<CongestionLevel, string>;
  trafficText: Record<CongestionLevel, string>;
}

const TRAFFIC = { fluido: '#3E9B5A', moderado: '#E0A100', denso: '#D2452E' };

export const PALETTES: Record<'light' | 'dark', Palette> = {
  light: {
    surface: '#FFFEFC',
    ink: '#1F2230',
    muted: '#676A78',
    accent: '#2F5BB7',
    traffic: TRAFFIC,
    trafficText: { fluido: '#2E7D46', moderado: '#9A6B00', denso: '#B8341F' },
  },
  dark: {
    surface: '#172233',
    ink: '#EEF1F4',
    muted: '#97A3B3',
    accent: '#5CC6C0',
    traffic: TRAFFIC,
    trafficText: { fluido: '#6CC488', moderado: '#F0C04A', denso: '#F07A63' },
  },
};

export function useDarkMode(): boolean {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return dark;
}
