/** Deterministic portal analytics until Heroship order attribution is wired. */

const STATUSES = [
  'Pending',
  'Under Review',
  'Approved',
  'Sent to Pharmacy',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const FIRST = ['Ava', 'Noah', 'Mia', 'Liam', 'Zoe', 'Ethan', 'Chloe', 'Owen', 'Ivy', 'Leo', 'Nina', 'Kai'];
const LAST = ['Brooks', 'Chen', 'Patel', 'Reyes', 'Nguyen', 'Walsh', 'Kim', 'Torres', 'Hayes', 'Singh'];
const STATES = ['TX', 'FL', 'CA', 'NY', 'AZ', 'CO', 'GA', 'NC', 'WA', 'IL'];

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function rand() {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function money(n) {
  return Math.round(n * 100) / 100;
}

function dayLabel(d) {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function monthLabel(d) {
  return d.toLocaleDateString('en-US', { month: 'short' });
}

/**
 * Build chart series + referred orders from affiliate profile.
 * Seeded by affiliate id so values stay stable across refreshes.
 */
export function buildAffiliateAnalytics(affiliate) {
  const products = (affiliate.products || []).filter((p) => p.enabled);
  const seed = hashSeed(affiliate.id || affiliate.code || 'affiliate');
  const rand = mulberry32(seed);
  const rate = Number(affiliate.commission?.defaultRate ?? 10) / 100;

  const productPool =
    products.length > 0
      ? products
      : [
          {
            productId: 'demo-product',
            productName: 'Demo Treatment',
            category: 'General',
            basePrice: 149,
            customPrice: null,
            pharmacyName: 'Heroship',
          },
        ];

  const now = new Date();
  const series30 = [];
  let monthRevenue = 0;
  let monthOrders = 0;
  let monthCommission = 0;
  let patients = 0;

  for (let i = 29; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const weekdayBoost = d.getDay() === 0 || d.getDay() === 6 ? 0.55 : 1;
    const orders = Math.max(0, Math.round((1 + rand() * 4.2) * weekdayBoost));
    let revenue = 0;
    let commission = 0;
    for (let o = 0; o < orders; o += 1) {
      const p = productPool[Math.floor(rand() * productPool.length)];
      const price = Number(p.customPrice ?? p.basePrice ?? p.clinicPrice ?? 120);
      revenue += price;
      commission += price * rate;
    }
    revenue = money(revenue);
    commission = money(commission);
    monthRevenue += revenue;
    monthOrders += orders;
    monthCommission += commission;
    patients += Math.round(orders * (0.55 + rand() * 0.4));
    series30.push({
      date: d.toISOString().slice(0, 10),
      label: dayLabel(d),
      revenue,
      orders,
      commission: money(commission),
      patients: Math.round(orders * 0.7),
    });
  }

  const series12 = [];
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const factor = 0.55 + rand() * 0.9 + (11 - i) * 0.035;
    const revenue = money(monthRevenue * factor * (0.75 + rand() * 0.45));
    const orders = Math.max(4, Math.round(monthOrders * factor * (0.7 + rand() * 0.5)));
    const commission = money(revenue * rate);
    series12.push({
      date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      label: monthLabel(d),
      revenue,
      orders,
      commission,
    });
  }

  const byProduct = productPool.map((p) => {
    const units = Math.max(2, Math.round(3 + rand() * 28));
    const unitPrice = Number(p.customPrice ?? p.basePrice ?? p.clinicPrice ?? 100);
    const revenue = money(units * unitPrice);
    return {
      productId: p.productId,
      name: p.productName || p.productId,
      category: p.category || 'Treatment',
      units,
      revenue,
      commission: money(revenue * rate),
      share: 0,
    };
  });
  const productTotal = byProduct.reduce((s, r) => s + r.revenue, 0) || 1;
  for (const row of byProduct) {
    row.share = Math.round((row.revenue / productTotal) * 1000) / 10;
  }
  byProduct.sort((a, b) => b.revenue - a.revenue);

  const statusMix = [
    { status: 'Delivered', count: Math.round(monthOrders * 0.42) },
    { status: 'Shipped', count: Math.round(monthOrders * 0.18) },
    { status: 'Sent to Pharmacy', count: Math.round(monthOrders * 0.12) },
    { status: 'Approved', count: Math.round(monthOrders * 0.1) },
    { status: 'Under Review', count: Math.round(monthOrders * 0.08) },
    { status: 'Pending', count: Math.round(monthOrders * 0.06) },
    { status: 'Cancelled', count: Math.max(1, Math.round(monthOrders * 0.04)) },
  ];

  const orders = [];
  const orderCount = Math.min(48, Math.max(12, monthOrders));
  for (let i = 0; i < orderCount; i += 1) {
    const p = productPool[Math.floor(rand() * productPool.length)];
    const unitPrice = Number(p.customPrice ?? p.basePrice ?? p.clinicPrice ?? 100);
    const daysAgo = Math.floor(rand() * 28);
    const created = new Date(now);
    created.setDate(created.getDate() - daysAgo);
    created.setHours(9 + Math.floor(rand() * 10), Math.floor(rand() * 60), 0, 0);
    const status = STATUSES[Math.floor(rand() * (STATUSES.length - (rand() > 0.85 ? 0 : 1)))];
    const first = FIRST[Math.floor(rand() * FIRST.length)];
    const last = LAST[Math.floor(rand() * LAST.length)];
    const commission = money(unitPrice * rate);
    orders.push({
      id: `AO-${String(1000 + i)}`,
      createdAt: created.toISOString(),
      patientName: `${first} ${last}`,
      patientState: STATES[Math.floor(rand() * STATES.length)],
      productId: p.productId,
      productName: p.productName || 'Treatment',
      category: p.category || 'Treatment',
      pharmacyName: p.pharmacyName || 'Heroship',
      status,
      amount: money(unitPrice),
      commission,
      billingCycle: rand() > 0.35 ? 'Monthly' : 'Quarterly',
    });
  }
  orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const prevRevenue = money(monthRevenue * (0.82 + rand() * 0.2));
  const prevOrders = Math.round(monthOrders * (0.8 + rand() * 0.25));
  const prevCommission = money(monthCommission * (0.82 + rand() * 0.2));
  const prevPatients = Math.round(patients * (0.78 + rand() * 0.25));

  const pct = (cur, prev) => (prev === 0 ? 100 : Math.round(((cur - prev) / prev) * 1000) / 10);

  const spark = (key) => series30.slice(-12).map((d) => d[key]);

  return {
    preview: true,
    note: 'Preview metrics until Heroship order attribution is connected.',
    kpis: {
      revenue: money(monthRevenue),
      revenueTrend: pct(monthRevenue, prevRevenue),
      revenueSpark: spark('revenue'),
      orders: monthOrders,
      ordersTrend: pct(monthOrders, prevOrders),
      ordersSpark: spark('orders'),
      commission: money(monthCommission),
      commissionTrend: pct(monthCommission, prevCommission),
      commissionSpark: spark('commission'),
      patients,
      patientsTrend: pct(patients, prevPatients),
      patientsSpark: spark('patients'),
      aov: money(monthOrders ? monthRevenue / monthOrders : 0),
      conversionRate: money(2.4 + rand() * 3.2),
      pendingPayout: money(monthCommission * 0.62),
      paidOutYtd: money(monthCommission * 7.4),
    },
    series30,
    series12,
    byProduct,
    statusMix,
    recentOrders: orders.slice(0, 8),
    orders,
  };
}
