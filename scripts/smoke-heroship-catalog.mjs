/**
 * One-shot smoke test: GET https://api.heroship.com/v1/catalog
 * Usage: node scripts/smoke-heroship-catalog.mjs
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const base = (process.env.HEROSHIP_API_BASE || 'https://api.heroship.com/v1').replace(/\/$/, '');
const key = process.env.HEROSHIP_API_KEY;

if (!key) {
  console.error('Missing HEROSHIP_API_KEY in .env');
  process.exit(1);
}

const url = `${base}/catalog`;
console.log('GET', url);

const res = await fetch(url, {
  headers: {
    Authorization: `Bearer ${key}`,
    Accept: 'application/json',
  },
});

const text = await res.text();
let data;
try {
  data = JSON.parse(text);
} catch {
  data = text;
}

console.log('Status:', res.status, res.statusText);

const items = Array.isArray(data)
  ? data
  : Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.offers)
        ? data.offers
        : null;

if (items) {
  console.log('Item count:', items.length);
  console.log('First 8 (offerId / label / price):');
  for (const item of items.slice(0, 8)) {
    console.log({
      offerId: item.offerId ?? item.value ?? item.id ?? null,
      label: item.label ?? item.name ?? item.productName ?? item.title ?? null,
      price: item.price ?? item.clinicPrice ?? null,
      keys: Object.keys(item),
    });
  }
} else {
  console.log('Response shape (top-level keys):', data && typeof data === 'object' ? Object.keys(data) : typeof data);
  console.log(JSON.stringify(data, null, 2).slice(0, 4000));
}
