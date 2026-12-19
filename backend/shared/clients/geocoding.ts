import { INDIA_STATES_AND_PLACES } from '../data/indiaLocations.js';
import type { LocationPoint } from '../types/domain.js';
import { fetchOptionalCpcbStations } from './cpcb.js';
import { fetchWithTimeout } from './openMeteo.js';

interface OpenMeteoGeoRaw {
  results?: Array<{
    name: string;
    latitude: number;
    longitude: number;
    country?: string;
    country_code?: string;
    admin1?: string;
    admin2?: string;
    admin3?: string;
    feature_code?: string;
    population?: number;
    timezone?: string;
  }>;
}

interface NominatimReverseRaw {
  display_name?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    suburb?: string;
    county?: string;
    state_district?: string;
    state?: string;
    country?: string;
  };
}

interface NominatimSearchItem {
  name?: string;
  display_name?: string;
  lat: string;
  lon: string;
  addresstype?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    county?: string;
    state_district?: string;
    state?: string;
    country?: string;
    country_code?: string;
  };
}

const geoCache = new Map<string, { results: LocationPoint[]; expiresAt: number }>();

const CITY_ALIASES: Record<string, string> = {
  allahabad: 'Prayagraj',
  banaras: 'Varanasi',
  benares: 'Varanasi',
  bangalore: 'Bengaluru',
  calcutta: 'Kolkata',
  bombay: 'Mumbai',
  madras: 'Chennai',
  trivandrum: 'Thiruvananthapuram',
  cochin: 'Kochi',
  baroda: 'Vadodara',
  gurgaon: 'Gurugram',
  poona: 'Pune',
  mysore: 'Mysuru',
  mangalore: 'Mangaluru',
  faizabad: 'Ayodhya',
  cawnpore: 'Kanpur',
  gauhati: 'Guwahati',
  pondicherry: 'Puducherry',
  bargatva: 'Bargadwa',
  bargadwa: 'Bargadwa',
  pragadva: 'Bargadwa',
};

export interface SearchLocationsOptions {
  query: string;
  countryCode?: string;
  stateName?: string;
  limit?: number;
  global?: boolean;
}

function normalizeStateText(s?: string): string {
  return (s || '').toLowerCase().replace(/[^a-z]/g, '');
}

/**
 * Strips Latin combining diacritics (e.g. Mirzāpur -> Mirzapur) and ensures every word
 * in a proper noun starts with an uppercase letter.
 */
export function cleanPlaceName(raw: string): string {
  const ascii = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!ascii) return raw.trim();
  return ascii
    .split(/\s+/)
    .map((w) => {
      if (!w) return w;
      if (/^(of|and|the|de|la|du)$/i.test(w)) return w.toLowerCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

export async function searchLocations(
  queryOrOptions: string | SearchLocationsOptions,
  limitArg = 10
): Promise<LocationPoint[]> {
  const opts: SearchLocationsOptions =
    typeof queryOrOptions === 'string'
      ? { query: queryOrOptions, countryCode: 'ALL', limit: limitArg }
      : queryOrOptions;

  const rawTrimmed = opts.query.trim();
  if (rawTrimmed.length < 2) return [];

  // Handle "Mirzapur, UP" or "Bergama, Turkey"
  const parts = rawTrimmed.split(',').map((s) => s.trim()).filter(Boolean);
  const rawCity = parts[0] || rawTrimmed;
  const aliasResolved = CITY_ALIASES[rawCity.toLowerCase()] || rawCity;
  const stateHint = opts.stateName || (parts.length > 1 ? parts[1] : undefined);

  const limit = opts.limit ?? 10;
  const rawCountry = (opts.global ? 'ALL' : opts.countryCode ?? 'ALL').toUpperCase();
  const restrictCountry = rawCountry !== 'ALL' && rawCountry !== '' ? rawCountry : '';
  const targetState = normalizeStateText(stateHint);

  const cacheKey = `${aliasResolved.toLowerCase()}_${restrictCountry || 'ALL'}_${targetState}_${limit}`;
  const cached = geoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.results;
  }

  const timeoutMs = Number(process.env.UPSTREAM_TIMEOUT_MS || 8000);

  // First match curated Indian cities directory cleanly
  const localMatches: LocationPoint[] = [];
  const qLower = aliasResolved.toLowerCase();
  for (const st of INDIA_STATES_AND_PLACES) {
    if (targetState && !normalizeStateText(st.state).includes(targetState)) continue;
    for (const p of st.places) {
      const pLower = p.name.toLowerCase();
      if (restrictCountry === '' && opts.global ? pLower === qLower : pLower.includes(qLower)) {
        localMatches.push(p);
      }
    }
  }
  localMatches.sort((a, b) => {
    const aExact = a.name.toLowerCase() === qLower ? 0 : 1;
    const bExact = b.name.toLowerCase() === qLower ? 0 : 1;
    return aExact - bExact;
  });

  try {
    const queryOpenMeteo = async (cc: string): Promise<LocationPoint[]> => {
      const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
      url.searchParams.set('name', aliasResolved);
      url.searchParams.set('count', '25');
      url.searchParams.set('language', 'en');
      url.searchParams.set('format', 'json');
      if (cc) url.searchParams.set('countryCode', cc);

      const raw = await fetchWithTimeout<OpenMeteoGeoRaw>(url.toString(), timeoutMs);
      const items = (raw.results || []).filter((item) =>
        cc ? (item.country_code || '').toUpperCase() === cc : true
      );

      const stateFiltered = targetState
        ? items.filter(
            (item) =>
              normalizeStateText(item.admin1).includes(targetState) ||
              targetState.includes(normalizeStateText(item.admin1)) ||
              normalizeStateText(item.country).includes(targetState)
          )
        : items;

      const finalPool = stateFiltered.length > 0 ? stateFiltered : items;

      // Sort by population/seat importance & prefer India matches slightly on tie
      const ranked = [...finalPool].sort((a, b) => {
        const aExact = cleanPlaceName(a.name).toLowerCase() === qLower ? 1 : 0;
        const bExact = cleanPlaceName(b.name).toLowerCase() === qLower ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aIn = a.country_code === 'IN' ? 1 : 0;
        const bIn = b.country_code === 'IN' ? 1 : 0;
        if (!cc && aIn !== bIn && !targetState) return bIn - aIn;
        return (b.population ?? 0) - (a.population ?? 0);
      });

      return ranked.map((item) => {
        const cleanedAdmin2 = item.admin2 ? cleanPlaceName(item.admin2) : undefined;
        const cleanedAdmin1 = item.admin1 ? cleanPlaceName(item.admin1) : undefined;
        return {
          name: cleanPlaceName(item.name),
          country: item.country || 'India',
          admin1: [cleanedAdmin2, cleanedAdmin1].filter(Boolean).join(', ') || cleanedAdmin1,
          lat: item.latitude,
          lon: item.longitude,
          timezone: item.timezone,
        };
      });
    };

    let mapped = await queryOpenMeteo(restrictCountry);

    // If country-scoped returned nothing, also search globally
    if (mapped.length === 0 && restrictCountry) {
      mapped = await queryOpenMeteo('');
    }

    // Fall back to OpenStreetMap Nominatim for any Indian or global towns not indexed by Open-Meteo
    if (mapped.length === 0 && localMatches.length === 0) {
      const nomResults = await searchNominatim(
        aliasResolved,
        stateHint,
        limit,
        restrictCountry === '' || opts.global
      );
      if (nomResults.length > 0) {
        geoCache.set(cacheKey, { results: nomResults, expiresAt: Date.now() + 3600_000 });
        return nomResults;
      }
    }

    const merged = dedupeLocations([...localMatches, ...mapped]).slice(0, limit);
    geoCache.set(cacheKey, { results: merged, expiresAt: Date.now() + 3600_000 });
    return merged;
  } catch {
    const nomResults = await searchNominatim(
      aliasResolved,
      stateHint,
      limit,
      restrictCountry === '' || opts.global
    ).catch(() => []);
    const merged = dedupeLocations([...localMatches, ...nomResults]).slice(0, limit);
    if (merged.length > 0) {
      geoCache.set(cacheKey, { results: merged, expiresAt: Date.now() + 3600_000 });
    }
    return merged;
  }
}

async function searchNominatim(
  query: string,
  stateName?: string,
  limit = 8,
  isGlobal = true
): Promise<LocationPoint[]> {
  const q = isGlobal
    ? stateName
      ? `${query}, ${stateName}`
      : query
    : stateName
      ? `${query}, ${stateName}, India`
      : `${query}, India`;
  const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
  nomUrl.searchParams.set('q', q);
  if (!isGlobal) {
    nomUrl.searchParams.set('countrycodes', 'in');
  }
  nomUrl.searchParams.set('format', 'jsonv2');
  nomUrl.searchParams.set('addressdetails', '1');
  nomUrl.searchParams.set('limit', String(limit));

  const nomItems = await fetchWithTimeout<NominatimSearchItem[]>(nomUrl.toString(), 5000, {
    'User-Agent': 'ClearAirWindow/1.0 (WinterHacks2026)',
  });

  return nomItems.map((item) => {
    const district = item.address?.state_district || item.address?.county;
    const state = item.address?.state || stateName;
    const rawPlace =
      item.name ||
      item.address?.village ||
      item.address?.town ||
      item.address?.city ||
      item.display_name?.split(',')[0]?.trim() ||
      query;
    return {
      name: cleanPlaceName(rawPlace),
      admin1:
        [district ? cleanPlaceName(district) : undefined, state ? cleanPlaceName(state) : undefined]
          .filter(Boolean)
          .join(', ') || undefined,
      country: item.address?.country || 'India',
      lat: Number(item.lat),
      lon: Number(item.lon),
    };
  });
}

function dedupeLocations(list: LocationPoint[]): LocationPoint[] {
  const seen = new Set<string>();
  const out: LocationPoint[] = [];
  for (const item of list) {
    const key = `${item.name.toLowerCase()}_${item.lat.toFixed(1)}_${item.lon.toFixed(1)}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestCatalogPlace(
  lat: number,
  lon: number,
  maxDistanceKm = 250
): { place: LocationPoint; distanceKm: number } | null {
  let best: { place: LocationPoint; distanceKm: number } | null = null;
  for (const stateEntry of INDIA_STATES_AND_PLACES) {
    for (const place of stateEntry.places) {
      const distanceKm = haversineKm(lat, lon, place.lat, place.lon);
      if (distanceKm <= maxDistanceKm && (!best || distanceKm < best.distanceKm)) {
        best = { place, distanceKm };
      }
    }
  }
  return best;
}

export async function reverseGeocode(lat: number, lon: number): Promise<LocationPoint> {
  const nearest = findNearestCatalogPlace(lat, lon, 250);
  if (nearest && nearest.distanceKm <= 5) {
    return {
      ...nearest.place,
      lat,
      lon,
    };
  }

  const fallback: LocationPoint = nearest
    ? {
        ...nearest.place,
        lat,
        lon,
      }
    : {
        name: `Location (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
        country: 'India',
        lat,
        lon,
      };

  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('lat', lat.toFixed(5));
    url.searchParams.set('lon', lon.toFixed(5));
    url.searchParams.set('format', 'jsonv2');

    const raw = await fetchWithTimeout<NominatimReverseRaw>(url.toString(), 5000, {
      'User-Agent': 'ClearAirWindow/1.0 (WinterHacks2026)',
    });

    const addr = raw.address;
    const locality =
      addr?.village ||
      addr?.town ||
      addr?.city ||
      addr?.suburb ||
      addr?.state_district ||
      addr?.state;
    if (locality) {
      const district = addr?.state_district || addr?.county;
      return {
        name: cleanPlaceName(locality),
        admin1:
          [district ? cleanPlaceName(district) : undefined, addr?.state ? cleanPlaceName(addr.state) : undefined]
            .filter(Boolean)
            .join(', ') || undefined,
        country: addr?.country || 'India',
        lat,
        lon,
      };
    }
  } catch {
    // Fall through to nearest CPCB station or catalog monitoring location
  }

  const stations = await fetchOptionalCpcbStations().catch(() => []);
  let nearestStation: { name: string; admin1?: string; distanceKm: number } | null = null;
  for (const st of stations) {
    const dist = haversineKm(lat, lon, st.latitude, st.longitude);
    if (dist <= 35 && (!nearestStation || dist < nearestStation.distanceKm)) {
      nearestStation = {
        name: cleanPlaceName(st.city && st.city !== 'Unknown' ? st.city : st.station_name),
        admin1: st.state ? cleanPlaceName(st.state) : undefined,
        distanceKm: dist,
      };
    }
  }
  if (nearestStation) {
    return {
      name: nearestStation.name,
      admin1: nearestStation.admin1,
      country: 'India',
      lat,
      lon,
    };
  }

  return fallback;
}
