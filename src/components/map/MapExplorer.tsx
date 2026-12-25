import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polygon,
  Polyline,
  CircleMarker,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import Supercluster from 'supercluster';
import {
  Check,
  Filter,
  Layers,
  Loader2,
  LocateFixed,
  Lock,
  MapPin,
  Minus,
  Package,
  Pencil,
  Plus,
  ShoppingBag,
  Undo2,
  X,
} from 'lucide-react';
import {
  boxContains,
  countLeadsInBounds,
  countLeadsInPolygon,
  createTerritory,
  fetchLeadCategories,
  fetchLeadsInBounds,
  fetchMapStats,
  fetchTerritories,
  loadPinsCache,
  PINS_CACHE_VERSION,
  savePinsCache,
  trimCacheToCap,
  type GeoBox,
  type PinsCachePayload,
} from '@/lib/api';
import {
  STATIC_CITIES,
  STATIC_COUNTRIES,
  cityBox,
  countryBox,
  findCity,
  findCountry,
  countriesByFirstLetter,
  citiesByFirstLetter,
  jumpToLetter,
  type StaticCity,
  type StaticCountry,
} from '@/lib/locations';
import type { LeadCategory, MapLead, MapStats, Territory } from '@/lib/database';
import { TerritoryPanel } from './TerritoryPanel';
import { Sheet, type Snap } from '@/components/ui/Sheet';
import { Modal } from '@/components/ui/Modal';
import { SegmentedTabs, Spinner, Stat, ErrorBanner } from '@/components/ui/primitives';
import { useIsMobile } from '@/lib/useIsMobile';
import { cn } from '@/lib/cn';

type LatLng = [number, number];

interface MapProps {
  onInitiateCheckout: (input: { leadCount: number; category: string; polygon: any }) => void;
  /** Returns false when the user is not signed in (triggers the auth modal). */
  requireAuth: () => boolean;
  /** Bumped by the parent after checkout so territories/orders can refresh. */
  refreshToken?: number;
}

const VOLUME_PRESETS = [100, 500, 1000, 5000];

/**
 * Pins are cached across pans, so a long roam could otherwise accumulate the
 * whole table in the browser. Past this, anything outside the current view is
 * dropped first — it isn't on screen anyway.
 */
const LEAD_CACHE_CAP = 30000;

function unionBox(a: GeoBox | null, b: GeoBox): GeoBox {
  if (!a) return b;
  return {
    south: Math.min(a.south, b.south),
    west: Math.min(a.west, b.west),
    north: Math.max(a.north, b.north),
    east: Math.max(a.east, b.east),
  };
}

function leadInBox(b: GeoBox, l: MapLead): boolean {
  const lat = Number(l.latitude);
  const lng = Number(l.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east;
}

function boundsToPolygon(b: { north: number; south: number; east: number; west: number }) {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [b.west, b.south],
        [b.east, b.south],
        [b.east, b.north],
        [b.west, b.north],
        [b.west, b.south],
      ],
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Map internals                                                              */
/* -------------------------------------------------------------------------- */

function MapBoundsReporter({
  onBounds,
  deps,
}: {
  onBounds: (b: { north: number; south: number; east: number; west: number }) => void;
  deps: unknown[];
}) {
  const map = useMap();

  const report = useCallback(() => {
    const b = map.getBounds();
    onBounds({
      north: b.getNorth(),
      south: b.getSouth(),
      east: b.getEast(),
      west: b.getWest(),
    });
  }, [map, onBounds]);

  useMapEvents({ moveend: report, zoomend: report, load: report });

  useEffect(() => {
    report();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return null;
}

function ClusterMarkers({
  leads,
  onSelectLead,
  drawMode,
  selectedId,
}: {
  leads: MapLead[];
  onSelectLead: (lead: MapLead) => void;
  drawMode: boolean;
  selectedId: number | null;
}) {
  const map = useMap();
  const [clusters, setClusters] = useState<any[]>([]);

  const index = useMemo(() => {
    const idx = new Supercluster({ radius: 60, maxZoom: 16 });
    const points = leads
      .filter((l) => l.latitude && l.longitude)
      .map((lead) => ({
        type: 'Feature' as const,
        properties: { cluster: false, leadId: lead.id, lead },
        geometry: {
          type: 'Point' as const,
          coordinates: [parseFloat(lead.longitude!), parseFloat(lead.latitude!)],
        },
      }));
    idx.load(points);
    return idx;
  }, [leads]);

  const refresh = useCallback(() => {
    const bounds = map.getBounds();
    const bbox: [number, number, number, number] = [
      bounds.getWest(),
      bounds.getSouth(),
      bounds.getEast(),
      bounds.getNorth(),
    ];
    setClusters(index.getClusters(bbox, Math.floor(map.getZoom())));
  }, [map, index]);

  useMapEvents({ moveend: refresh, zoomend: refresh });
  useEffect(refresh, [refresh, leads]);

  return (
    <>
      {clusters.map((cluster) => {
        const [lng, lat] = cluster.geometry.coordinates;
        const { cluster: isCluster, point_count: pointCount } = cluster.properties;

        if (isCluster) {
          // Sized from this cluster's own count only. Deriving it from the size
          // of the whole loaded set made every badge resize as the viewport grew.
          const size = Math.min(52, 30 + Math.min(1, pointCount / 300) * 22);
          const icon = L.divIcon({
            html: `<div class="laas-cluster" style="width:${size}px;height:${size}px;">${pointCount}</div>`,
            className: '',
            iconSize: [size, size],
          });
          return (
            <Marker
              key={`c-${cluster.id}`}
              position={[lat, lng]}
              icon={icon}
              eventHandlers={{
                click: () => {
                  map.setView(
                    [lat, lng],
                    Math.min(index.getClusterExpansionZoom(cluster.id), 17),
                    { animate: true },
                  );
                },
              }}
            />
          );
        }

        const lead: MapLead = cluster.properties.lead;
        const pin = L.divIcon({
          html: `<div class="laas-pin"></div>`,
          className: '',
          iconSize: [20, 20],
        });

        return (
          <Marker
            key={`l-${lead.id}`}
            position={[lat, lng]}
            icon={pin}
            eventHandlers={{ click: () => onSelectLead(lead) }}
            opacity={drawMode ? 0.45 : 1}
          >
            {/* Only the pin that was actually clicked ever opens a popup, so the
                map doesn't build a hidden popup subtree for every pin in view —
                that was the bulk of the re-render cost on each move. */}
            {selectedId === lead.id && (
              <Popup>
                <div className="min-w-[190px] font-sans">
                  <span className="badge badge-gold">
                    {lead.standard_category || lead.main_category || 'Business'}
                  </span>
                  <h4 className="mt-1.5 text-[13px] font-bold text-ink">{lead.name}</h4>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-mute">
                    {lead.rating && lead.rating !== 'N/A' && (
                      <span className="font-semibold text-warn">★ {lead.rating}</span>
                    )}
                    {lead.reviews && lead.reviews !== 'N/A' && <span>({lead.reviews})</span>}
                    {lead.city && <span>· {lead.city}</span>}
                  </div>
                  <div className="mt-2 flex items-center gap-1.5 border-t border-line pt-2 text-[10px] text-mute">
                    <Lock className="h-3 w-3 text-gold" />
                    <span>Contact details unlock with an order</span>
                  </div>
                </div>
              </Popup>
            )}
          </Marker>
        );
      })}
    </>
  );
}

function TerritoryLayer({ territories }: { territories: Territory[] }) {
  return (
    <>
      {territories.map((t) => {
        const geo = t.geojson as any;
        const ring =
          geo?.type === 'Feature' ? geo?.geometry?.coordinates?.[0] : geo?.coordinates?.[0];
        if (!Array.isArray(ring) || ring.length < 3) return null;

        const positions: LatLng[] = ring.map((c: number[]) => [c[1], c[0]]);
        const active = t.is_active;

        return (
          <Polygon
            key={t.id}
            positions={positions}
            pathOptions={{
              color: active ? '#d99b38' : '#5c6470',
              weight: 2,
              fillColor: '#d99b38',
              fillOpacity: active ? 0.1 : 0.03,
              dashArray: active ? undefined : '6 6',
            }}
          >
            <Popup>
              <div className="min-w-[180px] font-sans">
                <h4 className="text-[13px] font-bold text-ink">{t.name}</h4>
                <div className="mt-1 text-[11px] text-mute">
                  {t.area_sq_km ? `${Number(t.area_sq_km).toLocaleString()} km²` : '—'}
                  {t.category_filter ? ` · ${t.category_filter}` : ' · All categories'}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                  <span
                    className={cn(
                      'inline-block h-1.5 w-1.5 rounded-full',
                      active ? 'bg-ok' : 'bg-dim',
                    )}
                  />
                  <span className="text-mute">
                    {active ? 'Monitoring for new leads' : 'Paused'}
                  </span>
                </div>
                {t.total_alerts > 0 && (
                  <div className="mt-1 text-[11px] font-semibold text-gold">
                    {t.total_alerts} lead{t.total_alerts === 1 ? '' : 's'} matched
                  </div>
                )}
              </div>
            </Popup>
          </Polygon>
        );
      })}
    </>
  );
}

function DrawLayer({
  draft,
  onMapClick,
}: {
  draft: LatLng[];
  onMapClick: (latlng: L.LatLng) => void;
}) {
  useMapEvents({ click: (e) => onMapClick(e.latlng) });

  return (
    <>
      {draft.length > 0 && (
        <Polyline
          positions={[...draft, draft[0]]}
          pathOptions={{ color: '#d99b38', weight: 2.5, dashArray: '6 6', fillOpacity: 0 }}
        />
      )}
      {draft.length >= 3 && (
        <Polygon
          positions={draft}
          pathOptions={{
            color: '#d99b38',
            weight: 2.5,
            fillColor: '#d99b38',
            fillOpacity: 0.14,
          }}
        />
      )}
      {draft.map((p, i) => (
        <CircleMarker
          key={i}
          center={p}
          radius={6}
          pathOptions={{
            color: '#0b0d12',
            weight: 2,
            fillColor: '#d99b38',
            fillOpacity: 1,
          }}
        />
      ))}
    </>
  );
}

/** Exposes smooth map flying to the sidebar without prop-drilling the map instance. */
function FlyToBridge() {
  const map = useMap();
  useEffect(() => {
    (window as any).__laasFlyTo = (center: LatLng, zoom: number, duration = 2.5) => {
      map.flyTo(center, zoom, { duration, easeLinearity: 0.25 });
    };
    return () => {
      delete (window as any).__laasFlyTo;
    };
  }, [map]);
  return null;
}

/** Custom zoom + recenter stack (Leaflet's own control clashes with overlays). */
function MapTools({ onRecenter }: { onRecenter: () => void }) {
  const map = useMap();
  const btn =
    'flex h-10 w-10 items-center justify-center border border-line bg-surface/95 text-ink backdrop-blur transition-all hover:bg-surface2 hover:text-gold active:scale-95';

  return (
    <div className="absolute right-3 top-3 z-[1000] flex flex-col overflow-hidden rounded-xl shadow-lift">
      <button className={cn(btn, 'rounded-b-none border-b-0')} onClick={() => map.zoomIn()} aria-label="Zoom in">
        <Plus className="h-4 w-4" />
      </button>
      <button
        className={cn(btn, 'rounded-none border-b-0')}
        onClick={() => map.zoomOut()}
        aria-label="Zoom out"
      >
        <Minus className="h-4 w-4" />
      </button>
      <button
        className={cn(btn, 'rounded-t-none border-t-0 text-gold')}
        onClick={onRecenter}
        aria-label="Recenter map"
      >
        <LocateFixed className="h-4 w-4" />
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main explorer                                                              */
/* -------------------------------------------------------------------------- */

export const MapExplorer: React.FC<MapProps> = ({
  onInitiateCheckout,
  requireAuth,
  refreshToken = 0,
}) => {
  const isMobile = useIsMobile();

  const [leads, setLeads] = useState<MapLead[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(true);
  const [leadsError, setLeadsError] = useState('');

  const [categories, setCategories] = useState<LeadCategory[]>([]);
  const [stats, setStats] = useState<MapStats | null>(null);
  const [category, setCategory] = useState('All Categories');

  const [available, setAvailable] = useState<number | null>(null);
  const [volume, setVolume] = useState(100);

  const [tab, setTab] = useState<'order' | 'territories'>('order');
  const [snap, setSnap] = useState<Snap>('peek');

  // Fence drawing
  const [drawMode, setDrawMode] = useState(false);
  const [fenceReady, setFenceReady] = useState(false);
  const [draft, setDraft] = useState<LatLng[]>([]);
  const [draftCount, setDraftCount] = useState<number | null>(null);
  const [savingFence, setSavingFence] = useState(false);
  const [fenceName, setFenceName] = useState('');
  const [fenceCategory, setFenceCategory] = useState('All Categories');
  const [fenceNotifyThreshold, setFenceNotifyThreshold] = useState<number | null>(50);
  const [fenceError, setFenceError] = useState('');

  const [territories, setTerritories] = useState<Territory[]>([]);
  const [territoriesLoading, setTerritoriesLoading] = useState(true);
  const [territoryError, setTerritoryError] = useState('');

  const [selectedLead, setSelectedLead] = useState<MapLead | null>(null);

  /* --------------------------- location explorer -------------------------- */
  const [countries] = useState<string[]>(STATIC_COUNTRIES.map((c) => c.name));
  const [cities, setCities] = useState<string[]>([]);
  const [selectedCountry, setSelectedCountry] = useState('All Countries');
  const [selectedCity, setSelectedCity] = useState('All Cities');
  const [locationBounds, setLocationBounds] = useState<GeoBox | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ center: LatLng; zoom: number } | null>(null);
  const [focusedSelect, setFocusedSelect] = useState<'country' | 'city' | null>(null);

  const boundsRef = useRef<GeoBox | null>(null);
  const leadRequestRef = useRef(0);
  const countTimerRef = useRef<number | null>(null);
  const viewCountTimerRef = useRef<number | null>(null);
  const pinsCacheTimerRef = useRef<number | null>(null);

  // Pins already fetched, keyed by id. Panning never re-fetches or re-orders
  // what is already on screen, which is what stops the pins reshuffling.
  const leadsRef = useRef<Map<number, MapLead>>(new Map());
  // Union of every box fully loaded for `loadedCategoryRef`.
  const loadedBoxRef = useRef<GeoBox | null>(null);
  const loadedCategoryRef = useRef<string | null>(null);

  /* ------------------------------ initial data --------------------------- */
  useEffect(() => {
    let alive = true;

    // Hydrate pins from localStorage synchronously so returning users see them
    // instantly — before any bounds event can trigger a network fetch.
    const cached = loadPinsCache();
    if (cached && cached.category === category) {
      for (const l of cached.pins) leadsRef.current.set(l.id, l);
      loadedBoxRef.current = cached.loadedBox;
      loadedCategoryRef.current = cached.category;
      const inView = cached.pins.filter((l) => {
        const b = boundsRef.current;
        return !b || leadInBox(b, l);
      });
      setLeads(inView.length ? inView : cached.pins.slice(0, 500));
    }

    (async () => {
      const [cats, st] = await Promise.all([fetchLeadCategories(), fetchMapStats()]);
      if (!alive) return;
      if (cats.data) setCategories(cats.data);
      else if (cats.error) setLeadsError(cats.error);
      if (st.data) setStats(st.data);
    })();
    return () => {
      alive = false;
      if (pinsCacheTimerRef.current) window.clearTimeout(pinsCacheTimerRef.current);
    };
  }, []);

  /* Cities for the currently selected country (static list, no network). */
  useEffect(() => {
    if (selectedCountry === 'All Countries') {
      setCities([]);
      setSelectedCity('All Cities');
      setLocationBounds(null);
      setFlyTarget(null);
      return;
    }
    const country = findCountry(selectedCountry);
    if (!country) {
      setCities([]);
      setSelectedCity('All Cities');
      setLocationBounds(null);
      setFlyTarget(null);
      return;
    }
    setCities(country.cities.map((c) => c.name));
    setSelectedCity('All Cities');
    setLocationBounds(null);
    setFlyTarget(null);
  }, [selectedCountry]);

  /**
   * Fly the map to a location with a smooth animation, then load its pins in
   * the background. Returns when the animation starts (leads load async).
   */
  const flyToLocation = useCallback(
    async (box: GeoBox) => {
      const center: LatLng = [(box.south + box.north) / 2, (box.west + box.east) / 2];
      const latSpan = box.north - box.south;
      const lngSpan = box.east - box.west;
      const maxSpan = Math.max(latSpan, lngSpan);
      const zoom = Math.max(6, Math.min(14, Math.round(10 - Math.log2(maxSpan * 4))));
      setFlyTarget({ center, zoom });

      // Fire the fly-to animation immediately (smooth, ~2.5s).
      (window as any).__laasFlyTo?.(center, zoom, 2.5);

      // Load leads for this box in the background while the map animates.
      void loadViewportRef.current?.(box);
    },
    [],
  );

  /**
   * Select a country: fly the map there and load its pins in the background.
   * Works even when there are no leads in that country yet.
   */
  const handleCountrySelect = useCallback(
    async (country: string) => {
      setSelectedCountry(country);
      setSelectedCity('All Cities');
      const c = findCountry(country);
      if (c) {
        setLocationBounds(countryBox(c));
        await flyToLocation(countryBox(c));
      }
    },
    [flyToLocation],
  );

  /* -------------------------------------------------------------- */
  /* Keyboard navigation: press a letter to jump to countries/cities*/
  /* -------------------------------------------------------------- */

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Only handle single-character letter keys when a select is focused.
      if (e.key.length !== 1 || !/[a-zA-Z]/.test(e.key)) return;

      if (focusedSelect === 'country') {
        const next = jumpToLetter(e.key, countries, selectedCountry);
        if (next && next !== selectedCountry) {
          setSelectedCountry(next);
          // Trigger the country change (fly + load).
          void handleCountrySelect(next);
        }
      } else if (focusedSelect === 'city') {
        const countryName =
          selectedCountry === 'All Countries' ? null : selectedCountry;
        const countryObj = countryName ? findCountry(countryName) : undefined;
        const cityItems =
          countryObj ? countryObj.cities.map((c) => c.name) : STATIC_CITIES.map((c) => c.name);
        const next = jumpToLetter(e.key, cityItems, selectedCity);
        if (next && next !== selectedCity) {
          setSelectedCity(next);
          const cityObj = findCity(next, countryName);
          if (cityObj) {
            setLocationBounds(cityBox(cityObj));
            void flyToLocation(cityBox(cityObj));
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedSelect, selectedCountry, selectedCity, handleCountrySelect, flyToLocation]);

  /**
   * Select a city: fly the map there and load its pins in the background.
   * Works even when there are no leads in that city yet.
   */
  const handleCitySelect = useCallback(
    async (city: string) => {
      setSelectedCity(city);
      const cityObj = findCity(city, selectedCountry === 'All Countries' ? null : selectedCountry);
      if (cityObj) {
        setLocationBounds(cityBox(cityObj));
        await flyToLocation(cityBox(cityObj));
      }
    },
    [selectedCountry, flyToLocation],
  );

  /** Clear the location filter and return to free map exploration. */
  const clearLocation = useCallback(() => {
    setSelectedCountry('All Countries');
    setSelectedCity('All Cities');
    setLocationBounds(null);
    setLeads([]);
    leadsRef.current = new Map();
    loadedBoxRef.current = null;
    loadedCategoryRef.current = category;
    setLeadsError('');
  }, [category]);

  const loadTerritories = useCallback(async () => {
    setTerritoriesLoading(true);
    const res = await fetchTerritories();
    setTerritoriesLoading(false);
    if (res.data) {
      setTerritories(res.data);
      setTerritoryError('');
    } else if (res.error) {
      setTerritoryError(res.error);
    }
  }, []);

  useEffect(() => {
    void loadTerritories();
  }, [loadTerritories, refreshToken]);

  /* --------------------------- viewport loading -------------------------- */

  const applyCount = useCallback((n: number | null) => {
    setAvailable(n);
    if (n !== null && n > 0) {
      setVolume((v) => Math.min(Math.max(v, 1), n));
    }
  }, []);

  /**
   * Every pin in the viewport, loaded once, then held stable.
   *
   * `fetchLeadsInBounds` now calls `get_leads_in_bounds_json`, which returns
   * the entire box as a single JSON payload - PostgREST's 1000-row cap does not
   * apply inside a json return. So one request = every pin in view: no tiling,
   * no arbitrary subset, and *which* pins come back never changes as the map
   * moves. That is what stops the missing-pins / pins-reshuffling symptom.
   *
   * `leadsRef` accumulates pins keyed by id and `loadedBoxRef` remembers the
   * union of area we've fully loaded. When the user pans inside that area we
   * just re-filter the cache - zero network requests, zero flicker, pins never
   * refresh. Only when the viewport escapes the loaded box do we fire a single
   * request for the new area and merge it in. Bounds are debounced so a quick
   * flick doesn't launch a storm of requests.
   */
  const debounceRef = useRef<number | null>(null);
  const loadViewportRef = useRef<((b: GeoBox) => void) | null>(null);

  const runLoad = useCallback(
    async (b: GeoBox) => {
      const requestId = ++leadRequestRef.current;

      // A category change invalidates the cache.
      if (loadedCategoryRef.current !== category) {
        leadsRef.current = new Map();
        loadedBoxRef.current = null;
        loadedCategoryRef.current = category;
        setLeads([]);
        setLeadsError('');
      }

      // Already fully loaded? Just re-filter the cache - no network, no flicker.
      if (loadedBoxRef.current && boxContains(loadedBoxRef.current, b)) {
        const inView = Array.from(leadsRef.current.values()).filter((l) => leadInBox(b, l));
        setLeads(inView);
        return;
      }

      const cold = leadsRef.current.size === 0;
      if (cold) setLeadsLoading(true);

      const res = await fetchLeadsInBounds(b.south, b.west, b.north, b.east, category);
      if (requestId !== leadRequestRef.current) return; // superseded
      if (cold) setLeadsLoading(false);

      if (res.error) {
        setLeadsError(res.error);
        return;
      }
      setLeadsError('');

      const rows = res.data ?? [];
      for (const l of rows) leadsRef.current.set(l.id, l);

      // Memory cap: drop pins outside the current view if we've accumulated too many.
      if (leadsRef.current.size > LEAD_CACHE_CAP) {
        for (const [id, l] of leadsRef.current) {
          if (!leadInBox(b, l)) leadsRef.current.delete(id);
        }
        if (leadsRef.current.size > LEAD_CACHE_CAP) {
          leadsRef.current.clear();
          loadedBoxRef.current = null;
        } else {
          loadedBoxRef.current = b;
        }
      } else {
        loadedBoxRef.current = loadedBoxRef.current
          ? unionBox(loadedBoxRef.current, b)
          : b;
      }

      const inView = Array.from(leadsRef.current.values()).filter((l) => leadInBox(b, l));
      setLeads(inView);
      applyCount(rows.length === 0 ? null : rows.length);

      // Persist cache in the background so returning users see their pins
      // instantly without any loading. Debounced so a long roam doesn't hammer
      // localStorage on every pan.
      if (pinsCacheTimerRef.current) window.clearTimeout(pinsCacheTimerRef.current);
      pinsCacheTimerRef.current = window.setTimeout(() => {
        pinsCacheTimerRef.current = null;
        const payload: PinsCachePayload = {
          version: PINS_CACHE_VERSION,
          pins: Array.from(trimCacheToCap(leadsRef.current).values()),
          loadedBox: loadedBoxRef.current,
          category: loadedCategoryRef.current,
        };
        savePinsCache(payload);
      }, 1000);
    },
    [category, applyCount],
  );

  const loadViewport = useCallback(
    (b: GeoBox) => {
      // When a location is selected, lock to its bounds instead of map drift.
      const target = locationBounds ?? b;
      boundsRef.current = target;
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        void runLoad(target);
      }, 150);
    },
    [runLoad, locationBounds],
  );

  useEffect(
    () => {
      loadViewportRef.current = loadViewport;
      return () => {
        if (debounceRef.current) window.clearTimeout(debounceRef.current);
      };
    },
    [loadViewport, debounceRef],
  );

  const handleBounds = useCallback(
    (b: { north: number; south: number; east: number; west: number }) => {
      // When a location is selected, ignore manual map drift until cleared.
      if (locationBounds) return;
      void loadViewport(b);
    },
    [loadViewport, locationBounds],
  );

  useEffect(() => {
    if (!drawMode || draft.length < 3) {
      setDraftCount(null);
      return;
    }
    if (countTimerRef.current) window.clearTimeout(countTimerRef.current);
    countTimerRef.current = window.setTimeout(async () => {
      const geo = L.polygon(draft).toGeoJSON();
      const n = await countLeadsInPolygon(geo);
      setDraftCount(n);
    }, 350);

    return () => {
      if (countTimerRef.current) window.clearTimeout(countTimerRef.current);
    };
  }, [draft, drawMode]);

  /* ------------------------------ drawing -------------------------------- */
  const enterDrawMode = () => {
    if (!requireAuth()) return;
    setDrawMode(true);
    setFenceReady(false);
    setDraft([]);
    setDraftCount(null);
    setFenceError('');
    setTab('territories');
    if (isMobile) setSnap('hidden'); // give the map the whole screen
  };

  const exitDrawMode = () => {
    setDrawMode(false);
    setFenceReady(false);
    setDraft([]);
    setDraftCount(null);
    setFenceName('');
    setFenceCategory('All Categories');
    setFenceNotifyThreshold(50);
    setFenceError('');
    if (isMobile) setSnap('peek');
  };

  const handleMapClick = (latlng: L.LatLng) => {
    if (!drawMode || fenceReady) return;
    setDraft((prev) => [...prev, [latlng.lat, latlng.lng]]);
  };

  const undoDraft = () => setDraft((p) => p.slice(0, -1));

  const finishDraft = () => {
    if (draft.length < 3) {
      setFenceError('Place at least 3 points first.');
      return;
    }
    setFenceError('');
    setFenceCategory(category);
    setFenceReady(true);
  };

  const saveFence = async () => {
    if (draft.length < 3) {
      setFenceError('Click at least 3 points to form a fence.');
      return;
    }
    if (fenceName.trim().length < 2) {
      setFenceError('Give the territory a name (2+ characters).');
      return;
    }
    setSavingFence(true);
    setFenceError('');

    const geojson = L.polygon(draft).toGeoJSON();
    const res = await createTerritory({
      name: fenceName.trim(),
      category_filter: fenceCategory,
      geojson,
      notify_threshold: fenceNotifyThreshold,
    });

    setSavingFence(false);
    if (res.error) {
      setFenceError(res.error);
      return;
    }

    setFenceName('');
    setDraft([]);
    setDraftCount(null);
    setFenceCategory('All Categories');
    setFenceNotifyThreshold(50);
    setFenceReady(false);
    setDrawMode(false);
    await loadTerritories();
    setTab('territories');
    if (isMobile) setSnap('half');
  };

  /* ------------------------------ checkout ------------------------------- */
  const handleOrder = () => {
    if (!requireAuth()) return;
    if (available === null || available === 0) return;
    const count = Math.min(Math.max(volume, 1), available);
    const b = locationBounds ?? boundsRef.current;
    const polygon = b ? boundsToPolygon(b) : undefined;
    onInitiateCheckout({ leadCount: count, category, polygon });
  };

  const setVolumeSafe = (n: number) => {
    const max = available ?? n;
    setVolume(Math.min(Math.max(1, Math.floor(n)), Math.max(1, max)));
  };

  const changeTab = (next: string) => {
    setTab(next as 'order' | 'territories');
    if (isMobile && snap === 'hidden' && !drawMode) setSnap('peek');
  };

  const recenter = () => {
    (window as any).__laasFlyTo?.([30.3753, 69.3451], 6);
  };

  /* -------------------------- shared panel bodies ------------------------ */
  const tabBar = (
    <SegmentedTabs
      active={tab}
      onChange={changeTab}
      tabs={[
        { id: 'order', label: 'Order', icon: <Package className="h-3.5 w-3.5" /> },
        {
          id: 'territories',
          label: 'Fences',
          icon: <MapPin className="h-3.5 w-3.5" />,
          badge: territories.length,
        },
      ]}
    />
  );

  const orderBody = (
    <div className="space-y-5">
      {/* Stats */}
      <div className="inset-panel divide-y divide-line/70 px-3.5 py-1">
        <Stat
          label="Leads indexed"
          value={stats ? Number(stats.total_leads).toLocaleString() : '—'}
          accent
        />
        <Stat label="Categories" value={stats ? Number(stats.category_count).toLocaleString() : '—'} />
        <Stat
          label="In current view"
          value={
            available === null ? (
              <Spinner className="h-3.5 w-3.5" />
            ) : (
              `${available.toLocaleString()}`
            )
          }
        />
        {stats?.last_enriched_at && (
          <p className="py-2 text-[10px] leading-relaxed text-dim">
            Last enriched{' '}
            {new Date(stats.last_enriched_at).toLocaleString(undefined, {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </p>
        )}
      </div>

      {/* Location explorer — Country → City */}
      <div>
        <label className="label flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-gold" /> Location
        </label>
        <div className="space-y-2">
          <div>
            <select
              value={selectedCountry}
              onChange={(e) => handleCountrySelect(e.target.value)}
              onFocus={() => setFocusedSelect('country')}
              onBlur={() => setFocusedSelect(null)}
              className="field w-full appearance-none pr-10"
              style={{
                backgroundImage:
                  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%239199a6' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3E/svg%3E\")",
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'right 0.9rem center',
                backgroundSize: '16px 16px',
              }}
            >
              <option value="All Countries">All Countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <select
              value={selectedCity}
              onChange={(e) => handleCitySelect(e.target.value)}
              disabled={selectedCountry === 'All Countries'}
              onFocus={() => setFocusedSelect('city')}
              onBlur={() => setFocusedSelect(null)}
              className="field w-full appearance-none pr-10"
              style={{
                backgroundImage:
                  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%239199a6' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3E/svg%3E\")",
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'right 0.9rem center',
                backgroundSize: '16px 16px',
              }}
            >
              <option value="All Cities">All Cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <span className="text-[10px] text-dim mt-1 block">
            Press a letter while a selector is focused to jump to that letter
          </span>
          {locationBounds && (
            <button
              onClick={clearLocation}
              className="btn btn-xs btn-ghost w-auto text-[10px] self-start"
            >
              <X className="h-3 w-3 mr-1" /> Clear location
            </button>
          )}
        </div>
      </div>

      {/* Category filter */}
      <div>
        <label className="label flex items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 text-gold" /> Category
        </label>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="field appearance-none pr-10"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%239199a6' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'right 0.9rem center',
            backgroundSize: '16px 16px',
          }}
        >
          <option value="All Categories">All Categories</option>
          {categories.map((c) => (
            <option key={c.category} value={c.category}>
              {c.category} ({Number(c.lead_count).toLocaleString()})
            </option>
          ))}
        </select>
      </div>

      {/* Volume */}
      <div className="space-y-2.5">
        <label className="label">Leads to purchase</label>
        <div className="grid grid-cols-4 gap-1.5">
          {VOLUME_PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => setVolumeSafe(p)}
              disabled={(available ?? 0) < p}
              className={cn(
                'btn btn-xs w-full tabular-nums',
                volume === p ? 'btn-primary' : 'btn-ghost',
              )}
            >
              {p >= 1000 ? `${p / 1000}k` : p}
            </button>
          ))}
        </div>

        <div className="relative">
          <input
            type="number"
            min={1}
            max={available ?? 100000}
            value={volume}
            onChange={(e) => setVolumeSafe(Number(e.target.value))}
            className="field pr-16 tabular-nums"
            aria-label="Exact lead count"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-dim">
            leads
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span className="text-mute">Price per lead</span>
          <span className="font-semibold text-ink">from PKR 3</span>
        </div>
      </div>

      {leadsError && <ErrorBanner message={leadsError} />}
    </div>
  );

  const orderFooter = (
    <>
      <div className="mb-2.5 flex items-center justify-between text-xs">
        <span className="text-mute">Ready to acquire</span>
        <span className="font-bold text-ink">
          {volume.toLocaleString()} lead{volume === 1 ? '' : 's'}
        </span>
      </div>
      <button
        onClick={handleOrder}
        disabled={!available || available === 0}
        className="btn btn-primary btn-block"
      >
        <ShoppingBag className="h-4 w-4" />
        Review order
      </button>
      <p className="mt-2 text-center text-[10px] leading-relaxed text-dim">
        Uses the leads currently visible in your map view.
      </p>
    </>
  );

  const territoryBody = (
    <TerritoryPanel
      territories={territories}
      loading={territoriesLoading}
      error={territoryError}
      drawMode={drawMode}
      onStartDraw={enterDrawMode}
      onCancelDraw={exitDrawMode}
      onRefresh={loadTerritories}
      onSelectOnMap={(t) => {
        const geo = t.geojson as any;
        const ring =
          geo?.type === 'Feature' ? geo?.geometry?.coordinates?.[0] : geo?.coordinates?.[0];
        if (Array.isArray(ring) && ring.length > 0) {
          const lats = ring.map((c: number[]) => c[1]);
          const lngs = ring.map((c: number[]) => c[0]);
          const center: LatLng = [
            (Math.min(...lats) + Math.max(...lats)) / 2,
            (Math.min(...lngs) + Math.max(...lngs)) / 2,
          ];
          (window as any).__laasFlyTo?.(center, 11);
          if (isMobile) setSnap('hidden');
        }
      }}
    />
  );

  const body = tab === 'order' ? orderBody : territoryBody;
  const footer = tab === 'order' ? orderFooter : null;

  /* -------------------------------- render ------------------------------- */
  return (
    <div className="relative w-full viewport-map overflow-hidden bg-obsidian">
      <MapContainer
        center={[30.3753, 69.3451]}
        zoom={6}
        minZoom={3}
        maxBounds={[
          [-90, -180],
          [90, 180],
        ]}
        maxBoundsViscosity={1.0}
        scrollWheelZoom={!drawMode}
        zoomControl={false}
        className={cn(
          'absolute inset-0 z-0 h-full w-full',
          drawMode && 'cursor-crosshair',
        )}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          noWrap={true}
        />

        <MapBoundsReporter onBounds={handleBounds} deps={[category, locationBounds]} />

        {!drawMode && (
          <ClusterMarkers
            leads={leads}
            onSelectLead={setSelectedLead}
            drawMode={drawMode}
            selectedId={selectedLead?.id ?? null}
          />
        )}

        <TerritoryLayer territories={territories} />

        {drawMode && <DrawLayer draft={draft} onMapClick={handleMapClick} />}

        <FlyToBridge />

        {/* Custom zoom/recenter stack — must live inside the map context */}
        {!drawMode && <MapTools onRecenter={recenter} />}
      </MapContainer>

      {/* Only shown when the map is genuinely empty — background loads fill in
          silently so panning never flashes a spinner over the pins. */}
      {leadsLoading && leads.length === 0 && !leadsError && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-[400] flex -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-surface/95 px-3.5 py-1.5 text-[11px] font-medium text-ink shadow-lift backdrop-blur">
          <Spinner className="h-3.5 w-3.5" />
          Loading leads…
        </div>
      )}

      {/* Desktop floating panel */}
      {!isMobile && (
        <aside className="absolute bottom-4 left-4 top-4 z-[450] hidden w-[350px] flex-col overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-lift backdrop-blur-xl md:flex">
          <div className="border-b border-line px-4 pb-3 pt-4">{tabBar}</div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
            {body}
          </div>
          {footer && (
            <div className="border-t border-line bg-obsidian/60 px-4 py-4">{footer}</div>
          )}
        </aside>
      )}

      {/* Mobile bottom sheet */}
      {isMobile && (
        <Sheet
          snap={snap}
          onSnapChange={setSnap}
          onDismiss={() => {
            if (drawMode) exitDrawMode();
          }}
          header={tabBar}
          headerAside={
            <span className="hidden shrink-0 rounded-full border border-line bg-obsidian px-2.5 py-1 text-[11px] font-semibold tabular-nums text-gold sm:block">
              {available === null ? '—' : available.toLocaleString()} in view
            </span>
          }
          footer={footer ?? undefined}
        >
          {body}
        </Sheet>
      )}

      {/* Re-open handle when the sheet has been swiped away */}
      {isMobile && snap === 'hidden' && !drawMode && (
        <button
          onClick={() => setSnap('peek')}
          className="btn btn-sm btn-ghost above-tabbar absolute left-1/2 z-[440] -translate-x-1/2 shadow-lift"
        >
          <Layers className="h-4 w-4 text-gold" />
          Open controls
        </button>
      )}

      {/* Drawing toolbar */}
      {drawMode && (
        <div
          className={cn(
            'z-[460] rounded-2xl border border-gold/40 bg-surface/95 p-3.5 shadow-lift backdrop-blur-xl',
            isMobile
              ? 'absolute inset-x-3 bottom-3'
              : 'absolute left-1/2 top-3 w-[280px] -translate-x-1/2 md:left-[calc(50%+190px)] md:translate-x-0',
          )}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-gold">
              <Pencil className="h-3.5 w-3.5" /> Drawing fence
            </span>
            <button
              onClick={exitDrawMode}
              className="rounded-lg p-1.5 text-mute transition-colors hover:bg-surface2 hover:text-ink"
              aria-label="Cancel drawing"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mb-3 text-[11px] leading-relaxed text-mute">
            Tap the map to drop fence posts, then press{' '}
            <strong className="font-semibold text-ink">Finish</strong>.
          </p>

          <div className="mb-3 grid grid-cols-2 gap-2">
            <div className="inset-panel px-2.5 py-2">
              <span className="block text-[10px] text-dim">Points</span>
              <span className="text-sm font-bold tabular-nums text-ink">{draft.length}</span>
            </div>
            <div className="inset-panel px-2.5 py-2">
              <span className="block text-[10px] text-dim">Leads inside</span>
              <span className="text-sm font-bold tabular-nums text-gold">
                {draft.length < 3 ? (
                  '—'
                ) : draftCount === null ? (
                  <Loader2 className="inline h-3.5 w-3.5 animate-spin" />
                ) : (
                  draftCount.toLocaleString()
                )}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button onClick={undoDraft} disabled={draft.length === 0} className="btn btn-sm btn-ghost">
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              onClick={finishDraft}
              disabled={draft.length < 3}
              className="btn btn-sm btn-primary"
            >
              <Check className="h-3.5 w-3.5" /> Finish
            </button>
          </div>

          {fenceError && (
            <div className="mt-2.5 rounded-lg border border-bad/30 bg-bad/10 px-2.5 py-2 text-[11px] text-bad">
              {fenceError}
            </div>
          )}
        </div>
      )}

      {/* Save fence dialog */}
      <Modal
        open={drawMode && fenceReady}
        onClose={exitDrawMode}
        eyebrow="New territory"
        title="Save this fence"
        maxWidth="sm:max-w-md"
        busy={savingFence}
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button onClick={exitDrawMode} className="btn btn-ghost">
              Discard
            </button>
            <button
              onClick={saveFence}
              disabled={savingFence || fenceName.trim().length < 2}
              className="btn btn-primary"
            >
              {savingFence ? <Spinner className="h-4 w-4" /> : <MapPin className="h-4 w-4" />}
              Save fence
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="inset-panel flex items-center justify-between px-3.5 py-3">
            <span className="text-xs text-mute">Leads inside this fence</span>
            <span className="text-base font-extrabold tabular-nums text-gold">
              {draftCount === null ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                (draftCount ?? 0).toLocaleString()
              )}
            </span>
          </div>

          <div>
            <label className="label" htmlFor="fence-name">
              Territory name
            </label>
            <input
              id="fence-name"
              type="text"
              value={fenceName}
              onChange={(e) => setFenceName(e.target.value)}
              placeholder="e.g. Lahore North"
              maxLength={120}
              className="field"
              autoFocus
            />
          </div>

          <div>
            <label className="label" htmlFor="fence-cat">
              Watch category
            </label>
            <select
              id="fence-cat"
              value={fenceCategory}
              onChange={(e) => setFenceCategory(e.target.value)}
              className="field"
            >
              <option value="All Categories">All categories</option>
              {categories.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] leading-relaxed text-dim">
              We email you when new businesses matching this category land inside your fence.
            </p>
          </div>

          <div>
            <label className="label" htmlFor="fence-threshold">
              Notify when
            </label>
            <select
              id="fence-threshold"
              value={String(fenceNotifyThreshold ?? 'off')}
              onChange={(e) => {
                const v = e.target.value;
                setFenceNotifyThreshold(v === 'off' ? null : Number(v));
              }}
              className="field"
            >
              <option value="off">Off — no email alerts</option>
              <option value="25">Every 25 new businesses</option>
              <option value="50">Every 50 new businesses</option>
              <option value="100">Every 100 new businesses</option>
              <option value="1000">Every 1,000 new businesses</option>
            </select>
            <p className="mt-1.5 text-[11px] leading-relaxed text-dim">
              We batch alerts and email you only when the fence reaches this many new matches.
            </p>
          </div>

          {fenceError && <ErrorBanner message={fenceError} />}
        </div>
      </Modal>

      {/* Selected lead */}
      {selectedLead &&
        (isMobile ? (
          <Modal
            open={!!selectedLead}
            onClose={() => setSelectedLead(null)}
            eyebrow={selectedLead.standard_category || selectedLead.main_category || 'Business'}
            title={selectedLead.name}
            maxWidth="sm:max-w-md"
          >
            <LeadDetail lead={selectedLead} />
          </Modal>
        ) : (
          <div className="absolute bottom-4 right-4 z-[440] w-[300px] animate-scale-in">
            <div className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="badge badge-gold">
                  {selectedLead.standard_category || selectedLead.main_category || 'Business'}
                </span>
                <button
                  onClick={() => setSelectedLead(null)}
                  className="-mr-1 rounded-lg p-1 text-mute hover:bg-surface2 hover:text-ink"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <LeadDetail lead={selectedLead} />
            </div>
          </div>
        ))}

      {/* Legend — desktop only, keeps phones uncluttered */}
      {!isMobile && (
        <div className="absolute bottom-4 right-4 z-[400] hidden rounded-xl border border-line bg-surface/95 p-3 text-[11px] shadow-lift backdrop-blur lg:block">
          <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-ink">
            Legend
          </span>
          <div className="flex items-center gap-2 text-mute">
            <span className="laas-pin inline-block scale-[0.7]" />
            <span>Business</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-mute">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-gold bg-gold/30" />
            <span>Your territory</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-mute">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-dim bg-dim/30" />
            <span>Paused fence</span>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */

function LeadDetail({ lead }: { lead: MapLead }) {
  return (
    <div className="mt-3 space-y-3">
      <div className="space-y-1.5 text-xs text-mute">
        {(lead.city || lead.country) && (
          <div className="flex items-start gap-2">
            <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-dim" />
            <span>
              {[lead.city, lead.country].filter(Boolean).join(', ') || 'Location on file'}
            </span>
          </div>
        )}
        {lead.rating && lead.rating !== 'N/A' && (
          <div className="flex items-center gap-2">
            <span className="text-warn">★</span>
            <span className="font-semibold text-ink">{lead.rating}</span>
            {lead.reviews && lead.reviews !== 'N/A' && <span>({lead.reviews} reviews)</span>}
          </div>
        )}
      </div>

      <div className="inset-panel flex items-center gap-2 px-3 py-2.5 text-[11px] text-mute">
        <Lock className="h-3.5 w-3.5 shrink-0 text-gold" />
        <span>Contact details unlock after purchase</span>
      </div>
    </div>
  );
}

export default MapExplorer;
