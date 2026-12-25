/* -------------------------------------------------------------------------- */
/* Static location data — Country → City explorer                             */
/* -------------------------------------------------------------------------- */

import type { GeoBox } from './api';

/* Approximate bounding boxes and center points so the map can fly to any
 * location even when there are no leads there yet. Coordinates are in
 * [south, west, north, east] order. All countries and cities are sorted
 * alphabetically; more can be added over time without touching the database. */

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

/** Alphabetically sorted country → city data. */
export const STATIC_COUNTRIES: StaticCountry[] = [
  {
    name: 'Argentina',
    code: 'AR',
    center: [-38.4161, -63.6167],
    box: { south: -55.0, west: -73.5, north: -21.8, east: -53.6 },
    cities: [
      { name: 'Buenos Aires', country: 'Argentina', center: [-34.6037, -58.3816], box: { south: -34.7, west: -58.5, north: -34.5, east: -58.3 } },
      { name: 'Córdoba', country: 'Argentina', center: [-31.4201, -64.1888], box: { south: -31.5, west: -64.3, north: -31.3, east: -64.1 } },
      { name: 'Rosario', country: 'Argentina', center: [-32.9468, -60.6393], box: { south: -33.0, west: -60.8, north: -32.9, east: -60.5 } },
      { name: 'Mendoza', country: 'Argentina', center: [-32.8895, -68.8458], box: { south: -32.9, west: -68.9, north: -32.8, east: -68.7 } },
    ],
  },
  {
    name: 'Australia',
    code: 'AU',
    center: [-25.2744, 133.7751],
    box: { south: -44.0, west: 112.0, north: -10.0, east: 155.0 },
    cities: [
      { name: 'Adelaide', country: 'Australia', center: [-34.9285, 138.6007], box: { south: -35.1, west: 138.4, north: -34.8, east: 138.8 } },
      { name: 'Brisbane', country: 'Australia', center: [-27.4698, 153.0251], box: { south: -27.6, west: 152.8, north: -27.3, east: 153.2 } },
      { name: 'Melbourne', country: 'Australia', center: [-37.8136, 144.9631], box: { south: -38.0, west: 144.7, north: -37.6, east: 145.2 } },
      { name: 'Perth', country: 'Australia', center: [-31.9505, 115.8605], box: { south: -32.1, west: 115.6, north: -31.8, east: 116.1 } },
      { name: 'Sydney', country: 'Australia', center: [-33.8688, 151.2093], box: { south: -34.0, west: 151.0, north: -33.7, east: 151.4 } },
    ],
  },
  {
    name: 'Bangladesh',
    code: 'BD',
    center: [23.6850, 90.3563],
    box: { south: 20.0, west: 88.0, north: 27.0, east: 93.0 },
    cities: [
      { name: 'Chittagong', country: 'Bangladesh', center: [22.3569, 91.7832], box: { south: 22.3, west: 91.7, north: 22.4, east: 91.8 } },
      { name: 'Dhaka', country: 'Bangladesh', center: [23.8103, 90.4125], box: { south: 23.7, west: 90.3, north: 23.9, east: 90.5 } },
      { name: 'Khulna', country: 'Bangladesh', center: [22.8456, 89.5403], box: { south: 22.8, west: 89.5, north: 22.9, east: 89.6 } },
      { name: 'Rajshahi', country: 'Bangladesh', center: [24.3745, 88.6042], box: { south: 24.3, west: 88.5, north: 24.4, east: 88.7 } },
    ],
  },
  {
    name: 'Belgium',
    code: 'BE',
    center: [50.5039, 4.4699],
    box: { south: 49.5, west: 2.5, north: 51.5, east: 6.0 },
    cities: [
      { name: 'Antwerp', country: 'Belgium', center: [51.2194, 4.4025], box: { south: 51.1, west: 4.3, north: 51.3, east: 4.5 } },
      { name: 'Brussels', country: 'Belgium', center: [50.8503, 4.3517], box: { south: 50.8, west: 4.3, north: 50.9, east: 4.4 } },
      { name: 'Ghent', country: 'Belgium', center: [51.0543, 3.7174], box: { south: 51.0, west: 3.6, north: 51.1, east: 3.8 } },
      { name: 'Liege', country: 'Belgium', center: [50.6326, 5.5797], box: { south: 50.6, west: 5.5, north: 50.7, east: 5.7 } },
    ],
  },
  {
    name: 'Brazil',
    code: 'BR',
    center: [-14.2350, -51.9253],
    box: { south: -34.0, west: -74.0, north: 6.0, east: -34.0 },
    cities: [
      { name: 'Brasília', country: 'Brazil', center: [-15.7942, -47.8822], box: { south: -16.0, west: -48.1, north: -15.6, east: -47.7 } },
      { name: 'Fortaleza', country: 'Brazil', center: [-3.7172, -38.5433], box: { south: -3.9, west: -38.7, north: -3.5, east: -38.3 } },
      { name: 'Rio de Janeiro', country: 'Brazil', center: [-22.9068, -43.1729], box: { south: -23.1, west: -43.4, north: -22.7, east: -43.0 } },
      { name: 'Salvador', country: 'Brazil', center: [-12.9714, -38.5014], box: { south: -13.1, west: -38.7, north: -12.8, east: -38.3 } },
      { name: 'São Paulo', country: 'Brazil', center: [-23.5505, -46.6333], box: { south: -23.7, west: -46.9, north: -23.4, east: -46.4 } },
    ],
  },
  {
    name: 'Canada',
    code: 'CA',
    center: [56.1304, -106.3468],
    box: { south: 41.0, west: -141.0, north: 70.0, east: -52.0 },
    cities: [
      { name: 'Calgary', country: 'Canada', center: [51.0447, -114.0719], box: { south: 50.9, west: -114.3, north: 51.2, east: -113.8 } },
      { name: 'Montreal', country: 'Canada', center: [45.5017, -73.5673], box: { south: 45.3, west: -73.8, north: 45.7, east: -73.4 } },
      { name: 'Ottawa', country: 'Canada', center: [45.4215, -75.6972], box: { south: 45.2, west: -75.9, north: 45.6, east: -75.5 } },
      { name: 'Toronto', country: 'Canada', center: [43.6532, -79.3832], box: { south: 43.5, west: -79.6, north: 43.8, east: -79.2 } },
      { name: 'Vancouver', country: 'Canada', center: [49.2827, -123.1207], box: { south: 49.1, west: -123.3, north: 49.4, east: -122.9 } },
    ],
  },
  {
    name: 'Chile',
    code: 'CL',
    center: [-35.6751, -71.5430],
    box: { south: -56.0, west: -76.0, north: -17.0, east: -66.0 },
    cities: [
      { name: 'Concepción', country: 'Chile', center: [-36.8201, -73.0444], box: { south: -36.9, west: -73.1, north: -36.7, east: -72.9 } },
      { name: 'Santiago', country: 'Chile', center: [-33.4489, -70.6693], box: { south: -33.5, west: -70.8, north: -33.4, east: -70.5 } },
      { name: 'Valparaíso', country: 'Chile', center: [-33.0472, -71.6127], box: { south: -33.1, west: -71.7, north: -33.0, east: -71.5 } },
    ],
  },
  {
    name: 'Colombia',
    code: 'CO',
    center: [4.5709, -74.2973],
    box: { south: -5.0, west: -80.0, north: 13.0, east: -66.0 },
    cities: [
      { name: 'Bogotá', country: 'Colombia', center: [4.7110, -74.0721], box: { south: 4.6, west: -74.2, north: 4.8, east: -74.0 } },
      { name: 'Cali', country: 'Colombia', center: [3.4516, -76.5320], box: { south: 3.4, west: -76.6, north: 3.5, east: -76.4 } },
      { name: 'Medellín', country: 'Colombia', center: [6.2442, -75.5812], box: { south: 6.2, west: -75.7, north: 6.3, east: -75.4 } },
    ],
  },
  {
    name: 'Czech Republic',
    code: 'CZ',
    center: [49.8175, 15.4730],
    box: { south: 48.5, west: 12.0, north: 51.0, east: 19.0 },
    cities: [
      { name: 'Brno', country: 'Czech Republic', center: [49.1951, 16.6068], box: { south: 49.1, west: 16.5, north: 49.2, east: 16.7 } },
      { name: 'Ostrava', country: 'Czech Republic', center: [49.8209, 18.2625], box: { south: 49.8, west: 18.2, north: 49.9, east: 18.4 } },
      { name: 'Prague', country: 'Czech Republic', center: [50.0755, 14.4378], box: { south: 50.0, west: 14.3, north: 50.1, east: 14.5 } },
    ],
  },
  {
    name: 'Denmark',
    code: 'DK',
    center: [56.2639, 9.5018],
    box: { south: 54.5, west: 8.0, north: 58.0, east: 13.0 },
    cities: [
      { name: 'Aarhus', country: 'Denmark', center: [56.1629, 10.2039], box: { south: 56.1, west: 10.1, north: 56.2, east: 10.3 } },
      { name: 'Copenhagen', country: 'Denmark', center: [55.6761, 12.5683], box: { south: 55.6, west: 12.4, north: 55.7, east: 12.7 } },
      { name: 'Odense', country: 'Denmark', center: [55.3960, 10.3878], box: { south: 55.3, west: 10.3, north: 55.4, east: 10.4 } },
    ],
  },
  {
    name: 'Egypt',
    code: 'EG',
    center: [26.8206, 30.8025],
    box: { south: 21.0, west: 24.0, north: 32.0, east: 37.0 },
    cities: [
      { name: 'Alexandria', country: 'Egypt', center: [31.2001, 29.9187], box: { south: 31.0, west: 29.7, north: 31.4, east: 30.1 } },
      { name: 'Aswan', country: 'Egypt', center: [24.0889, 32.8998], box: { south: 23.9, west: 32.7, north: 24.3, east: 33.1 } },
      { name: 'Cairo', country: 'Egypt', center: [30.0444, 31.2357], box: { south: 29.9, west: 31.0, north: 30.2, east: 31.5 } },
      { name: 'Giza', country: 'Egypt', center: [30.0131, 31.2089], box: { south: 29.9, west: 31.0, north: 30.2, east: 31.4 } },
      { name: 'Luxor', country: 'Egypt', center: [25.6872, 32.6396], box: { south: 25.5, west: 32.4, north: 25.8, east: 32.8 } },
    ],
  },
  {
    name: 'Finland',
    code: 'FI',
    center: [61.9241, 25.7482],
    box: { south: 59.0, west: 20.0, north: 70.0, east: 32.0 },
    cities: [
      { name: 'Helsinki', country: 'Finland', center: [60.1699, 24.9384], box: { south: 60.1, west: 24.8, north: 60.2, east: 25.1 } },
      { name: 'Tampere', country: 'Finland', center: [61.4991, 23.7871], box: { south: 61.4, west: 23.7, north: 61.5, east: 23.9 } },
      { name: 'Turku', country: 'Finland', center: [60.4518, 22.2666], box: { south: 60.4, west: 22.2, north: 60.5, east: 22.3 } },
    ],
  },
  {
    name: 'France',
    code: 'FR',
    center: [46.2276, 2.2137],
    box: { south: 41.0, west: -5.0, north: 51.5, east: 10.0 },
    cities: [
      { name: 'Lyon', country: 'France', center: [45.7640, 4.8357], box: { south: 45.6, west: 4.7, north: 45.9, east: 5.0 } },
      { name: 'Marseille', country: 'France', center: [43.2965, 5.3698], box: { south: 43.1, west: 5.2, north: 43.4, east: 5.5 } },
      { name: 'Nice', country: 'France', center: [43.7102, 7.2620], box: { south: 43.6, west: 7.1, north: 43.8, east: 7.4 } },
      { name: 'Paris', country: 'France', center: [48.8566, 2.3522], box: { south: 48.7, west: 2.1, north: 49.0, east: 2.5 } },
      { name: 'Toulouse', country: 'France', center: [43.6047, 1.4442], box: { south: 43.5, west: 1.3, north: 43.7, east: 1.6 } },
    ],
  },
  {
    name: 'Germany',
    code: 'DE',
    center: [51.1657, 10.4515],
    box: { south: 47.0, west: 5.0, north: 55.0, east: 16.0 },
    cities: [
      { name: 'Berlin', country: 'Germany', center: [52.5200, 13.4050], box: { south: 52.3, west: 13.2, north: 52.7, east: 13.7 } },
      { name: 'Cologne', country: 'Germany', center: [50.9375, 6.9603], box: { south: 50.8, west: 6.8, north: 51.0, east: 7.1 } },
      { name: 'Frankfurt', country: 'Germany', center: [50.1109, 8.6821], box: { south: 50.0, west: 8.5, north: 50.2, east: 8.8 } },
      { name: 'Hamburg', country: 'Germany', center: [53.5511, 9.9937], box: { south: 53.4, west: 9.8, north: 53.7, east: 10.2 } },
      { name: 'Munich', country: 'Germany', center: [48.1351, 11.5820], box: { south: 48.0, west: 11.4, north: 48.3, east: 11.8 } },
    ],
  },
  {
    name: 'Greece',
    code: 'GR',
    center: [39.0742, 21.8243],
    box: { south: 34.0, west: 19.0, north: 42.0, east: 30.0 },
    cities: [
      { name: 'Athens', country: 'Greece', center: [37.9838, 23.7275], box: { south: 37.9, west: 23.6, north: 38.1, east: 23.8 } },
      { name: 'Patras', country: 'Greece', center: [38.2468, 21.7347], box: { south: 38.2, west: 21.6, north: 38.3, east: 21.8 } },
      { name: 'Thessaloniki', country: 'Greece', center: [40.6401, 22.9344], box: { south: 40.6, west: 22.8, north: 40.7, east: 23.0 } },
    ],
  },
  {
    name: 'Hungary',
    code: 'HU',
    center: [47.1625, 19.5033],
    box: { south: 45.0, west: 16.0, north: 49.0, east: 23.0 },
    cities: [
      { name: 'Budapest', country: 'Hungary', center: [47.4979, 19.0402], box: { south: 47.4, west: 18.9, north: 47.6, east: 19.2 } },
      { name: 'Debrecen', country: 'Hungary', center: [47.5316, 21.6273], box: { south: 47.5, west: 21.5, north: 47.6, east: 21.7 } },
      { name: 'Szeged', country: 'Hungary', center: [46.2530, 20.1506], box: { south: 46.2, west: 20.0, north: 46.3, east: 20.2 } },
    ],
  },
  {
    name: 'India',
    code: 'IN',
    center: [20.5937, 78.9629],
    box: { south: 8.0, west: 68.0, north: 37.0, east: 98.0 },
    cities: [
      { name: 'Ahmedabad', country: 'India', center: [23.0225, 72.5714], box: { south: 22.9, west: 72.4, north: 23.1, east: 72.7 } },
      { name: 'Bangalore', country: 'India', center: [12.9716, 77.5946], box: { south: 12.8, west: 77.4, north: 13.1, east: 77.8 } },
      { name: 'Chennai', country: 'India', center: [13.0827, 80.2707], box: { south: 12.9, west: 80.0, north: 13.3, east: 80.5 } },
      { name: 'Delhi', country: 'India', center: [28.6139, 77.2090], box: { south: 28.4, west: 76.9, north: 28.9, east: 77.5 } },
      { name: 'Hyderabad', country: 'India', center: [17.3850, 78.4867], box: { south: 17.2, west: 78.3, north: 17.6, east: 78.7 } },
      { name: 'Jaipur', country: 'India', center: [26.9124, 75.7873], box: { south: 26.8, west: 75.6, north: 27.0, east: 75.9 } },
      { name: 'Kolkata', country: 'India', center: [22.5726, 88.3639], box: { south: 22.4, west: 88.1, north: 22.8, east: 88.6 } },
      { name: 'Lucknow', country: 'India', center: [26.8467, 80.9462], box: { south: 26.7, west: 80.7, north: 27.0, east: 81.1 } },
      { name: 'Mumbai', country: 'India', center: [19.0760, 72.8777], box: { south: 18.8, west: 72.7, north: 19.3, east: 73.0 } },
      { name: 'Pune', country: 'India', center: [18.5204, 73.8567], box: { south: 18.4, west: 73.7, north: 18.7, east: 74.0 } },
    ],
  },
  {
    name: 'Indonesia',
    code: 'ID',
    center: [-0.7893, 113.9213],
    box: { south: -11.0, west: 95.0, north: 7.0, east: 141.0 },
    cities: [
      { name: 'Jakarta', country: 'Indonesia', center: [-6.2088, 106.8456], box: { south: -6.3, west: 106.7, north: -6.1, east: 107.0 } },
      { name: 'Medan', country: 'Indonesia', center: [3.5952, 98.6722], box: { south: 3.5, west: 98.6, north: 3.6, east: 98.8 } },
      { name: 'Surabaya', country: 'Indonesia', center: [-7.2575, 112.7521], box: { south: -7.3, west: 112.6, north: -7.2, east: 112.9 } },
    ],
  },
  {
    name: 'Ireland',
    code: 'IE',
    center: [53.4129, -8.2439],
    box: { south: 51.0, west: -11.0, north: 56.0, east: -5.0 },
    cities: [
      { name: 'Cork', country: 'Ireland', center: [51.8985, -8.4756], box: { south: 51.8, west: -8.6, north: 52.0, east: -8.3 } },
      { name: 'Dublin', country: 'Ireland', center: [53.3498, -6.2603], box: { south: 53.3, west: -6.3, north: 53.4, east: -6.1 } },
      { name: 'Galway', country: 'Ireland', center: [53.2707, -9.0568], box: { south: 53.2, west: -9.1, north: 53.3, east: -8.9 } },
    ],
  },
  {
    name: 'Israel',
    code: 'IL',
    center: [31.0461, 34.8516],
    box: { south: 29.0, west: 33.0, north: 34.0, east: 36.0 },
    cities: [
      { name: 'Haifa', country: 'Israel', center: [32.7940, 34.9896], box: { south: 32.7, west: 34.9, north: 32.9, east: 35.1 } },
      { name: 'Jerusalem', country: 'Israel', center: [31.7683, 35.2137], box: { south: 31.7, west: 35.1, north: 31.8, east: 35.3 } },
      { name: 'Tel Aviv', country: 'Israel', center: [32.0853, 34.7818], box: { south: 32.0, west: 34.7, north: 32.1, east: 34.9 } },
    ],
  },
  {
    name: 'Italy',
    code: 'IT',
    center: [41.8719, 12.5674],
    box: { south: 35.0, west: 6.0, north: 47.0, east: 19.0 },
    cities: [
      { name: 'Florence', country: 'Italy', center: [43.7696, 11.2558], box: { south: 43.7, west: 11.1, north: 43.8, east: 11.4 } },
      { name: 'Milan', country: 'Italy', center: [45.4642, 9.1900], box: { south: 45.4, west: 9.1, north: 45.5, east: 9.3 } },
      { name: 'Naples', country: 'Italy', center: [40.8518, 14.2681], box: { south: 40.8, west: 14.2, north: 40.9, east: 14.4 } },
      { name: 'Rome', country: 'Italy', center: [41.9028, 12.4964], box: { south: 41.8, west: 12.4, north: 42.0, east: 12.6 } },
      { name: 'Turin', country: 'Italy', center: [45.0698, 7.6872], box: { south: 45.0, west: 7.6, north: 45.1, east: 7.8 } },
      { name: 'Venice', country: 'Italy', center: [45.4408, 12.3155], box: { south: 45.4, west: 12.2, north: 45.5, east: 12.4 } },
    ],
  },
  {
    name: 'Japan',
    code: 'JP',
    center: [36.2048, 138.2529],
    box: { south: 30.0, west: 128.0, north: 46.0, east: 147.0 },
    cities: [
      { name: 'Kyoto', country: 'Japan', center: [35.0116, 135.7681], box: { south: 34.9, west: 135.6, north: 35.1, east: 135.9 } },
      { name: 'Nagoya', country: 'Japan', center: [35.1815, 136.9066], box: { south: 35.0, west: 136.7, north: 35.3, east: 137.1 } },
      { name: 'Osaka', country: 'Japan', center: [34.6937, 135.5023], box: { south: 34.5, west: 135.3, north: 34.8, east: 135.7 } },
      { name: 'Tokyo', country: 'Japan', center: [35.6762, 139.6503], box: { south: 35.5, west: 139.4, north: 35.9, east: 139.9 } },
      { name: 'Yokohama', country: 'Japan', center: [35.4437, 139.6380], box: { south: 35.3, west: 139.4, north: 35.6, east: 139.8 } },
    ],
  },
  {
    name: 'Malaysia',
    code: 'MY',
    center: [4.2105, 101.9758],
    box: { south: 1.0, west: 99.0, north: 7.0, east: 120.0 },
    cities: [
      { name: 'George Town', country: 'Malaysia', center: [5.4164, 100.3268], box: { south: 5.4, west: 100.2, north: 5.5, east: 100.4 } },
      { name: 'Johor Bahru', country: 'Malaysia', center: [1.4927, 103.7414], box: { south: 1.4, west: 103.6, north: 1.6, east: 103.8 } },
      { name: 'Kuala Lumpur', country: 'Malaysia', center: [3.1390, 101.6869], box: { south: 3.1, west: 101.6, north: 3.2, east: 101.8 } },
    ],
  },
  {
    name: 'Mexico',
    code: 'MX',
    center: [23.6345, -102.5528],
    box: { south: 14.0, west: -118.0, north: 33.0, east: -86.0 },
    cities: [
      { name: 'Cancún', country: 'Mexico', center: [21.1619, -86.8515], box: { south: 21.0, west: -87.0, north: 21.3, east: -86.7 } },
      { name: 'Guadalajara', country: 'Mexico', center: [20.6597, -103.3496], box: { south: 20.5, west: -103.6, north: 20.8, east: -103.1 } },
      { name: 'Mexico City', country: 'Mexico', center: [19.4326, -99.1332], box: { south: 19.2, west: -99.4, north: 19.7, east: -98.9 } },
      { name: 'Monterrey', country: 'Mexico', center: [25.6866, -100.3161], box: { south: 25.5, west: -100.6, north: 25.9, east: -100.1 } },
      { name: 'Puebla', country: 'Mexico', center: [19.0414, -98.2063], box: { south: 18.9, west: -98.4, north: 19.2, east: -98.0 } },
    ],
  },
  {
    name: 'Netherlands',
    code: 'NL',
    center: [52.1326, 5.2913],
    box: { south: 50.0, west: 3.0, north: 54.0, east: 8.0 },
    cities: [
      { name: 'Amsterdam', country: 'Netherlands', center: [52.3676, 4.9041], box: { south: 52.3, west: 4.8, north: 52.4, east: 5.0 } },
      { name: 'Rotterdam', country: 'Netherlands', center: [51.9244, 4.4777], box: { south: 51.8, west: 4.4, north: 52.0, east: 4.6 } },
      { name: 'The Hague', country: 'Netherlands', center: [52.0705, 4.3007], box: { south: 52.0, west: 4.2, north: 52.1, east: 4.4 } },
      { name: 'Utrecht', country: 'Netherlands', center: [52.0907, 5.1214], box: { south: 52.0, west: 5.0, north: 52.1, east: 5.2 } },
    ],
  },
  {
    name: 'New Zealand',
    code: 'NZ',
    center: [-40.9006, 174.8860],
    box: { south: -48.0, west: 166.0, north: -34.0, east: 179.0 },
    cities: [
      { name: 'Auckland', country: 'New Zealand', center: [-36.8485, 174.7633], box: { south: -36.9, west: 174.6, north: -36.8, east: 174.9 } },
      { name: 'Christchurch', country: 'New Zealand', center: [-43.5321, 172.6362], box: { south: -43.6, west: 172.5, north: -43.4, east: 172.8 } },
      { name: 'Wellington', country: 'New Zealand', center: [-41.2865, 174.7762], box: { south: -41.3, west: 174.6, north: -41.2, east: 174.9 } },
    ],
  },
  {
    name: 'Norway',
    code: 'NO',
    center: [60.4720, 8.4689],
    box: { south: 57.0, west: 4.0, north: 71.0, east: 32.0 },
    cities: [
      { name: 'Bergen', country: 'Norway', center: [60.3913, 5.3221], box: { south: 60.3, west: 5.2, north: 60.4, east: 5.4 } },
      { name: 'Oslo', country: 'Norway', center: [59.9139, 10.7522], box: { south: 59.9, west: 10.6, north: 60.0, east: 10.9 } },
      { name: 'Trondheim', country: 'Norway', center: [63.4305, 10.3951], box: { south: 63.3, west: 10.3, north: 63.4, east: 10.5 } },
    ],
  },
  {
    name: 'Pakistan',
    code: 'PK',
    center: [30.3753, 69.3451],
    box: { south: 23.5, west: 60.5, north: 37.0, east: 78.0 },
    cities: [
      { name: 'Faisalabad', country: 'Pakistan', center: [31.4187, 73.0791], box: { south: 31.3, west: 72.9, north: 31.6, east: 73.2 } },
      { name: 'Gujranwala', country: 'Pakistan', center: [32.1567, 74.1862], box: { south: 32.0, west: 74.0, north: 32.3, east: 74.4 } },
      { name: 'Hyderabad', country: 'Pakistan', center: [25.3960, 68.3710], box: { south: 25.2, west: 68.2, north: 25.6, east: 68.5 } },
      { name: 'Islamabad', country: 'Pakistan', center: [33.6844, 73.0479], box: { south: 33.5, west: 72.8, north: 33.9, east: 73.3 } },
      { name: 'Karachi', country: 'Pakistan', center: [24.8607, 67.0011], box: { south: 24.7, west: 66.8, north: 25.1, east: 67.2 } },
      { name: 'Lahore', country: 'Pakistan', center: [31.5497, 74.3436], box: { south: 31.4, west: 74.1, north: 31.7, east: 74.6 } },
      { name: 'Multan', country: 'Pakistan', center: [30.1575, 71.5249], box: { south: 30.0, west: 71.3, north: 30.3, east: 71.7 } },
      { name: 'Peshawar', country: 'Pakistan', center: [34.0151, 71.5249], box: { south: 33.9, west: 71.3, north: 34.2, east: 71.7 } },
      { name: 'Quetta', country: 'Pakistan', center: [30.1798, 66.9750], box: { south: 30.0, west: 66.8, north: 30.4, east: 67.2 } },
      { name: 'Rawalpindi', country: 'Pakistan', center: [33.5651, 73.0168], box: { south: 33.4, west: 72.8, north: 33.7, east: 73.2 } },
    ],
  },
  {
    name: 'Philippines',
    code: 'PH',
    center: [12.8797, 121.7740],
    box: { south: 4.0, west: 116.0, north: 20.0, east: 127.0 },
    cities: [
      { name: 'Cebu City', country: 'Philippines', center: [10.3157, 123.9887], box: { south: 10.2, west: 123.8, north: 10.4, east: 124.0 } },
      { name: 'Davao City', country: 'Philippines', center: [7.0731, 125.6128], box: { south: 7.0, west: 125.5, north: 7.2, east: 125.7 } },
      { name: 'Manila', country: 'Philippines', center: [14.5995, 120.9842], box: { south: 14.5, west: 120.8, north: 14.6, east: 121.1 } },
      { name: 'Quezon City', country: 'Philippines', center: [14.6760, 121.0437], box: { south: 14.6, west: 120.9, north: 14.7, east: 121.1 } },
    ],
  },
  {
    name: 'Poland',
    code: 'PL',
    center: [51.9194, 19.1451],
    box: { south: 49.0, west: 14.0, north: 55.0, east: 25.0 },
    cities: [
      { name: 'Gdańsk', country: 'Poland', center: [54.3520, 18.6466], box: { south: 54.3, west: 18.5, north: 54.4, east: 18.7 } },
      { name: 'Kraków', country: 'Poland', center: [50.0647, 19.9450], box: { south: 50.0, west: 19.8, north: 50.1, east: 20.0 } },
      { name: 'Warsaw', country: 'Poland', center: [52.2297, 21.0122], box: { south: 52.2, west: 20.9, north: 52.3, east: 21.1 } },
      { name: 'Wrocław', country: 'Poland', center: [51.1079, 17.0385], box: { south: 51.0, west: 16.9, north: 51.2, east: 17.1 } },
    ],
  },
  {
    name: 'Portugal',
    code: 'PT',
    center: [39.3999, -8.2245],
    box: { south: 36.0, west: -10.0, north: 43.0, east: -6.0 },
    cities: [
      { name: 'Coimbra', country: 'Portugal', center: [40.2033, -8.4103], box: { south: 40.1, west: -8.5, north: 40.3, east: -8.3 } },
      { name: 'Lisbon', country: 'Portugal', center: [38.7223, -9.1893], box: { south: 38.7, west: -9.3, north: 38.8, east: -9.0 } },
      { name: 'Porto', country: 'Portugal', center: [41.1496, -8.6109], box: { south: 41.1, west: -8.7, north: 41.2, east: -8.5 } },
    ],
  },
  {
    name: 'Romania',
    code: 'RO',
    center: [45.9432, 24.9608],
    box: { south: 43.0, west: 20.0, north: 49.0, east: 30.0 },
    cities: [
      { name: 'Bucharest', country: 'Romania', center: [44.4268, 26.1025], box: { south: 44.3, west: 26.0, north: 44.5, east: 26.2 } },
      { name: 'Cluj-Napoca', country: 'Romania', center: [46.7712, 23.6236], box: { south: 46.7, west: 23.5, north: 46.8, east: 23.7 } },
      { name: 'Timișoara', country: 'Romania', center: [45.7489, 21.2087], box: { south: 45.7, west: 21.1, north: 45.8, east: 21.3 } },
    ],
  },
  {
    name: 'Russia',
    code: 'RU',
    center: [61.5240, 105.3188],
    box: { south: 41.0, west: 19.0, north: 82.0, east: 190.0 },
    cities: [
      { name: 'Moscow', country: 'Russia', center: [55.7558, 37.6173], box: { south: 55.7, west: 37.5, north: 55.8, east: 37.7 } },
      { name: 'Saint Petersburg', country: 'Russia', center: [59.9390, 30.3156], box: { south: 59.9, west: 30.2, north: 60.0, east: 30.4 } },
      { name: 'Novosibirsk', country: 'Russia', center: [55.0302, 82.9204], box: { south: 55.0, west: 82.8, north: 55.1, east: 83.0 } },
    ],
  },
  {
    name: 'Saudi Arabia',
    code: 'SA',
    center: [23.8859, 45.0792],
    box: { south: 16.0, west: 34.0, north: 32.0, east: 56.0 },
    cities: [
      { name: 'Dammam', country: 'Saudi Arabia', center: [26.4357, 50.1034], box: { south: 26.3, west: 49.9, north: 26.6, east: 50.3 } },
      { name: 'Jeddah', country: 'Saudi Arabia', center: [21.4858, 39.1925], box: { south: 21.3, west: 39.0, north: 21.7, east: 39.4 } },
      { name: 'Mecca', country: 'Saudi Arabia', center: [21.4225, 39.8262], box: { south: 21.3, west: 39.7, north: 21.6, east: 39.9 } },
      { name: 'Medina', country: 'Saudi Arabia', center: [24.5247, 39.5692], box: { south: 24.4, west: 39.4, north: 24.7, east: 39.8 } },
      { name: 'Riyadh', country: 'Saudi Arabia', center: [24.7136, 46.6753], box: { south: 24.5, west: 46.4, north: 24.9, east: 47.0 } },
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
    name: 'South Africa',
    code: 'ZA',
    center: [-30.5595, 22.9375],
    box: { south: -35.0, west: 16.0, north: -22.0, east: 33.0 },
    cities: [
      { name: 'Cape Town', country: 'South Africa', center: [-33.9249, 18.4241], box: { south: -34.1, west: 18.2, north: -33.7, east: 18.6 } },
      { name: 'Durban', country: 'South Africa', center: [-29.8587, 31.0218], box: { south: -30.0, west: 30.8, north: -29.7, east: 31.2 } },
      { name: 'Johannesburg', country: 'South Africa', center: [-26.2041, 28.0473], box: { south: -26.4, west: 27.8, north: -26.0, east: 28.3 } },
      { name: 'Pretoria', country: 'South Africa', center: [-25.7479, 28.1882], box: { south: -25.9, west: 28.0, north: -25.6, east: 28.4 } },
      { name: 'Port Elizabeth', country: 'South Africa', center: [-33.9608, 25.6022], box: { south: -34.1, west: 25.4, north: -33.8, east: 25.8 } },
    ],
  },
  {
    name: 'South Korea',
    code: 'KR',
    center: [35.9078, 127.7669],
    box: { south: 33.0, west: 124.0, north: 39.0, east: 132.0 },
    cities: [
      { name: 'Busan', country: 'South Korea', center: [35.1796, 129.0756], box: { south: 35.1, west: 128.9, north: 35.2, east: 129.2 } },
      { name: 'Incheon', country: 'South Korea', center: [37.4563, 126.7052], box: { south: 37.4, west: 126.6, north: 37.5, east: 126.8 } },
      { name: 'Seoul', country: 'South Korea', center: [37.5665, 126.9780], box: { south: 37.5, west: 126.8, north: 37.6, east: 127.1 } },
    ],
  },
  {
    name: 'Spain',
    code: 'ES',
    center: [40.4637, -3.7492],
    box: { south: 35.0, west: -10.0, north: 44.0, east: 5.0 },
    cities: [
      { name: 'Barcelona', country: 'Spain', center: [41.3851, 2.1734], box: { south: 41.3, west: 2.1, north: 41.4, east: 2.2 } },
      { name: 'Madrid', country: 'Spain', center: [40.4168, -3.7038], box: { south: 40.3, west: -3.8, north: 40.5, east: -3.6 } },
      { name: 'Seville', country: 'Spain', center: [37.3891, -5.9845], box: { south: 37.3, west: -6.1, north: 37.4, east: -5.8 } },
      { name: 'Valencia', country: 'Spain', center: [39.4699, -0.3763], box: { south: 39.4, west: -0.5, north: 39.5, east: -0.3 } },
    ],
  },
  {
    name: 'Sweden',
    code: 'SE',
    center: [60.1282, 18.6435],
    box: { south: 55.0, west: 10.0, north: 70.0, east: 25.0 },
    cities: [
      { name: 'Gothenburg', country: 'Sweden', center: [57.7089, 11.9746], box: { south: 57.6, west: 11.8, north: 57.8, east: 12.1 } },
      { name: 'Malmö', country: 'Sweden', center: [55.6050, 13.0038], box: { south: 55.5, west: 12.9, north: 55.7, east: 13.1 } },
      { name: 'Stockholm', country: 'Sweden', center: [59.3293, 18.0686], box: { south: 59.2, west: 17.9, north: 59.4, east: 18.2 } },
    ],
  },
  {
    name: 'Switzerland',
    code: 'CH',
    center: [46.8182, 8.2275],
    box: { south: 45.0, west: 5.0, north: 48.0, east: 11.0 },
    cities: [
      { name: 'Geneva', country: 'Switzerland', center: [46.2044, 6.1432], box: { south: 46.1, west: 6.0, north: 46.3, east: 6.2 } },
      { name: 'Zurich', country: 'Switzerland', center: [47.3769, 8.5417], box: { south: 47.3, west: 8.4, north: 47.4, east: 8.6 } },
      { name: 'Basel', country: 'Switzerland', center: [47.5596, 7.5886], box: { south: 47.5, west: 7.5, north: 47.6, east: 7.6 } },
    ],
  },
  {
    name: 'Thailand',
    code: 'TH',
    center: [15.8700, 100.9925],
    box: { south: 5.0, west: 97.0, north: 21.0, east: 106.0 },
    cities: [
      { name: 'Bangkok', country: 'Thailand', center: [13.7563, 100.5018], box: { south: 13.7, west: 100.4, north: 13.8, east: 100.6 } },
      { name: 'Chiang Mai', country: 'Thailand', center: [18.7883, 98.9853], box: { south: 18.7, west: 98.9, north: 18.9, east: 99.1 } },
      { name: 'Phuket', country: 'Thailand', center: [7.8804, 98.3923], box: { south: 7.8, west: 98.3, north: 7.9, east: 98.5 } },
    ],
  },
  {
    name: 'Turkey',
    code: 'TR',
    center: [38.9637, 35.2433],
    box: { south: 35.5, west: 25.5, north: 42.5, east: 45.0 },
    cities: [
      { name: 'Ankara', country: 'Turkey', center: [39.9334, 32.8597], box: { south: 39.7, west: 32.6, north: 40.1, east: 33.1 } },
      { name: 'Antalya', country: 'Turkey', center: [36.8969, 30.7133], box: { south: 36.7, west: 30.5, north: 37.1, east: 30.9 } },
      { name: 'Bursa', country: 'Turkey', center: [40.1826, 29.0611], box: { south: 40.0, west: 28.9, north: 40.4, east: 29.2 } },
      { name: 'Istanbul', country: 'Turkey', center: [41.0082, 28.9784], box: { south: 40.8, west: 28.7, north: 41.2, east: 29.2 } },
      { name: 'Izmir', country: 'Turkey', center: [38.4192, 27.1287], box: { south: 38.2, west: 26.9, north: 38.6, east: 27.4 } },
    ],
  },
  {
    name: 'Ukraine',
    code: 'UA',
    center: [48.3794, 31.1656],
    box: { south: 44.0, west: 22.0, north: 53.0, east: 41.0 },
    cities: [
      { name: 'Kharkiv', country: 'Ukraine', center: [49.9935, 36.2304], box: { south: 49.9, west: 36.1, north: 50.0, east: 36.3 } },
      { name: 'Kyiv', country: 'Ukraine', center: [50.4501, 30.5234], box: { south: 50.4, west: 30.4, north: 50.5, east: 30.6 } },
      { name: 'Lviv', country: 'Ukraine', center: [49.8397, 24.0297], box: { south: 49.8, west: 23.9, north: 49.9, east: 24.1 } },
      { name: 'Odesa', country: 'Ukraine', center: [46.4825, 30.7233], box: { south: 46.4, west: 30.6, north: 46.5, east: 30.8 } },
    ],
  },
  {
    name: 'United Arab Emirates',
    code: 'AE',
    center: [24.3, 54.4],
    box: { south: 22.5, west: 51.5, north: 26.2, east: 56.5 },
    cities: [
      { name: 'Abu Dhabi', country: 'United Arab Emirates', center: [24.4539, 54.3773], box: { south: 24.2, west: 54.1, north: 24.6, east: 54.7 } },
      { name: 'Al Ain', country: 'United Arab Emirates', center: [24.2070, 55.7447], box: { south: 24.1, west: 55.6, north: 24.4, east: 55.9 } },
      { name: 'Dubai', country: 'United Arab Emirates', center: [25.2048, 55.2708], box: { south: 25.0, west: 55.0, north: 25.4, east: 55.6 } },
      { name: 'Sharjah', country: 'United Arab Emirates', center: [25.3460, 55.4210], box: { south: 25.2, west: 55.2, north: 25.5, east: 55.6 } },
    ],
  },
  {
    name: 'United Kingdom',
    code: 'GB',
    center: [55.3781, -3.4360],
    box: { south: 49.0, west: -8.5, north: 61.0, east: 2.0 },
    cities: [
      { name: 'Birmingham', country: 'United Kingdom', center: [52.4862, -1.8904], box: { south: 52.3, west: -2.1, north: 52.6, east: -1.7 } },
      { name: 'Glasgow', country: 'United Kingdom', center: [55.8642, -4.2518], box: { south: 55.7, west: -4.5, north: 56.0, east: -4.0 } },
      { name: 'Liverpool', country: 'United Kingdom', center: [53.4084, -2.9916], box: { south: 53.2, west: -3.2, north: 53.6, east: -2.8 } },
      { name: 'London', country: 'United Kingdom', center: [51.5074, -0.1278], box: { south: 51.3, west: -0.4, north: 51.7, east: 0.2 } },
      { name: 'Manchester', country: 'United Kingdom', center: [53.4808, -2.2426], box: { south: 53.3, west: -2.4, north: 53.7, east: -2.1 } },
    ],
  },
  {
    name: 'United States',
    code: 'US',
    center: [37.0902, -95.7129],
    box: { south: 24.5, west: -125.0, north: 49.5, east: -66.0 },
    cities: [
      { name: 'Atlanta', country: 'United States', center: [33.7490, -84.3880], box: { south: 33.6, west: -84.5, north: 33.8, east: -84.2 } },
      { name: 'Austin', country: 'United States', center: [30.2672, -97.7431], box: { south: 30.1, west: -97.9, north: 30.4, east: -97.5 } },
      { name: 'Boston', country: 'United States', center: [42.3601, -71.0589], box: { south: 42.2, west: -71.2, north: 42.4, east: -70.9 } },
      { name: 'Charlotte', country: 'United States', center: [35.2271, -80.8431], box: { south: 35.1, west: -81.0, north: 35.3, east: -80.6 } },
      { name: 'Chicago', country: 'United States', center: [41.8781, -87.6298], box: { south: 41.7, west: -87.9, north: 42.1, east: -87.5 } },
      { name: 'Dallas', country: 'United States', center: [32.7767, -96.7970], box: { south: 32.6, west: -97.0, north: 33.0, east: -96.6 } },
      { name: 'Denver', country: 'United States', center: [39.7392, -104.9903], box: { south: 39.6, west: -105.1, north: 39.9, east: -104.8 } },
      { name: 'Detroit', country: 'United States', center: [42.3314, -83.0458], box: { south: 42.2, west: -83.2, north: 42.4, east: -82.9 } },
      { name: 'Fort Worth', country: 'United States', center: [32.7555, -97.3308], box: { south: 32.6, west: -97.5, north: 32.8, east: -97.1 } },
      { name: 'Houston', country: 'United States', center: [29.7604, -95.3698], box: { south: 29.5, west: -95.7, north: 30.0, east: -95.1 } },
      { name: 'Indianapolis', country: 'United States', center: [39.7684, -86.1581], box: { south: 39.6, west: -86.3, north: 39.9, east: -86.0 } },
      { name: 'Jacksonville', country: 'United States', center: [30.3322, -81.6557], box: { south: 30.2, west: -81.8, north: 30.4, east: -81.5 } },
      { name: 'Las Vegas', country: 'United States', center: [36.1699, -115.1398], box: { south: 36.0, west: -115.3, north: 36.2, east: -115.0 } },
      { name: 'Los Angeles', country: 'United States', center: [34.0522, -118.2437], box: { south: 33.8, west: -118.5, north: 34.3, east: -118.0 } },
      { name: 'Louisville', country: 'United States', center: [38.2527, -85.7585], box: { south: 38.1, west: -85.9, north: 38.3, east: -85.6 } },
      { name: 'Memphis', country: 'United States', center: [35.1495, -90.0490], box: { south: 35.0, west: -90.2, north: 35.2, east: -89.9 } },
      { name: 'Miami', country: 'United States', center: [25.7617, -80.1918], box: { south: 25.6, west: -80.3, north: 25.8, east: -80.0 } },
      { name: 'Minneapolis', country: 'United States', center: [44.9778, -93.2650], box: { south: 44.8, west: -93.4, north: 45.0, east: -93.1 } },
      { name: 'Nashville', country: 'United States', center: [36.1627, -86.7816], box: { south: 36.0, west: -86.9, north: 36.2, east: -86.6 } },
      { name: 'New Orleans', country: 'United States', center: [29.9511, -90.0715], box: { south: 29.8, west: -90.2, north: 30.0, east: -89.9 } },
      { name: 'New York', country: 'United States', center: [40.7128, -74.0060], box: { south: 40.5, west: -74.2, north: 40.9, east: -73.8 } },
      { name: 'Oklahoma City', country: 'United States', center: [35.4676, -97.5164], box: { south: 35.3, west: -97.7, north: 35.5, east: -97.3 } },
      { name: 'Philadelphia', country: 'United States', center: [39.9526, -75.1652], box: { south: 39.8, west: -75.4, north: 40.1, east: -74.9 } },
      { name: 'Phoenix', country: 'United States', center: [33.4484, -112.0740], box: { south: 33.2, west: -112.3, north: 33.7, east: -111.9 } },
      { name: 'Portland', country: 'United States', center: [45.5152, -122.6784], box: { south: 45.4, west: -122.8, north: 45.6, east: -122.5 } },
      { name: 'Raleigh', country: 'United States', center: [35.7796, -78.6382], box: { south: 35.6, west: -78.8, north: 35.9, east: -78.4 } },
      { name: 'Sacramento', country: 'United States', center: [38.5816, -121.4944], box: { south: 38.5, west: -121.6, north: 38.6, east: -121.3 } },
      { name: 'Salt Lake City', country: 'United States', center: [40.7608, -111.8910], box: { south: 40.6, west: -112.0, north: 40.8, east: -111.7 } },
      { name: 'San Antonio', country: 'United States', center: [29.4241, -98.4936], box: { south: 29.2, west: -98.8, north: 29.7, east: -98.2 } },
      { name: 'San Diego', country: 'United States', center: [32.7157, -117.1611], box: { south: 32.5, west: -117.4, north: 32.9, east: -116.9 } },
      { name: 'San Francisco', country: 'United States', center: [37.7749, -122.4194], box: { south: 37.6, west: -122.6, north: 37.9, east: -122.3 } },
      { name: 'San Jose', country: 'United States', center: [37.3382, -121.8863], box: { south: 37.2, west: -122.1, north: 37.5, east: -121.7 } },
      { name: 'Seattle', country: 'United States', center: [47.6062, -122.3321], box: { south: 47.5, west: -122.5, north: 47.7, east: -122.1 } },
      { name: 'Washington', country: 'United States', center: [38.9072, -77.0369], box: { south: 38.8, west: -77.2, north: 39.0, east: -76.9 } },
    ],
  },
  {
    name: 'Vietnam',
    code: 'VN',
    center: [14.0583, 108.2772],
    box: { south: 8.0, west: 102.0, north: 24.0, east: 110.0 },
    cities: [
      { name: 'Hanoi', country: 'Vietnam', center: [21.0285, 105.8542], box: { south: 20.9, west: 105.7, north: 21.1, east: 106.0 } },
      { name: 'Ho Chi Minh City', country: 'Vietnam', center: [10.8231, 106.6297], box: { south: 10.7, west: 106.5, north: 10.9, east: 106.7 } },
      { name: 'Da Nang', country: 'Vietnam', center: [16.0544, 108.2022], box: { south: 16.0, west: 108.1, north: 16.1, east: 108.3 } },
    ],
  },
];

/** Flat list of all cities across all countries, sorted alphabetically. */
export const STATIC_CITIES: StaticCity[] = STATIC_COUNTRIES
  .flatMap((c) => c.cities)
  .sort((a, b) => a.name.localeCompare(b.name));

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

/**
 * Index countries by their first letter for keyboard navigation.
 * Returns a Map of uppercase letter -> array of country names.
 */
export function countriesByFirstLetter(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const c of STATIC_COUNTRIES) {
    const letter = c.name.charAt(0).toUpperCase();
    if (!map.has(letter)) map.set(letter, []);
    map.get(letter)!.push(c.name);
  }
  return map;
}

/**
 * Index cities by their first letter for keyboard navigation.
 * Returns a Map of uppercase letter -> array of city names.
 */
export function citiesByFirstLetter(countryName: string | null): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const cities = countryName ? findCountry(countryName)?.cities ?? [] : STATIC_CITIES;
  for (const c of cities) {
    const letter = c.name.charAt(0).toUpperCase();
    if (!map.has(letter)) map.set(letter, []);
    map.get(letter)!.push(c.name);
  }
  return map;
}

/**
 * Given a letter and current value, find the next country/city starting with
 * that letter that comes after the current value alphabetically. Wraps around
 * to the first match if the current value is past all matches.
 */
export function jumpToLetter(
  letter: string,
  items: string[],
  current: string,
): string | null {
  const upper = letter.toUpperCase();
  const matches = items.filter((i) => i.charAt(0).toUpperCase() === upper);
  if (matches.length === 0) return null;
  const currentUpper = current.toUpperCase();
  const next = matches.find((m) => m.toUpperCase() > currentUpper);
  return next ?? matches[0];
}
