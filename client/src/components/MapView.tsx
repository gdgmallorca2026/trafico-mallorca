import { useEffect, useMemo, useRef } from 'react';
import {
  AdvancedMarker,
  AdvancedMarkerAnchorPoint,
  APIProvider,
  ColorScheme,
  Map,
  Polyline,
  useMap,
} from '@vis.gl/react-google-maps';
import type { Place, RouteAlternative, Stats } from '../../../shared/types';
import { LEVEL_LABEL } from '../format';
import type { Palette } from '../theme';

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY;
// Advanced markers need a Map ID; DEMO_MAP_ID works for development.
const MAP_ID = import.meta.env.VITE_GOOGLE_MAP_ID || 'DEMO_MAP_ID';
const MALLORCA = { lat: 39.62, lng: 2.95 };
const ISLAND = { south: 39.3, west: 2.38, north: 39.93, east: 3.42 };
const PADDING = { top: 70, left: 60, right: 60, bottom: 60 };

interface Props {
  palette: Palette;
  dark: boolean;
  mode: 'route' | 'places';
  label: string;
  origin: Place | null;
  destination: Place | null;
  alternatives: RouteAlternative[];
  selected: number;
  places: Stats['places'];
  onMapClick: (lat: number, lon: number) => void;
  onSelect: (index: number) => void;
}

const toPath = (coords: [number, number][]) => coords.map(([lat, lng]) => ({ lat, lng }));

/** Fits the camera only when `fitKey` changes. */
function FitBounds({ fitKey, bounds }: { fitKey: string; bounds: google.maps.LatLngBoundsLiteral }) {
  const map = useMap();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!map || fitKey === last.current) return;
    last.current = fitKey;
    map.fitBounds(bounds, PADDING);
  }, [map, fitKey, bounds]);
  return null;
}

function boundsOf(alternatives: RouteAlternative[]): google.maps.LatLngBoundsLiteral {
  const b = { south: 90, west: 180, north: -90, east: -180 };
  for (const a of alternatives)
    for (const s of a.segments)
      for (const [lat, lng] of s.coords) {
        b.south = Math.min(b.south, lat);
        b.north = Math.max(b.north, lat);
        b.west = Math.min(b.west, lng);
        b.east = Math.max(b.east, lng);
      }
  return b;
}

function Pin({ place, kind }: { place: Place; kind: 'origin' | 'dest' }) {
  return (
    <AdvancedMarker position={{ lat: place.lat, lng: place.lon }} anchorPoint={AdvancedMarkerAnchorPoint.BOTTOM_CENTER} zIndex={10}>
      <div className="gm-pin">
        <span className="gm-pin-label">{place.name}</span>
        <span className={`gm-pin-dot gm-pin-dot--${kind}`} />
      </div>
    </AdvancedMarker>
  );
}

export function MapView(props: Props) {
  const { palette: T, mode, alternatives, selected } = props;
  const current = alternatives.find((a) => a.index === selected);
  const maxPlace = Math.max(1, ...props.places.map((p) => p.count));

  const routeKey = alternatives.map((a) => `${a.distanceM}:${a.trafficDurationS}`).join('|');
  const bounds = useMemo(() => (mode === 'route' && alternatives.length ? boundsOf(alternatives) : ISLAND), [mode, routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dashed grey line for non-selected alternatives (Google draws dashes with repeated symbols).
  const dash: google.maps.IconSequence[] = [
    { icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.7, strokeColor: T.muted, scale: 2 }, offset: '0', repeat: '10px' },
  ];

  return (
    <div className="map-area">
      {API_KEY ? (
        <APIProvider apiKey={API_KEY} language="es" region="ES">
          <Map
            className="map"
            mapId={MAP_ID}
            defaultCenter={MALLORCA}
            defaultZoom={9}
            colorScheme={props.dark ? ColorScheme.DARK : ColorScheme.LIGHT}
            disableDefaultUI
            clickableIcons={false}
            gestureHandling="greedy"
            onClick={(e) => e.detail.latLng && props.onMapClick(e.detail.latLng.lat, e.detail.latLng.lng)}
          >
            <FitBounds fitKey={mode + routeKey} bounds={bounds} />

            {mode === 'route' && (
              <>
                {alternatives
                  .filter((a) => a.index !== selected)
                  .map((a) => (
                    <Polyline
                      key={`alt-${a.index}-${routeKey}`}
                      path={toPath(a.segments.flatMap((s) => s.coords))}
                      strokeOpacity={0}
                      icons={dash}
                      onClick={() => props.onSelect(a.index)}
                    />
                  ))}
                {current && (
                  <>
                    <Polyline
                      key={`casing-${current.index}-${routeKey}`}
                      path={toPath(current.segments.flatMap((s) => s.coords))}
                      strokeColor={T.ink}
                      strokeOpacity={0.85}
                      strokeWeight={11}
                      zIndex={1}
                    />
                    {current.segments.map((s, i) => (
                      <Polyline
                        key={`seg-${current.index}-${i}-${routeKey}`}
                        path={toPath(s.coords)}
                        strokeColor={T.traffic[s.level]}
                        strokeOpacity={1}
                        strokeWeight={6}
                        zIndex={2}
                      />
                    ))}
                  </>
                )}
                {props.origin && <Pin place={props.origin} kind="origin" />}
                {props.destination && <Pin place={props.destination} kind="dest" />}
              </>
            )}

            {mode === 'places' &&
              props.places.map((p) => {
                const size = 2 * (4 + 9 * Math.sqrt(p.count / maxPlace));
                return (
                  <AdvancedMarker key={p.name} position={{ lat: p.lat, lng: p.lon }} anchorPoint={AdvancedMarkerAnchorPoint.CENTER} title={`${p.name} · ${p.count} consultas`}>
                    <span className="gm-bubble" style={{ width: size, height: size }} />
                  </AdvancedMarker>
                );
              })}
          </Map>
        </APIProvider>
      ) : (
        <div className="map-missing">
          Falta <code>VITE_GOOGLE_MAPS_KEY</code> en <code>.env</code>
        </div>
      )}

      <div className="map-chip map-label">{props.label}</div>
      <div className="map-chip map-legend">
        {(['fluido', 'moderado', 'denso'] as const).map((l) => (
          <span key={l}>
            <i style={{ background: T.traffic[l] }} />
            {LEVEL_LABEL[l]}
          </span>
        ))}
      </div>
    </div>
  );
}
