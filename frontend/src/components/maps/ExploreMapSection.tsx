import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Radio } from 'lucide-react';
import { fetchCityComparisons, fetchIndiaHierarchy } from '../../services/apiClient';
import type {
  CityComparisonItem,
  CpcbStationReading,
  LocationPoint,
  SavedLocation,
} from '../../types/api';
import type { AppTheme } from '../../utils/aqiLabels';
import { formatTimestampReadable } from '../../utils/formatters';
import { ErrorBanner, LoadingSkeleton } from '../StatusStates';

interface ExploreMapSectionProps {
  currentLocation: LocationPoint;
  savedLocations: SavedLocation[];
  cpcbStations: CpcbStationReading[];
  theme: AppTheme;
  onSelectLocation: (loc: LocationPoint) => void;
}

interface SelectedStationInfo {
  name: string;
  sourceLabel: string;
  standard: string;
  pm25: string;
  aqi: string;
  updatedAt: string;
  locationPoint?: LocationPoint;
}

export function ExploreMapSection({
  currentLocation,
  savedLocations,
  cpcbStations,
  theme,
  onSelectLocation,
}: ExploreMapSectionProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [nearby, setNearby] = useState<CityComparisonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState<SelectedStationInfo | null>(null);

  async function loadNearby() {
    setLoading(true);
    setError(null);
    try {
      const targets: LocationPoint[] = [currentLocation];
      try {
        const hierarchy = await fetchIndiaHierarchy();
        const stateMatch = hierarchy.states.find((s) =>
          currentLocation.admin1?.toLowerCase().includes(s.state.toLowerCase())
        );
        if (stateMatch) {
          for (const place of stateMatch.places) {
            if (
              targets.length < 5 &&
              !targets.some(
                (t) => t.lat.toFixed(2) === place.lat.toFixed(2) && t.lon.toFixed(2) === place.lon.toFixed(2)
              )
            ) {
              targets.push(place);
            }
          }
        }
      } catch {
        // continue with saved locations
      }

      for (const s of savedLocations) {
        if (
          targets.length < 5 &&
          !targets.some(
            (t) => t.lat.toFixed(2) === s.lat.toFixed(2) && t.lon.toFixed(2) === s.lon.toFixed(2)
          )
        ) {
          targets.push(s);
        }
      }

      const res = await fetchCityComparisons(targets);
      setNearby(res.data.comparisons);
      const first = res.data.comparisons[0];
      if (first) {
        setSelectedStation({
          name: first.name,
          sourceLabel: 'Open-Meteo Model Forecast',
          standard: 'US EPA AQI',
          pm25: first.current.pm2_5 !== null ? `${first.current.pm2_5.toFixed(1)} µg/m³` : 'N/A',
          aqi:
            first.current.us_aqi !== null
              ? `${Math.round(first.current.us_aqi)} (${first.current.us_aqi_category.label})`
              : 'N/A',
          updatedAt: formatTimestampReadable(first.fetched_at),
          locationPoint: {
            name: first.name,
            admin1: currentLocation.admin1,
            country: 'India',
            lat: first.lat,
            lon: first.lon,
            timezone: first.timezone,
          },
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load nearby locations.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadNearby();
  }, [currentLocation.lat, currentLocation.lon, currentLocation.name, currentLocation.admin1]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [currentLocation.lat, currentLocation.lon],
      zoom: 10,
      minZoom: 5,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = layerGroup;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    map.setView([currentLocation.lat, currentLocation.lon], 10, { animate: true });

    for (const city of nearby) {
      const isActive =
        city.lat.toFixed(2) === currentLocation.lat.toFixed(2) &&
        city.lon.toFixed(2) === currentLocation.lon.toFixed(2);

      const marker = L.circleMarker([city.lat, city.lon], {
        radius: isActive ? 12 : 9,
        color: isActive ? (theme === 'dark' ? '#A8E6CF' : '#0f766e') : '#64748B',
        weight: isActive ? 3 : 2,
        fillColor: isActive ? '#22C55E' : '#94A3B8',
        fillOpacity: 0.85,
      });

      marker.on('click', () => {
        setSelectedStation({
          name: city.name,
          sourceLabel: 'Open-Meteo Model Forecast',
          standard: 'US EPA AQI',
          pm25: city.current.pm2_5 !== null ? `${city.current.pm2_5.toFixed(1)} µg/m³` : 'N/A',
          aqi:
            city.current.us_aqi !== null
              ? `${Math.round(city.current.us_aqi)} (${city.current.us_aqi_category.label})`
              : 'N/A',
          updatedAt: formatTimestampReadable(city.fetched_at),
          locationPoint: {
            name: city.name,
            admin1: currentLocation.admin1,
            country: 'India',
            lat: city.lat,
            lon: city.lon,
            timezone: city.timezone,
          },
        });
      });

      const aqiDisplay = city.current.us_aqi !== null ? Math.round(city.current.us_aqi) : 'N/A';
      marker.bindTooltip(
        `${city.name} · US AQI ${aqiDisplay} (${city.current.us_aqi_category.label})`,
        { direction: 'top', offset: [0, -8] }
      );
      marker.addTo(layer);
    }

    for (const st of cpcbStations) {
      const stMarker = L.circleMarker([st.latitude, st.longitude], {
        radius: 6,
        color: '#15803D',
        weight: 2,
        fillColor: '#22C55E',
        fillOpacity: 0.9,
      });
      stMarker.on('click', () => {
        setSelectedStation({
          name: st.station_name,
          sourceLabel: 'Station Observation (CPCB / data.gov.in)',
          standard: 'CPCB Station Pollutant Reading',
          pm25: st.pollutant_avg !== null ? `${st.pollutant_avg} (${st.pollutant_id})` : 'N/A',
          aqi: 'Station average',
          updatedAt: st.last_update || 'Recent',
        });
      });
      stMarker.bindTooltip(
        `${st.station_name} · Station ${st.pollutant_id}: ${st.pollutant_avg ?? 'N/A'}`,
        { direction: 'top', offset: [0, -6] }
      );
      stMarker.addTo(layer);
    }
  }, [currentLocation, nearby, cpcbStations, theme]);

  return (
    <section aria-label="Explore air quality map" className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Explore air quality around you.
        </h2>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Click any marker to inspect model readings or switch your active location.
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadNearby()} />}

      {/* Touch-friendly quick nearby pin pills for phones */}
      {nearby.length > 0 && (
        <div className="no-scrollbar flex w-full max-w-full flex-nowrap gap-2 overflow-x-auto pb-1 lg:hidden">
          {nearby.map((city) => {
            const isSelectedPin = selectedStation?.name === city.name;
            const aqiVal = city.current.us_aqi !== null ? Math.round(city.current.us_aqi) : 'N/A';
            return (
              <button
                key={`pin-chip-${city.name}`}
                type="button"
                onClick={() =>
                  setSelectedStation({
                    name: city.name,
                    sourceLabel: 'Open-Meteo Model Forecast',
                    standard: 'US EPA AQI',
                    pm25: city.current.pm2_5 !== null ? `${city.current.pm2_5.toFixed(1)} µg/m³` : 'N/A',
                    aqi:
                      city.current.us_aqi !== null
                        ? `${Math.round(city.current.us_aqi)} (${city.current.us_aqi_category.label})`
                        : 'N/A',
                    updatedAt: formatTimestampReadable(city.fetched_at),
                    locationPoint: {
                      name: city.name,
                      admin1: currentLocation.admin1,
                      country: 'India',
                      lat: city.lat,
                      lon: city.lon,
                      timezone: city.timezone,
                    },
                  })
                }
                className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-medium transition ${
                  isSelectedPin
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {city.name} · AQI {aqiVal}
              </button>
            );
          })}
        </div>
      )}

      <div className="grid min-w-0 gap-5 lg:grid-cols-12 lg:gap-6">
        <div className="min-w-0 overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 shadow-[var(--card-shadow)] sm:p-3 lg:col-span-8">
          <div
            ref={mapContainerRef}
            className="h-64 w-full rounded-[14px] sm:h-[400px]"
            aria-label="Interactive nearby air quality map"
          />
        </div>

        <aside className="flex min-w-0 flex-col justify-between rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)] sm:p-6 lg:col-span-4">
          {loading && !selectedStation ? (
            <LoadingSkeleton />
          ) : selectedStation ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Selected Pin Details</span>
              </div>

              <div>
                <h3 className="text-xl font-bold text-[var(--text-primary)]">
                  {selectedStation.name}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {selectedStation.sourceLabel}
                </p>
              </div>

              <dl className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">AQI ({selectedStation.standard})</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">{selectedStation.aqi}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">PM2.5</dt>
                  <dd className="tabular-nums font-semibold text-[var(--text-primary)]">{selectedStation.pm25}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">Last Updated</dt>
                  <dd className="text-xs text-[var(--text-secondary)]">{selectedStation.updatedAt}</dd>
                </div>
              </dl>

              {selectedStation.locationPoint && (
                <button
                  type="button"
                  onClick={() => onSelectLocation(selectedStation.locationPoint!)}
                  className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[12px] bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Analyze {selectedStation.name}
                </button>
              )}
            </div>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">
              Select a location marker on the map to view details.
            </p>
          )}

          <div className="mt-6 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
            CPCB live stations: {cpcbStations.length > 0 ? `${cpcbStations.length} loaded` : 'Optional (key unconfigured)'}. Only verified locations are plotted.
          </div>
        </aside>
      </div>
    </section>
  );
}
