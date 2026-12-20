import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Clock, Loader2, LocateFixed, MapPin, Radio, Wind } from 'lucide-react';
import {
  fetchAirQuality,
  fetchCityComparisons,
  fetchIndiaHierarchy,
  fetchRecommendations,
  reverseLookupLocation,
} from '../../services/apiClient';
import { findNearestFallbackLocation } from '../../services/staticFallback';
import type {
  CityComparisonItem,
  CpcbStationReading,
  LocationPoint,
  SavedLocation,
} from '../../types/api';
import type { AppTheme } from '../../utils/aqiLabels';
import { formatTimestampReadable, formatWindowRange } from '../../utils/formatters';
import { ErrorBanner, LoadingSkeleton } from '../StatusStates';

interface ExploreMapSectionProps {
  currentLocation: LocationPoint;
  savedLocations: SavedLocation[];
  cpcbStations: CpcbStationReading[];
  theme: AppTheme;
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

interface PinAnalysisSummary {
  name: string;
  tempC: number | null;
  humidity: number | null;
  windKmh: number | null;
  bestWindowLabel: string | null;
  advice: string;
  fetchedAt: string;
}

export function ExploreMapSection({
  currentLocation,
  savedLocations,
  cpcbStations,
  theme,
}: ExploreMapSectionProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const analyzeReqIdRef = useRef(0);

  const [nearby, setNearby] = useState<CityComparisonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState<SelectedStationInfo | null>(null);
  const [locatingMe, setLocatingMe] = useState(false);
  const [analyzingPin, setAnalyzingPin] = useState(false);
  const [pinAnalysis, setPinAnalysis] = useState<PinAnalysisSummary | null>(null);
  const [analyzedPin, setAnalyzedPin] = useState<{ lat: number; lon: number; name: string } | null>(
    null
  );
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [userGpsPin, setUserGpsPin] = useState<{
    lat: number;
    lon: number;
    label: string;
    aqi?: string;
    pm25?: string;
    updatedAt?: string;
    locationPoint?: LocationPoint;
  } | null>(null);
  const [mapViewport, setMapViewport] = useState<{ lat: number; lon: number; zoom: number }>({
    lat: currentLocation.lat,
    lon: currentLocation.lon,
    zoom: 10,
  });

  function selectStationInfo(info: SelectedStationInfo, zoom = 11) {
    setSelectedStation(info);
    setPinAnalysis((prev) => (prev && prev.name === info.name ? prev : null));
    setAnalyzedPin((prev) => (prev && prev.name === info.name ? prev : null));
    if (info.locationPoint) {
      setMapViewport({
        lat: info.locationPoint.lat,
        lon: info.locationPoint.lon,
        zoom,
      });
    }
  }

  function handleGoToMyLocation() {
    if (!('geolocation' in navigator)) {
      setGeoMessage(`Geolocation unavailable in this browser. Centered on ${currentLocation.name}.`);
      setMapViewport({ lat: currentLocation.lat, lon: currentLocation.lon, zoom: 11 });
      return;
    }

    setLocatingMe(true);
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        let resolved: LocationPoint;
        try {
          resolved = await reverseLookupLocation(lat, lon);
        } catch {
          const nearest = findNearestFallbackLocation(lat, lon, 250);
          resolved = nearest
            ? {
                name: nearest.name,
                admin1: nearest.admin1,
                country: nearest.country,
                lat,
                lon,
                timezone: nearest.timezone,
              }
            : {
                name: `Location (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
                country: 'India',
                lat,
                lon,
              };
        }

        // Move map and GPS pointer immediately without triggering a whole-page refresh
        setUserGpsPin({
          lat,
          lon,
          label: resolved.name,
          locationPoint: resolved,
        });
        setMapViewport({ lat, lon, zoom: 12 });
        setPinAnalysis(null);
        setAnalyzedPin(null);
        setSelectedStation({
          name: resolved.name,
          sourceLabel: 'My Location · Open-Meteo Model',
          standard: 'US EPA AQI',
          pm25: 'Loading...',
          aqi: 'Loading...',
          updatedAt: 'Checking live reading...',
          locationPoint: resolved,
        });
        setGeoMessage(`Map pointer moved to your location: ${resolved.name}`);

        try {
          const aq = await fetchAirQuality(lat, lon, resolved.name, true);
          const cur = aq.data.current;
          const aqiText =
            cur.us_aqi !== null
              ? `${Math.round(cur.us_aqi)} (${cur.us_aqi_category.label})`
              : 'N/A';
          const pm25Text = cur.pm2_5 !== null ? `${cur.pm2_5.toFixed(1)} µg/m³` : 'N/A';
          const updatedText = formatTimestampReadable(aq.meta?.fetched_at || cur.measured_at);

          setUserGpsPin({
            lat,
            lon,
            label: resolved.name,
            aqi: aqiText,
            pm25: pm25Text,
            updatedAt: updatedText,
            locationPoint: resolved,
          });
          setSelectedStation({
            name: resolved.name,
            sourceLabel: 'My Location · Open-Meteo Model',
            standard: 'US EPA AQI',
            pm25: pm25Text,
            aqi: aqiText,
            updatedAt: updatedText,
            locationPoint: resolved,
          });
        } catch {
          setSelectedStation((prev) =>
            prev && prev.name === resolved.name
              ? {
                  ...prev,
                  pm25: 'Unavailable',
                  aqi: 'Unavailable',
                  updatedAt: 'Offline',
                }
              : prev
          );
        } finally {
          setLocatingMe(false);
        }
      },
      (geoErr) => {
        setLocatingMe(false);
        setGeoMessage(
          geoErr.code === geoErr.PERMISSION_DENIED
            ? `Location permission declined. Centered on ${currentLocation.name}.`
            : `Could not detect GPS right now. Centered on ${currentLocation.name}.`
        );
        setMapViewport({ lat: currentLocation.lat, lon: currentLocation.lon, zoom: 11 });
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  async function handleAnalyzeSelectedPin() {
    const target = selectedStation?.locationPoint;
    if (!target) return;

    const reqId = ++analyzeReqIdRef.current;
    setAnalyzingPin(true);
    setAnalyzedPin({ lat: target.lat, lon: target.lon, name: target.name });
    setMapViewport({ lat: target.lat, lon: target.lon, zoom: 12 });
    setGeoMessage(`Map pointer focused on ${target.name} · Analyzing air quality...`);

    try {
      const [aqRes, recRes] = await Promise.all([
        fetchAirQuality(target.lat, target.lon, target.name, true),
        fetchRecommendations(target.lat, target.lon, target.name, 2),
      ]);
      if (reqId !== analyzeReqIdRef.current) return;

      const cur = aqRes.data.current;
      const weather = aqRes.data.weather;
      const bestWin = recRes.data.recommendations[0];
      const updatedText = formatTimestampReadable(aqRes.meta?.fetched_at || cur.measured_at);

      setSelectedStation((prev) =>
        prev
          ? {
              ...prev,
              pm25: cur.pm2_5 !== null ? `${cur.pm2_5.toFixed(1)} µg/m³` : 'N/A',
              aqi:
                cur.us_aqi !== null
                  ? `${Math.round(cur.us_aqi)} (${cur.us_aqi_category.label})`
                  : 'N/A',
              updatedAt: updatedText,
            }
          : prev
      );

      setPinAnalysis({
        name: target.name,
        tempC: weather?.temperature_2m ?? null,
        humidity: weather?.relative_humidity_2m ?? null,
        windKmh: weather?.wind_speed_10m ?? null,
        bestWindowLabel: bestWin
          ? `${formatWindowRange(bestWin.start, bestWin.end)} (${bestWin.average_pm25.toFixed(1)} µg/m³)`
          : null,
        advice: cur.us_aqi_category.guidance,
        fetchedAt: updatedText,
      });
      setGeoMessage(`Showing local pin analysis for ${target.name}.`);
    } catch {
      if (reqId !== analyzeReqIdRef.current) return;
      setGeoMessage(`Centered map pointer on ${target.name}, but live analysis could not refresh.`);
    } finally {
      if (reqId === analyzeReqIdRef.current) {
        setAnalyzingPin(false);
      }
    }
  }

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
    setMapViewport({ lat: currentLocation.lat, lon: currentLocation.lon, zoom: 10 });
    setPinAnalysis(null);
    setAnalyzedPin(null);
    if (
      userGpsPin &&
      (Math.abs(currentLocation.lat - userGpsPin.lat) > 0.25 ||
        Math.abs(currentLocation.lon - userGpsPin.lon) > 0.25)
    ) {
      setUserGpsPin(null);
      setGeoMessage(null);
    }
  }, [currentLocation.lat, currentLocation.lon, currentLocation.name, currentLocation.admin1]);

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapInstanceRef.current) return;

    const map = L.map(el, {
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

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.invalidateSize())
        : null;
    ro?.observe(el);

    return () => {
      window.clearTimeout(resizeTimer);
      ro?.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView([mapViewport.lat, mapViewport.lon], mapViewport.zoom, { animate: true });
  }, [mapViewport]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    for (const city of nearby) {
      const isSelected =
        selectedStation?.locationPoint !== undefined &&
        Math.abs(city.lat - selectedStation.locationPoint.lat) < 0.02 &&
        Math.abs(city.lon - selectedStation.locationPoint.lon) < 0.02;
      const isActiveCity =
        city.lat.toFixed(2) === currentLocation.lat.toFixed(2) &&
        city.lon.toFixed(2) === currentLocation.lon.toFixed(2);
      const highlight = isSelected || (!selectedStation && isActiveCity);

      if (highlight) {
        L.circleMarker([city.lat, city.lon], {
          radius: 17,
          color: theme === 'dark' ? '#A8E6CF' : '#0F766E',
          weight: 2,
          dashArray: '4 3',
          fillColor: '#10B981',
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(layer);
      }

      const marker = L.circleMarker([city.lat, city.lon], {
        radius: highlight ? 12 : 9,
        color: highlight ? (theme === 'dark' ? '#A8E6CF' : '#0f766e') : '#64748B',
        weight: highlight ? 3 : 2,
        fillColor: highlight ? '#22C55E' : '#94A3B8',
        fillOpacity: 0.85,
      });

      marker.on('click', () => {
        selectStationInfo(
          {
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
          },
          Math.max(map.getZoom(), 11)
        );
      });

      const aqiDisplay = city.current.us_aqi !== null ? Math.round(city.current.us_aqi) : 'N/A';
      marker.bindTooltip(
        `${city.name} · US AQI ${aqiDisplay} (${city.current.us_aqi_category.label})`,
        { direction: 'top', offset: [0, -8] }
      );
      marker.addTo(layer);
    }

    if (analyzedPin) {
      L.circleMarker([analyzedPin.lat, analyzedPin.lon], {
        radius: 19,
        color: '#0D9488',
        weight: 2.5,
        fillColor: '#14B8A6',
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(layer);
    }

    if (userGpsPin) {
      L.circle([userGpsPin.lat, userGpsPin.lon], {
        radius: 1200,
        color: '#2563EB',
        weight: 1.5,
        opacity: 0.55,
        fillColor: '#3B82F6',
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(layer);

      const myPin = L.circleMarker([userGpsPin.lat, userGpsPin.lon], {
        radius: 10,
        color: '#FFFFFF',
        weight: 3,
        fillColor: '#2563EB',
        fillOpacity: 1,
      }).addTo(layer);
      myPin.on('click', () => {
        if (userGpsPin.locationPoint) {
          selectStationInfo(
            {
              name: userGpsPin.label,
              sourceLabel: 'My Location · Open-Meteo Model',
              standard: 'US EPA AQI',
              pm25: userGpsPin.pm25 ?? 'N/A',
              aqi: userGpsPin.aqi ?? 'N/A',
              updatedAt: userGpsPin.updatedAt ?? 'Recent',
              locationPoint: userGpsPin.locationPoint,
            },
            12
          );
        }
      });
      myPin.bindTooltip(`My Location · ${userGpsPin.label}`, {
        direction: 'top',
        offset: [0, -8],
      });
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
  }, [currentLocation, nearby, cpcbStations, theme, userGpsPin, selectedStation, analyzedPin]);

  return (
    <section aria-label="Explore air quality map" className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Explore air quality around you.
        </h2>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Click any marker to inspect model readings or move the map pointer without refreshing.
        </p>
      </div>

      {geoMessage && (
        <p role="status" className="text-xs font-medium text-[var(--text-secondary)]">
          {geoMessage}
        </p>
      )}

      {error && <ErrorBanner message={error} onRetry={() => void loadNearby()} />}

      {/* Touch-friendly quick nearby pin pills for phones */}
      {(nearby.length > 0 || userGpsPin) && (
        <div className="no-scrollbar flex w-full max-w-full flex-nowrap gap-2 overflow-x-auto pb-1 lg:hidden">
          {userGpsPin && (
            <button
              key="pin-chip-my-location"
              type="button"
              onClick={() => {
                if (userGpsPin.locationPoint) {
                  selectStationInfo(
                    {
                      name: userGpsPin.label,
                      sourceLabel: 'My Location · Open-Meteo Model',
                      standard: 'US EPA AQI',
                      pm25: userGpsPin.pm25 ?? 'N/A',
                      aqi: userGpsPin.aqi ?? 'N/A',
                      updatedAt: userGpsPin.updatedAt ?? 'Recent',
                      locationPoint: userGpsPin.locationPoint,
                    },
                    12
                  );
                }
              }}
              className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-medium transition ${
                selectedStation?.name === userGpsPin.label
                  ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              My Location · {userGpsPin.label}
            </button>
          )}
          {nearby.map((city) => {
            const isSelectedPin = selectedStation?.name === city.name;
            const aqiVal = city.current.us_aqi !== null ? Math.round(city.current.us_aqi) : 'N/A';
            return (
              <button
                key={`pin-chip-${city.name}`}
                type="button"
                onClick={() =>
                  selectStationInfo({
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
        {/* Left Side: Interactive Map */}
        <div className="min-w-0 overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 shadow-[var(--card-shadow)] sm:p-3 lg:col-span-8">
          <div className="relative overflow-hidden rounded-[14px]">
            <div
              ref={mapContainerRef}
              className="h-64 w-full sm:h-[400px] z-0"
              aria-label="Interactive nearby air quality map"
            />
          </div>
        </div>

        {/* Right Box: Selected Pin Details + Analyze & My Location controls */}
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

              {pinAnalysis && pinAnalysis.name === selectedStation.name && (
                <div className="space-y-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3 text-[var(--text-secondary)]">
                    {pinAnalysis.tempC !== null && (
                      <span>
                        Temp <strong className="text-[var(--text-primary)]">{Math.round(pinAnalysis.tempC)}°C</strong>
                      </span>
                    )}
                    {pinAnalysis.humidity !== null && (
                      <span>
                        Humidity <strong className="text-[var(--text-primary)]">{Math.round(pinAnalysis.humidity)}%</strong>
                      </span>
                    )}
                    {pinAnalysis.windKmh !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Wind className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                        <strong className="text-[var(--text-primary)]">{Math.round(pinAnalysis.windKmh)} km/h</strong>
                      </span>
                    )}
                  </div>
                  {pinAnalysis.bestWindowLabel && (
                    <div className="flex items-start gap-1.5 text-[var(--text-primary)]">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                      <span>
                        Cleaner window: <strong>{pinAnalysis.bestWindowLabel}</strong>
                      </span>
                    </div>
                  )}
                  <p className="leading-relaxed text-[var(--text-secondary)]">{pinAnalysis.advice}</p>
                </div>
              )}

              <div className="space-y-2 pt-2">
                {selectedStation.locationPoint && (
                  <button
                    type="button"
                    onClick={() => void handleAnalyzeSelectedPin()}
                    disabled={analyzingPin}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[12px] bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-70"
                  >
                    {analyzingPin ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {analyzingPin
                        ? `Analyzing ${selectedStation.name}...`
                        : `Analyze ${selectedStation.name}`}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleGoToMyLocation}
                  disabled={locatingMe}
                  title="Center map pointer on my current location"
                  aria-label="Go to my location on map"
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
                >
                  {locatingMe ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" aria-hidden="true" />
                  ) : (
                    <LocateFixed className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  )}
                  <span>{locatingMe ? 'Locating...' : 'My Location'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                Select a location marker on the map to view details.
              </p>
              <button
                type="button"
                onClick={handleGoToMyLocation}
                disabled={locatingMe}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
              >
                {locatingMe ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" aria-hidden="true" />
                ) : (
                  <LocateFixed className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                )}
                <span>{locatingMe ? 'Locating...' : 'My Location'}</span>
              </button>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
