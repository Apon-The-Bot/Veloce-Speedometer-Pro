
export enum SpeedUnit {
  MS = 'm/s',
  MH = 'm/h',
  KMH = 'km/h',
  MPH = 'mph'
}

export enum TimeFormat {
  H12_SEC = '12h-sec',
  H12 = '12h',
  H24_SEC = '24h-sec',
  H24 = '24h'
}

export interface SpeedData {
  current: number;
  max: number;
  avg: number;
  unit: SpeedUnit;
}

export interface LocationState {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  heading: number | null;
  timestamp: number;
}

// --- Utility Functions ---

export const convertFromMS = (speedMS: number, targetUnit: SpeedUnit): number => {
  if (speedMS < 0) return 0;
  switch (targetUnit) {
    case SpeedUnit.KMH: return speedMS * 3.6;
    case SpeedUnit.MPH: return speedMS * 2.23694;
    case SpeedUnit.MH: return speedMS * 3600;
    case SpeedUnit.MS: return speedMS;
    default: return speedMS;
  }
};

export const getUnitMax = (unit: SpeedUnit): number => {
  switch (unit) {
    case SpeedUnit.KMH: return 220;
    case SpeedUnit.MPH: return 140;
    case SpeedUnit.MS: return 60;
    case SpeedUnit.MH: return 200000;
    default: return 200;
  }
};

export const haversineDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371000; // Earth radius in meters
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
};
