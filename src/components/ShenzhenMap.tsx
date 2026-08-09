import { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MapLibreMap, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Destination, ExploredRegion } from '../types';
import fallbackMapImage from '../assets/shenzhen-map-fallback.jpg';

interface ShenzhenMapProps {
  regions: ExploredRegion[];
  destination: Destination;
  selectedId: string | null;
  workPointMode: boolean;
  onSelect: (id: string) => void;
  onWorkPoint: (lng: number, lat: number) => void;
}

const emptyCollection = { type: 'FeatureCollection' as const, features: [] };

const fallbackStyle: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: [
        'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
        'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
        'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: 'OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm-fallback', type: 'raster', source: 'osm' }],
};

function regionCollection(regions: ExploredRegion[], selectedId: string | null) {
  return {
    type: 'FeatureCollection' as const,
    features: regions.map((region) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [region.lng, region.lat] },
      properties: {
        id: region.id,
        kind: region.kind,
        selected: region.id === selectedId,
        rent: region.monthlyRent,
        commute: region.commute.totalMinutes,
      },
    })),
  };
}

function destinationCollection(destination: Destination) {
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [destination.lng, destination.lat] },
        properties: { id: destination.id },
      },
    ],
  };
}

function lineCollection(region: ExploredRegion | undefined, destination: Destination) {
  if (!region) return emptyCollection;
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        geometry: {
          type: 'LineString' as const,
          coordinates: [
            [region.lng, region.lat],
            [destination.lng, destination.lat],
          ],
        },
        properties: {},
      },
    ],
  };
}

function degradedPosition(lng: number, lat: number) {
  const left = Math.max(3, Math.min(97, ((lng - 113.72) / 0.76) * 100));
  const top = Math.max(4, Math.min(96, (1 - (lat - 22.36) / 0.52) * 100));
  return { left: `${left}%`, top: `${top}%` };
}

export function ShenzhenMap({
  regions,
  destination,
  selectedId,
  workPointMode,
  onSelect,
  onWorkPoint,
}: ShenzhenMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const valuesRef = useRef({ regions, destination, selectedId });
  const callbacksRef = useRef({ onSelect, onWorkPoint, workPointMode });
  const previousSelectionRef = useRef<string | null>(null);
  const previousDestinationRef = useRef(destination.id);
  const [styleReady, setStyleReady] = useState(false);
  const [styleFailed, setStyleFailed] = useState(false);

  valuesRef.current = { regions, destination, selectedId };
  callbacksRef.current = { onSelect, onWorkPoint, workPointMode };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [114.06, 22.61],
      zoom: 10.2,
      minZoom: 8,
      maxZoom: 17,
      attributionControl: false,
    });
    let fallbackAttempted = false;
    let styleErrorCount = 0;
    let initialReadyTimer: ReturnType<typeof setTimeout> | undefined;
    let primaryStyleTimer: ReturnType<typeof setTimeout> | undefined;
    let fallbackFailureTimer: ReturnType<typeof setTimeout> | undefined;
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    // Keep the decision workspace usable when an external style endpoint stalls.
    initialReadyTimer = setTimeout(() => {
      setStyleFailed(true);
      setStyleReady(true);
    }, 7_000);

    const activateFallback = () => {
      if (map.isStyleLoaded() || fallbackAttempted) return;
      fallbackAttempted = true;
      styleErrorCount = 0;
      map.setStyle(fallbackStyle);
      fallbackFailureTimer = setTimeout(() => {
        if (!map.isStyleLoaded()) {
          setStyleFailed(true);
          setStyleReady(true);
        }
      }, 10_000);
    };

    primaryStyleTimer = setTimeout(activateFallback, 8_000);

    map.on('load', () => {
      if (initialReadyTimer) clearTimeout(initialReadyTimer);
      if (primaryStyleTimer) clearTimeout(primaryStyleTimer);
      if (fallbackFailureTimer) clearTimeout(fallbackFailureTimer);
      setStyleFailed(styleErrorCount >= 3);
      setStyleReady(true);
      const current = valuesRef.current;
      map.addSource('regions', {
        type: 'geojson',
        data: regionCollection(current.regions, current.selectedId),
      });
      map.addSource('destination', {
        type: 'geojson',
        data: destinationCollection(current.destination),
      });
      map.addSource('selection-line', {
        type: 'geojson',
        data: lineCollection(
          current.regions.find((region) => region.id === current.selectedId),
          current.destination,
        ),
      });

      map.addLayer({
        id: 'selection-line',
        type: 'line',
        source: 'selection-line',
        paint: {
          'line-color': '#273a37',
          'line-width': 2,
          'line-opacity': 0.62,
          'line-dasharray': [2, 2],
        },
      });
      map.addLayer({
        id: 'regions-points',
        type: 'circle',
        source: 'regions',
        paint: {
          'circle-color': [
            'match',
            ['get', 'kind'],
            'community',
            '#147565',
            'village',
            '#d66a22',
            '#67736f',
          ],
          'circle-radius': ['case', ['==', ['get', 'selected'], true], 10, 6.5],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': ['case', ['==', ['get', 'selected'], true], 3, 1.5],
          'circle-opacity': 0.94,
        },
      });
      map.addLayer({
        id: 'destination-halo',
        type: 'circle',
        source: 'destination',
        paint: {
          'circle-color': '#253936',
          'circle-radius': 13,
          'circle-opacity': 0.18,
        },
      });
      map.addLayer({
        id: 'destination-point',
        type: 'circle',
        source: 'destination',
        paint: {
          'circle-color': '#253936',
          'circle-radius': 7,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      });

      const bounds = new maplibregl.LngLatBounds();
      current.regions.forEach((region) => bounds.extend([region.lng, region.lat]));
      bounds.extend([current.destination.lng, current.destination.lat]);
      if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 54, maxZoom: 11.8, duration: 0 });
    });

    map.on('click', 'regions-points', (event) => {
      if (callbacksRef.current.workPointMode) return;
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === 'string') callbacksRef.current.onSelect(id);
    });
    map.on('mouseenter', 'regions-points', () => {
      if (!callbacksRef.current.workPointMode) map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'regions-points', () => {
      map.getCanvas().style.cursor = callbacksRef.current.workPointMode ? 'crosshair' : '';
    });
    map.on('click', (event) => {
      if (callbacksRef.current.workPointMode) {
        callbacksRef.current.onWorkPoint(event.lngLat.lng, event.lngLat.lat);
      }
    });
    map.on('error', () => {
      styleErrorCount += 1;
      if (styleErrorCount >= 3) {
        setStyleFailed(true);
        setStyleReady(true);
      }
      activateFallback();
    });

    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(containerRef.current);

    return () => {
      if (initialReadyTimer) clearTimeout(initialReadyTimer);
      if (primaryStyleTimer) clearTimeout(primaryStyleTimer);
      if (fallbackFailureTimer) clearTimeout(fallbackFailureTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    (map.getSource('regions') as GeoJSONSource | undefined)?.setData(
      regionCollection(regions, selectedId),
    );
    (map.getSource('destination') as GeoJSONSource | undefined)?.setData(
      destinationCollection(destination),
    );
    const selected = regions.find((region) => region.id === selectedId);
    (map.getSource('selection-line') as GeoJSONSource | undefined)?.setData(
      lineCollection(selected, destination),
    );

    if (selectedId && selected && previousSelectionRef.current !== selectedId) {
      map.easeTo({ center: [selected.lng, selected.lat], zoom: Math.max(map.getZoom(), 12.3), duration: 500 });
    } else if (previousDestinationRef.current !== destination.id) {
      const bounds = new maplibregl.LngLatBounds();
      regions.forEach((region) => bounds.extend([region.lng, region.lat]));
      bounds.extend([destination.lng, destination.lat]);
      if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 62, maxZoom: 11.8, duration: 600 });
    }
    previousSelectionRef.current = selectedId;
    previousDestinationRef.current = destination.id;
  }, [destination, regions, selectedId, styleReady]);

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas();
    if (canvas) canvas.style.cursor = workPointMode ? 'crosshair' : '';
  }, [workPointMode]);

  return (
    <div
      className={`map-surface${workPointMode ? ' is-picking' : ''}${styleFailed ? ' is-degraded' : ''}`}
      style={styleFailed ? { backgroundImage: `url(${fallbackMapImage})` } : undefined}
    >
      <div ref={containerRef} className="map-canvas" aria-label="??????????" />
      {styleFailed && (
        <div className="degraded-markers" aria-label="??????">
          {regions.map((region) => (
            <button
              type="button"
              key={region.id}
              className={`degraded-point ${region.kind}${region.id === selectedId ? ' is-selected' : ''}`}
              style={degradedPosition(region.lng, region.lat)}
              onClick={() => onSelect(region.id)}
              aria-label={`?????${region.name}`}
              title={region.name}
            />
          ))}
          <span className="degraded-work-point" style={degradedPosition(destination.lng, destination.lat)} aria-label="????" />
        </div>
      )}
      {!styleReady && !styleFailed && <div className="map-loading">?????????</div>}
      {styleFailed && !selectedId && (
        <div className="map-degraded-note">
          ?????????????????????
        </div>
      )}
      {workPointMode && <div className="pick-hint">????????????</div>}
      <div className="map-attribution">
        ?????<a href="https://opendata.sz.gov.cn/" target="_blank" rel="noreferrer">???????????</a>
        <span> ? </span>
        ???<a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> / <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
      </div>
    </div>
  );
}
