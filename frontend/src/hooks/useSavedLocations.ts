import { useEffect, useState } from 'react';
import { fetchPreferences, savePreferences } from '../services/apiClient';
import { findNearestFallbackLocation } from '../services/staticFallback';
import type { LocationPoint, SavedLocation } from '../types/api';

const STORAGE_KEY = 'clear_air_window_saved_locations_v1';

const DEFAULT_SAVED: SavedLocation[] = [
  { id: 'kolkata-default', name: 'Kolkata', admin1: 'West Bengal', country: 'India', lat: 22.5726, lon: 88.3639, tag: 'Home' },
  { id: 'delhi-default', name: 'New Delhi', admin1: 'Delhi', country: 'India', lat: 28.6139, lon: 77.209, tag: 'Favourite' },
  { id: 'mumbai-default', name: 'Mumbai', admin1: 'Maharashtra', country: 'India', lat: 19.076, lon: 72.8777, tag: 'Favourite' },
  { id: 'bengaluru-default', name: 'Bengaluru', admin1: 'Karnataka', country: 'India', lat: 12.9716, lon: 77.5946, tag: 'Office' },
];

function capitalizePlace(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function normalizeSavedLocation(loc: SavedLocation): SavedLocation {
  if (/^Location\s*\(/i.test(loc.name)) {
    const nearest = findNearestFallbackLocation(loc.lat, loc.lon, 250);
    if (nearest) {
      return {
        ...loc,
        name: nearest.name,
        admin1: nearest.admin1,
        country: nearest.country,
        timezone: nearest.timezone ?? loc.timezone,
      };
    }
  }
  return {
    ...loc,
    name: capitalizePlace(loc.name),
    admin1: loc.admin1 ? capitalizePlace(loc.admin1) : loc.admin1,
  };
}

export function useSavedLocations() {
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return DEFAULT_SAVED;
      const parsed = JSON.parse(raw) as SavedLocation[];
      return Array.isArray(parsed) && parsed.length > 0
        ? parsed.map(normalizeSavedLocation)
        : DEFAULT_SAVED;
    } catch {
      return DEFAULT_SAVED;
    }
  });

  useEffect(() => {
    let active = true;
    fetchPreferences()
      .then((res) => {
        if (active && res.preferences.saved_locations.length > 1) {
          setSavedLocations(res.preferences.saved_locations.map(normalizeSavedLocation));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedLocations));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedLocations]);

  function persistToBackend(next: SavedLocation[]) {
    void savePreferences({ saved_locations: next }).catch(() => {});
  }

  function saveLocation(loc: LocationPoint, tag: SavedLocation['tag'] = 'Favourite') {
    const cleanLoc: LocationPoint = {
      ...loc,
      name: capitalizePlace(loc.name),
      admin1: loc.admin1 ? capitalizePlace(loc.admin1) : loc.admin1,
    };
    const id = `${cleanLoc.lat.toFixed(2)}_${cleanLoc.lon.toFixed(2)}`;
    setSavedLocations((prev) => {
      const existing = prev.find((item) => item.id === id);
      const next = existing
        ? prev.map((item) => (item.id === id ? { ...item, ...cleanLoc, tag } : item))
        : [{ ...cleanLoc, id, tag }, ...prev].slice(0, 8);
      persistToBackend(next);
      return next;
    });
  }

  function removeLocation(id: string) {
    setSavedLocations((prev) => {
      const next = prev.filter((item) => item.id !== id);
      persistToBackend(next);
      return next;
    });
  }

  return { savedLocations, saveLocation, removeLocation };
}
