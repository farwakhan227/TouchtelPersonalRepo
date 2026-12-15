export const canadianProvinces = [
  ['AB', 'Alberta'],
  ['BC', 'British Columbia'],
  ['MB', 'Manitoba'],
  ['NB', 'New Brunswick'],
  ['NL', 'Newfoundland and Labrador'],
  ['NT', 'Northwest Territories'],
  ['NS', 'Nova Scotia'],
  ['NU', 'Nunavut'],
  ['ON', 'Ontario'],
  ['PE', 'Prince Edward Island'],
  ['QC', 'Quebec'],
  ['SK', 'Saskatchewan'],
  ['YT', 'Yukon'],
] as const;

const provinceAliases: Record<string, string> = {
  pei: 'Prince Edward Island',
  'p.e.i': 'Prince Edward Island',
  newfoundland: 'Newfoundland and Labrador',
  'newfoundland & labrador': 'Newfoundland and Labrador',
  nwt: 'Northwest Territories',
  'n.w.t': 'Northwest Territories',
  québec: 'Quebec',
};

const postalPattern = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/;

export const canadianMessages = {
  phone: "Enter a Canadian phone number, such as 416-555-0199.",
  region: "Choose a Canadian province or territory.",
  postal: "Enter a Canadian postal code, such as M1V 5P6.",
  country: "Use a Canadian address.",
} as const;

export function normalizeCanadianPhone(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '');
  const local = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(local)) return null;
  return local;
}

export function normalizeCanadianPostalCode(value: unknown) {
  const compact = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!postalPattern.test(compact)) return null;
  return `${compact.slice(0, 3)} ${compact.slice(3)}`;
}

export function normalizeCanadianProvince(value: unknown) {
  const cleaned = String(value ?? '').trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const alias = provinceAliases[cleaned];
  if (alias) return alias;
  const match = canadianProvinces.find(([code, name]) => code.toLowerCase() === cleaned || name.toLowerCase() === cleaned);
  return match ? match[1] : null;
}

export function normalizeCanadianCountry(value: unknown) {
  const cleaned = String(value ?? '').trim().toLowerCase().replace(/\./g, '');
  if (cleaned === 'canada' || cleaned === 'ca' || cleaned === 'can') return 'Canada';
  return null;
}
