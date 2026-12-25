/* -------------------------------------------------------------------------- */
/* Static location data — Country → City explorer                             */
/* -------------------------------------------------------------------------- */

import type { GeoBox } from './api';

/* Approximate bounding boxes and center points so the map can fly to any
 * location even when there are no leads there yet. Coordinates are in
 * [south, west, north, east] order. Leading countries and their major cities
 * are included; more can be added over time without touching the database. */

export interface LocationBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface StaticCity {
  name: string;
  country: string;
  center: [number, number]; // [lat, lng]
  box: LocationBox;
}

export interface StaticCountry {
  name: string;
  code: string;
  center: [number, number]; // [lat, lng]
  box: LocationBox;
  cities: StaticCity[];
}

export const STATIC_COUNTRIES: StaticCountry[] = [
  {
    name: 'Pakistan',
    code: 'PK',
    center: [30.3753, 69.3451],
    box: { south: 23.5, west: 60.5, north: 37.0, east: 78.0 },
    cities: [
      { name: 'Karachi', country: 'Pakistan', center: [24.8607, 67.0011], box: { south: 24.7, west: 66.8, north: 25.1, east: 67.2 } },
      { name: 'Lahore', country: 'Pakistan', center: [31.5497, 74.3436], box: { south: 31.4, west: 74.1, north: 31.7, east: 74.6 } },
      { name: 'Islamabad', country: 'Pakistan', center: [33.6844, 73.0479], box: { south: 33.5, west: 72.8, north: 33.9, east: 73.3 } },
      { name: 'Faisalabad', country: 'Pakistan', center: [31.4187, 73.0791], box: { south: 31.3, west: 72.9, north: 31.6, east: 73.2 } },
      { name: 'Rawalpindi', country: 'Pakistan', center: [33.5651, 73.0168], box: { south: 33.4, west: 72.8, north: 33.7, east: 73.2 } },
      { name: 'Multan', country: 'Pakistan', center: [30.1575, 71.5249], box: { south: 30.0, west: 71.3, north: 30.3, east: 71.7 } },
      { name: 'Peshawar', country: 'Pakistan', center: [34.0151, 71.5249], box: { south: 33.9, west: 71.3, north: 34.2, east: 71.7 } },
      { name: 'Quetta', country: 'Pakistan', center: [30.1798, 66.9750], box: { south: 30.0, west: 66.8, north: 30.4, east: 67.2 } },
      { name: 'Hyderabad', country: 'Pakistan', center: [25.3960, 68.3710], box: { south: 25.2, west: 68.2, north: 25.6, east: 68.5 } },
      { name: 'Gujranwala', country: 'Pakistan', center: [32.1567, 74.1862], box: { south: 32.0, west: 74.0, north: 32.3, east: 74.4 } },
    ],
  },
  {
    name: 'India',
    code: 'IN',
    center: [20.5937, 78.9629],
    box: { south: 8.0, west: 68.0, north: 37.0, east: 98.0 },
    cities: [
      { name: 'Mumbai', country: 'India', center: [19.0760, 72.8777], box: { south: 18.8, west: 72.7, north: 19.3, east: 73.0 } },
      { name: 'Delhi', country: 'India', center: [28.6139, 77.2090], box: { south: 28.4, west: 76.9, north: 28.9, east: 77.5 } },
      { name: 'Bangalore', country: 'India', center: [12.9716, 77.5946], box: { south: 12.8, west: 77.4, north: 13.1, east: 77.8 } },
      { name: 'Hyderabad', country: 'India', center: [17.3850, 78.4867], box: { south: 17.2, west: 78.3, north: 17.6, east: 78.7 } },
      { name: 'Chennai', country: 'India', center: [13.0827, 80.2707], box: { south: 12.9, west: 80.0, north: 13.3, east: 80.5 } },
      { name: 'Kolkata', country: 'India', center: [22.5726, 88.3639], box: { south: 22.4, west: 88.1, north: 22.8, east: 88.6 } },
      { name: 'Pune', country: 'India', center: [18.5204, 73.8567], box: { south: 18.4, west: 73.7, north: 18.7, east: 74.0 } },
      { name: 'Ahmedabad', country: 'India', center: [23.0225, 72.5714], box: { south: 22.9, west: 72.4, north: 23.1, east: 72.7 } },
      { name: 'Jaipur', country: 'India', center: [26.9124, 75.7873], box: { south: 26.8, west: 75.6, north: 27.0, east: 75.9 } },
      { name: 'Lucknow', country: 'India', center: [26.8467, 80.9462], box: { south: 26.7, west: 80.7, north: 27.0, east: 81.1 } },
    ],
  },
  {
    name: 'United Arab Emirates',
    code: 'AE',
    center: [24.3, 54.4],
    box: { south: 22.5, west: 51.5, north: 26.2, east: 56.5 },
    cities: [
      { name: 'Dubai', country: 'United Arab Emirates', center: [25.2048, 55.2708], box: { south: 25.0, west: 55.0, north: 25.4, east: 55.6 } },
      { name: 'Abu Dhabi', country: 'United Arab Emirates', center: [24.4539, 54.3773], box: { south: 24.2, west: 54.1, north: 24.6, east: 54.7 } },
      { name: 'Sharjah', country: 'United Arab Emirates', center: [25.3460, 55.4210], box: { south: 25.2, west: 55.2, north: 25.5, east: 55.6 } },
      { name: 'Al Ain', country: 'United Arab Emirates', center: [24.2070, 55.7447], box: { south: 24.1, west: 55.6, north: 24.4, east: 55.9 } },
    ],
  },
  {
    name: 'Saudi Arabia',
    code: 'SA',
    center: [23.8859, 45.0792],
    box: { south: 16.0, west: 34.0, north: 32.0, east: 56.0 },
    cities: [
      { name: 'Riyadh', country: 'Saudi Arabia', center: [24.7136, 46.6753], box: { south: 24.5, west: 46.4, north: 24.9, east: 47.0 } },
      { name: 'Jeddah', country: 'Saudi Arabia', center: [21.4858, 39.1925], box: { south: 21.3, west: 39.0, north: 21.7, east: 39.4 } },
      { name: 'Mecca', country: 'Saudi Arabia', center: [21.4225, 39.8262], box: { south: 21.3, west: 39.7, north: 21.6, east: 39.9 } },
      { name: 'Medina', country: 'Saudi Arabia', center: [24.5247, 39.5692], box: { south: 24.4, west: 39.4, north: 24.7, east: 39.8 } },
      { name: 'Dammam', country: 'Saudi Arabia', center: [26.4357, 50.1034], box: { south: 26.3, west: 49.9, north: 26.6, east: 50.3 } },
    ],
  },
  {
    name: 'United States',
    code: 'US',
    center: [37.0902, -95.7129],
    box: { south: 24.5, west: -125.0, north: 49.5, east: -66.0 },
    cities: [
      { name: 'New York', country: 'United States', center: [40.7128, -74.0060], box: { south: 40.5, west: -74.2, north: 40.9, east: -73.8 } },
      { name: 'Los Angeles', country: 'United States', center: [34.0522, -118.2437], box: { south: 33.8, west: -118.5, north: 34.3, east: -118.0 } },
      { name: 'Chicago', country: 'United States', center: [41.8781, -87.6298], box: { south: 41.7, west: -87.9, north: 42.1, east: -87.5 } },
      { name: 'Houston', country: 'United States', center: [29.7604, -95.3698], box: { south: 29.5, west: -95.7, north: 30.0, east: -95.1 } },
      { name: 'Phoenix', country: 'United States', center: [33.4484, -112.0740], box: { south: 33.2, west: -112.3, north: 33.7, east: -111.9 } },
      { name: 'Philadelphia', country: 'United States', center: [39.9526, -75.1652], box: { south: 39.8, west: -75.4, north: 40.1, east: -74.9 } },
      { name: 'San Antonio', country: 'United States', center: [29.4241, -98.4936], box: { south: 29.2, west: -98.8, north: 29.7, east: -98.2 } },
      { name: 'San Diego', country: 'United States', center: [32.7157, -117.1611], box: { south: 32.5, west: -117.4, north: 32.9, east: -116.9 } },
      { name: 'Dallas', country: 'United States', center: [32.7767, -96.7970], box: { south: 32.6, west: -97.0, north: 33.0, east: -96.6 } },
      { name: 'San Jose', country: 'United States', center: [37.3382, -121.8863], box: { south: 37.2, west: -122.1, north: 37.5, east: -121.7 } },
    ],
  },
  {
    name: 'United Kingdom',
    code: 'GB',
    center: [55.3781, -3.4360],
    box: { south: 49.0, west: -8.5, north: 61.0, east: 2.0 },
    cities: [
      { name: 'London', country: 'United Kingdom', center: [51.5074, -0.1278], box: { south: 51.3, west: -0.4, north: 51.7, east: 0.2 } },
      { name: 'Manchester', country: 'United Kingdom', center: [53.4808, -2.2426], box: { south: 53.3, west: -2.4, north: 53.7, east: -2.1 } },
      { name: 'Birmingham', country: 'United Kingdom', center: [52.4862, -1.8904], box: { south: 52.3, west: -2.1, north: 52.6, east: -1.7 } },
      { name: 'Glasgow', country: 'United Kingdom', center: [55.8642, -4.2518], box: { south: 55.7, west: -4.5, north: 56.0, east: -4.0 } },
      { name: 'Liverpool', country: 'United Kingdom', center: [53.4084, -2.9916], box: { south: 53.2, west: -3.2, north: 53.6, east: -2.8 } },
    ],
  },
  {
    name: 'Canada',
    code: 'CA',
    center: [56.1304, -106.3468],
    box: { south: 41.0, west: -141.0, north: 70.0, east: -52.0 },
    cities: [
      { name: 'Toronto', country: 'Canada', center: [43.6532, -79.3832], box: { south: 43.5, west: -79.6, north: 43.8, east: -79.2 } },
      { name: 'Vancouver', country: 'Canada', center: [49.2827, -123.1207], box: { south: 49.1, west: -123.3, north: 49.4, east: -122.9 } },
      { name: 'Montreal', country: 'Canada', center: [45.5017, -73.5673], box: { south: 45.3, west: -73.8, north: 45.7, east: -73.4 } },
      { name: 'Calgary', country: 'Canada', center: [51.0447, -114.0719], box: { south: 50.9, west: -114.3, north: 51.2, east: -113.8 } },
      { name: 'Ottawa', country: 'Canada', center: [45.4215, -75.6972], box: { south: 45.2, west: -75.9, north: 45.6, east: -75.5 } },
    ],
  },
  {
    name: 'Australia',
    code: 'AU',
    center: [-25.2744, 133.7751],
    box: { south: -44.0, west: 112.0, north: -10.0, east: 155.0 },
    cities: [
      { name: 'Sydney', country: 'Australia', center: [-33.8688, 151.2093], box: { south: -34.0, west: 151.0, north: -33.7, east: 151.4 } },
      { name: 'Melbourne', country: 'Australia', center: [-37.8136, 144.9631], box: { south: -38.0, west: 144.7, north: -37.6, east: 145.2 } },
      { name: 'Brisbane', country: 'Australia', center: [-27.4698, 153.0251], box: { south: -27.6, west: 152.8, north: -27.3, east: 153.2 } },
      { name: 'Perth', country: 'Australia', center: [-31.9505, 115.8605], box: { south: -32.1, west: 115.6, north: -31.8, east: 116.1 } },
      { name: 'Adelaide', country: 'Australia', center: [-34.9285, 138.6007], box: { south: -35.1, west: 138.4, north: -34.8, east: 138.8 } },
    ],
  },
  {
    name: 'Germany',
    code: 'DE',
    center: [51.1657, 10.4515],
    box: { south: 47.0, west: 5.0, north: 55.0, east: 16.0 },
    cities: [
      { name: 'Berlin', country: 'Germany', center: [52.5200, 13.4050], box: { south: 52.3, west: 13.2, north: 52.7, east: 13.7 } },
      { name: 'Munich', country: 'Germany', center: [48.1351, 11.5820], box: { south: 48.0, west: 11.4, north: 48.3, east: 11.8 } },
      { name: 'Hamburg', country: 'Germany', center: [53.5511, 9.9937], box: { south: 53.4, west: 9.8, north: 53.7, east: 10.2 } },
      { name: 'Frankfurt', country: 'Germany', center: [50.1109, 8.6821], box: { south: 50.0, west: 8.5, north: 50.2, east: 8.8 } },
      { name: 'Cologne', country: 'Germany', center: [50.9375, 6.9603], box: { south: 50.8, west: 6.8, north: 51.0, east: 7.1 } },
    ],
  },
  {
    name: 'France',
    code: 'FR',
    center: [46.2276, 2.2137],
    box: { south: 41.0, west: -5.0, north: 51.5, east: 10.0 },
    cities: [
      { name: 'Paris', country: 'France', center: [48.8566, 2.3522], box: { south: 48.7, west: 2.1, north: 49.0, east: 2.5 } },
      { name: 'Lyon', country: 'France', center: [45.7640, 4.8357], box: { south: 45.6, west: 4.7, north: 45.9, east: 5.0 } },
      { name: 'Marseille', country: 'France', center: [43.2965, 5.3698], box: { south: 43.1, west: 5.2, north: 43.4, east: 5.5 } },
      { name: 'Toulouse', country: 'France', center: [43.6047, 1.4442], box: { south: 43.5, west: 1.3, north: 43.7, east: 1.6 } },
      { name: 'Nice', country: 'France', center: [43.7102, 7.2620], box: { south: 43.6, west: 7.1, north: 43.8, east: 7.4 } },
    ],
  },
  {
    name: 'Japan',
    code: 'JP',
    center: [36.2048, 138.2529],
    box: { south: 30.0, west: 128.0, north: 46.0, east: 147.0 },
    cities: [
      { name: 'Tokyo', country: 'Japan', center: [35.6762, 139.6503], box: { south: 35.5, west: 139.4, north: 35.9, east: 139.9 } },
      { name: 'Osaka', country: 'Japan', center: [34.6937, 135.5023], box: { south: 34.5, west: 135.3, north: 34.8, east: 135.7 } },
      { name: 'Kyoto', country: 'Japan', center: [35.0116, 135.7681], box: { south: 34.9, west: 135.6, north: 35.1, east: 135.9 } },
      { name: 'Yokohama', country: 'Japan', center: [35.4437, 139.6380], box: { south: 35.3, west: 139.4, north: 35.6, east: 139.8 } },
      { name: 'Nagoya', country: 'Japan', center: [35.1815, 136.9066], box: { south: 35.0, west: 136.7, north: 35.3, east: 137.1 } },
    ],
  },
  {
    name: 'Singapore',
    code: 'SG',
    center: [1.3521, 103.8198],
    box: { south: 1.2, west: 103.6, north: 1.5, east: 104.1 },
    cities: [
      { name: 'Singapore', country: 'Singapore', center: [1.3521, 103.8198], box: { south: 1.2, west: 103.6, north: 1.5, east: 104.1 } },
    ],
  },
  {
    name: 'Turkey',
    code: 'TR',
    center: [38.9637, 35.2433],
    box: { south: 35.5, west: 25.5, north: 42.5, east: 45.0 },
    cities: [
      { name: 'Istanbul', country: 'Turkey', center: [41.0082, 28.9784], box: { south: 40.8, west: 28.7, north: 41.2, east: 29.2 } },
      { name: 'Ankara', country: 'Turkey', center: [39.9334, 32.8597], box: { south: 39.7, west: 32.6, north: 40.1, east: 33.1 } },
      { name: 'Izmir', country: 'Turkey', center: [38.4192, 27.1287], box: { south: 38.2, west: 26.9, north: 38.6, east: 27.4 } },
      { name: 'Bursa', country: 'Turkey', center: [40.1826, 29.0611], box: { south: 40.0, west: 28.9, north: 40.4, east: 29.2 } },
      { name: 'Antalya', country: 'Turkey', center: [36.8969, 30.7133], box: { south: 36.7, west: 30.5, north: 37.1, east: 30.9 } },
    ],
  },
  {
    name: 'Egypt',
    code: 'EG',
    center: [26.8206, 30.8025],
    box: { south: 21.0, west: 24.0, north: 32.0, east: 37.0 },
    cities: [
      { name: 'Cairo', country: 'Egypt', center: [30.0444, 31.2357], box: { south: 29.9, west: 31.0, north: 30.2, east: 31.5 } },
      { name: 'Alexandria', country: 'Egypt', center: [31.2001, 29.9187], box: { south: 31.0, west: 29.7, north: 31.4, east: 30.1 } },
      { name: 'Giza', country: 'Egypt', center: [30.0131, 31.2089], box: { south: 29.9, west: 31.0, north: 30.2, east: 31.4 } },
      { name: 'Luxor', country: 'Egypt', center: [25.6872, 32.6396], box: { south: 25.5, west: 32.4, north: 25.8, east: 32.8 } },
      { name: 'Aswan', country: 'Egypt', center: [24.0889, 32.8998], box: { south: 23.9, west: 32.7, north: 24.3, east: 33.1 } },
    ],
  },
  {
    name: 'South Africa',
    code: 'ZA',
    center: [-30.5595, 22.9375],
    box: { south: -35.0, west: 16.0, north: -22.0, east: 33.0 },
    cities: [
      { name: 'Johannesburg', country: 'South Africa', center: [-26.2041, 28.0473], box: { south: -26.4, west: 27.8, north: -26.0, east: 28.3 } },
      { name: 'Cape Town', country: 'South Africa', center: [-33.9249, 18.4241], box: { south: -34.1, west: 18.2, north: -33.7, east: 18.6 } },
      { name: 'Durban', country: 'South Africa', center: [-29.8587, 31.0218], box: { south: -30.0, west: 30.8, north: -29.7, east: 31.2 } },
      { name: 'Pretoria', country: 'South Africa', center: [-25.7479, 28.1882], box: { south: -25.9, west: 28.0, north: -25.6, east: 28.4 } },
      { name: 'Port Elizabeth', country: 'South Africa', center: [-33.9608, 25.6022], box: { south: -34.1, west: 25.4, north: -33.8, east: 25.8 } },
    ],
  },
  {
    name: 'Brazil',
    code: 'BR',
    center: [-14.2350, -51.9253],
    box: { south: -34.0, west: -74.0, north: 6.0, east: -34.0 },
    cities: [
      { name: 'São Paulo', country: 'Brazil', center: [-23.5505, -46.6333], box: { south: -23.7, west: -46.9, north: -23.4, east: -46.4 } },
      { name: 'Rio de Janeiro', country: 'Brazil', center: [-22.9068, -43.1729], box: { south: -23.1, west: -43.4, north: -22.7, east: -43.0 } },
      { name: 'Brasília', country: 'Brazil', center: [-15.7942, -47.8822], box: { south: -16.0, west: -48.1, north: -15.6, east: -47.7 } },
      { name: 'Salvador', country: 'Brazil', center: [-12.9714, -38.5014], box: { south: -13.1, west: -38.7, north: -12.8, east: -38.3 } },
      { name: 'Fortaleza', country: 'Brazil', center: [-3.7172, -38.5433], box: { south: -3.9, west: -38.7, north: -3.5, east: -38.3 } },
    ],
  },
  {
    name: 'Mexico',
    code: 'MX',
    center: [23.6345, -102.5528],
    box: { south: 14.0, west: -118.0, north: 33.0, east: -86.0 },
    cities: [
      { name: 'Mexico City', country: 'Mexico', center: [19.4326, -99.1332], box: { south: 19.2, west: -99.4, north: 19.7, east: -98.9 } },
      { name: 'Guadalajara', country: 'Mexico', center: [20.6597, -103.3496], box: { south: 20.5, west: -103.6, north: 20.8, east: -103.1 } },
      { name: 'Monterrey', country: 'Mexico', center: [25.6866, -100.3161], box: { south: 25.5, west: -100.6, north: 25.9, east: -100.1 } },
      { name: 'Puebla', country: 'Mexico', center: [19.0414, -98.2063], box: { south: 18.9, west: -98.4, north: 19.2, east: -98.0 } },
      { name: 'Cancún', country: 'Mexico', center: [21.1619, -86.8515], box: { south: 21.0, west: -87.0, north: 21.3, east: -86.7 } },
    ],
  },
];

/** Flat list of all cities across all countries. */
export const STATIC_CITIES: StaticCity[] = STATIC_COUNTRIES.flatMap((c) => c.cities);

/**
 * Find a country by name (case-insensitive).
 */
export function findCountry(name: string): StaticCountry | undefined {
  return STATIC_COUNTRIES.find((c) => c.name.toLowerCase() === name.toLowerCase());
}

/**
 * Find a city by name within a country (or any country if country is null).
 */
export function findCity(
  cityName: string,
  countryName: string | null,
): StaticCity | undefined {
  if (countryName) {
    const country = findCountry(countryName);
    return country?.cities.find((c) => c.name.toLowerCase() === cityName.toLowerCase());
  }
  return STATIC_CITIES.find((c) => c.name.toLowerCase() === cityName.toLowerCase());
}

/**
 * Convert a StaticCountry to a GeoBox.
 */
export function countryBox(c: StaticCountry): GeoBox {
  return c.box;
}

/**
 * Convert a StaticCity to a GeoBox.
 */
export function cityBox(c: StaticCity): GeoBox {
  return c.box;
}
