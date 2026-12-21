import { query } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAffiliateFees } from '../settings/settings.service.js';

const STATUS_MAP = {
  pending_payment: 'Pending',
  paid: 'Under Review',
  failed: 'Cancelled',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

function money(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function pctChange(current, previous) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function isMissingTable(err) {
  return err?.code === 'ER_NO_SUCH_TABLE';
}

function toIso(value) {
  if (!value) return new Date().toISOString();
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
}

function dayKey(value) {
  return toIso(value).slice(0, 10);
}

function monthKey(value) {
  return toIso(value).slice(0, 7);
}

function mapUiStatus(status) {
  return STATUS_MAP[status] || 'Pending';
}

function planChargePrice(monthlyPrice, plan) {
  const monthly = Number(monthlyPrice || 0);
  if (plan === 'quarterly') return Math.round(monthly * 0.85) * 3;
  return monthly;
}

function itemBaseUnitPrice(item) {
  if (item.base_unit_price != null && item.base_unit_price !== '') {
    return money(item.base_unit_price);
  }
  return money(planChargePrice(item.product_base_price ?? item.product_monthly_price ?? 0, item.plan));
}

function itemCommission(item) {
  const markup = Math.max(0, Number(item.unit_price || 0) - itemBaseUnitPrice(item));
  return money(markup * Number(item.quantity || 0));
}

function orderCommission(row) {
  return money((row.items || []).reduce((sum, item) => sum + itemCommission(item), 0));
}

function rangeBounds({ range = '30d', start, end } = {}) {
  const now = new Date();
  const endDate = end
    ? new Date(`${end}T23:59:59.999Z`)
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
  let startDate;
  if (range === 'today') {
    startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  } else if (range === '7d') {
    startDate = new Date(endDate.getTime() - 7 * 86400000);
  } else if (range === 'quarter') {
    startDate = new Date(endDate.getTime() - 90 * 86400000);
  } else if (range === 'custom' && start) {
    startDate = new Date(`${start}T00:00:00.000Z`);
  } else if (range === '12m') {
    startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  } else {
    startDate = new Date(endDate.getTime() - 30 * 86400000);
  }
  const duration = Math.max(86400000, endDate.getTime() - startDate.getTime());
  const prevEnd = new Date(startDate.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - duration);
  return { startDate, endDate, prevStart, prevEnd };
}

async function safeQuery(sql, params) {
  try {
    return await query(sql, params);
  } catch (err) {
    if (isMissingTable(err)) return [];
    throw err;
  }
}

async function loadOrderRows({ affiliateId } = {}) {
  const rows = await safeQuery(
    `SELECT o.*, a.name AS affiliate_name, a.code AS affiliate_code, a.status AS affiliate_status, a.tier AS affiliate_tier
     FROM orders o
     LEFT JOIN affiliates a ON a.id = o.affiliate_id
     ${affiliateId ? 'WHERE o.affiliate_id = :affiliateId' : ''}
     ORDER BY o.created_at DESC`,
    affiliateId ? { affiliateId } : {}
  );
  if (!rows.length) return [];

  const items = await safeQuery(
    `SELECT oi.*, p.category, p.heroship_pharmacy_name, p.base_price AS product_base_price, p.monthly_price AS product_monthly_price
     FROM order_items oi
     LEFT JOIN products p ON p.id = oi.product_id
     ORDER BY oi.product_name ASC`
  );
  const byOrder = new Map();
  for (const item of items) {
    const list = byOrder.get(item.order_id) || [];
    list.push(item);
    byOrder.set(item.order_id, list);
  }
  return rows.map((row) => ({ ...row, items: byOrder.get(row.id) || [] }));
}

async function loadCommissionRates() {
  const rows = await safeQuery(
    `SELECT affiliate_id, rate
     FROM affiliate_commission_rules
     WHERE is_default = 1`
  );
  return new Map(rows.map((r) => [r.affiliate_id, Number(r.rate || 0)]));
}

function mapAdminOrder(row) {
  const first = row.items[0];
  const extra = Math.max(0, row.items.length - 1);
  const plans = new Set(row.items.map((i) => i.plan));
  return {
    id: row.id,
    orderNumber: row.order_number,
    patientId: row.customer_email,
    patientName: `${row.customer_first_name} ${row.customer_last_name}`.trim(),
    patientState: row.shipping_state,
    treatmentId: first?.product_id || '',
    treatmentName: first
      ? `${first.product_name}${extra ? ` +${extra}` : ''}`
      : 'Storefront order',
    variantLabel: first?.plan === 'quarterly' ? 'Quarterly' : 'Monthly',
    pharmacyId: first?.heroship_pharmacy_name || 'unassigned',
    pharmacyName: first?.heroship_pharmacy_name || 'Pending pharmacy',
    amount: money(row.total),
    consultationFee: 0,
    shippingFee: money(row.shipping_amount),
    billingCycle: plans.has('quarterly') && !plans.has('monthly') ? 'Quarterly' : 'Monthly',
    status: mapUiStatus(row.status),
    trackingNumber: undefined,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    notes: [],
    history: [
      {
        status: mapUiStatus(row.status),
        timestamp: toIso(row.paid_at || row.created_at),
        actor: 'PayPal checkout',
        note: row.status === 'paid' ? 'Payment captured' : `Payment status: ${row.status}`,
      },
    ],
    affiliateId: row.affiliate_id,
    affiliateName: row.affiliate_name || 'Becoming',
    customerEmail: row.customer_email,
    paypalOrderId: row.paypal_order_id,
    paypalCaptureId: row.paypal_capture_id,
    commission: row.status === 'paid' ? orderCommission(row) : 0,
    baseAmount: money(
      row.items.reduce(
        (sum, item) => sum + itemBaseUnitPrice(item) * Number(item.quantity || 0),
        0
      )
    ),
    items: row.items.map((item) => ({
      productId: item.product_id,
      name: item.product_name,
      plan: item.plan,
      quantity: Number(item.quantity),
      unitPrice: money(item.unit_price),
      baseUnitPrice: itemBaseUnitPrice(item),
      lineTotal: money(item.line_total),
      commission:
        row.status === 'paid'
          ? money(Math.max(0, Number(item.unit_price || 0) - itemBaseUnitPrice(item)) * Number(item.quantity || 0))
          : 0,
    })),
  };
}

function mapAffiliateOrder(row) {
  const first = row.items[0];
  const extra = Math.max(0, row.items.length - 1);
  const amount = money(row.total);
  return {
    id: row.order_number,
    createdAt: toIso(row.created_at),
    patientName: `${row.customer_first_name} ${row.customer_last_name}`.trim(),
    patientState: row.shipping_state,
    productId: first?.product_id || '',
    productName: first ? `${first.product_name}${extra ? ` +${extra}` : ''}` : 'Storefront order',
    category: first?.category || first?.category_label || 'Treatment',
    pharmacyName: first?.heroship_pharmacy_name || 'Pending pharmacy',
    status: mapUiStatus(row.status),
    amount,
    commission: row.status === 'paid' ? orderCommission(row) : 0,
    billingCycle: first?.plan === 'quarterly' ? 'Quarterly' : 'Monthly',
  };
}

function inRange(row, start, end) {
  const t = new Date(row.paid_at || row.created_at).getTime();
  return t >= start.getTime() && t <= end.getTime();
}

function eventInRange(value, start, end) {
  const t = new Date(value).getTime();
  return Number.isFinite(t) && t >= start.getTime() && t <= end.getTime();
}

async function loadPlatformRevenueEvents() {
  const events = [];
  try {
    const fees = await getAffiliateFees();
    const affiliates = await query(
      `SELECT id, setup_fee_paid, setup_fee_amount, setup_paypal_order_id, created_at, updated_at
       FROM affiliates`
    );
    for (const row of affiliates) {
      const paid = Number(row.setup_fee_paid) === 1;
      if (!paid) continue;
      const recorded = row.setup_fee_amount != null ? money(row.setup_fee_amount) : null;
      const amount = recorded ?? money(fees.setupFee);
      const collected = Boolean(row.setup_paypal_order_id) || (recorded != null && recorded > 0);
      if (!collected || amount <= 0) continue;
      events.push({
        amount,
        at: row.updated_at || row.created_at,
      });
    }
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR' && err?.code !== 'ER_NO_SUCH_TABLE') throw err;
  }

  const monthly = await safeQuery(
    `SELECT amount, paid_at, period_start, created_at
     FROM affiliate_monthly_payments
     WHERE status = 'paid'`
  );
  for (const row of monthly) {
    events.push({
      amount: money(row.amount),
      at: row.paid_at || row.period_start || row.created_at,
    });
  }
  return events;
}

function platformTotal(events, start, end) {
  return money(
    events.filter((event) => eventInRange(event.at, start, end)).reduce((sum, event) => sum + event.amount, 0)
  );
}

function productCommissionTotal(rows) {
  return money(paidRows(rows).reduce((sum, row) => sum + orderCommission(row), 0));
}

function buildAdminRevenueSeries(rows, platformEvents, days) {
  const series = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const dayRows = rows.filter((r) => dayKey(r.paid_at || r.created_at) === key && r.status === 'paid');
    const platform = platformEvents
      .filter((event) => dayKey(event.at) === key)
      .reduce((sum, event) => sum + event.amount, 0);
    const commission = dayRows.reduce((sum, row) => sum + orderCommission(row), 0);
    series.push({
      date: key,
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      revenue: money(platform + commission),
      orders: dayRows.length,
      patients: uniquePatients(dayRows),
      commission: money(commission),
      platform: money(platform),
    });
  }
  return series;
}

function paidRows(rows) {
  return rows.filter((r) => r.status === 'paid');
}

function uniquePatients(rows) {
  return new Set(rows.map((r) => String(r.customer_email || '').toLowerCase()).filter(Boolean)).size;
}

function buildDailySeries(rows, days) {
  const series = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const dayRows = rows.filter((r) => dayKey(r.paid_at || r.created_at) === key && r.status === 'paid');
    series.push({
      date: key,
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      revenue: money(dayRows.reduce((s, r) => s + Number(r.total), 0)),
      orders: dayRows.length,
      patients: uniquePatients(dayRows),
      commission: money(dayRows.reduce((s, r) => s + orderCommission(r), 0)),
    });
  }
  return series;
}

function buildMonthlySeries(rows, months = 12) {
  const series = [];
  const now = new Date();
  for (let i = months - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const monthRows = rows.filter((r) => monthKey(r.paid_at || r.created_at) === key && r.status === 'paid');
    series.push({
      date: key,
      label: d.toLocaleDateString('en-US', { month: 'short' }),
      revenue: money(monthRows.reduce((s, r) => s + Number(r.total), 0)),
      orders: monthRows.length,
      patients: uniquePatients(monthRows),
      commission: money(monthRows.reduce((s, r) => s + orderCommission(r), 0)),
    });
  }
  return series;
}

function productPerformance(rows) {
  const map = new Map();
  for (const row of paidRows(rows)) {
    for (const item of row.items) {
      const current = map.get(item.product_id) || {
        productId: item.product_id,
        name: item.product_name,
        category: item.category || item.category_label || 'Treatment',
        units: 0,
        revenue: 0,
        commission: 0,
        share: 0,
      };
      current.units += Number(item.quantity);
      current.revenue = money(current.revenue + Number(item.line_total));
      current.commission = money(current.commission + itemCommission(item));
      map.set(item.product_id, current);
    }
  }
  const list = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  const total = list.reduce((s, r) => s + r.revenue, 0) || 1;
  for (const row of list) {
    row.share = Math.round((row.revenue / total) * 1000) / 10;
  }
  return list;
}

function statusMix(rows) {
  const counts = new Map();
  for (const row of rows) {
    const status = mapUiStatus(row.status);
    counts.set(status, (counts.get(status) || 0) + 1);
  }
  return Array.from(counts.entries()).map(([status, count]) => ({ status, count }));
}

export async function listAdminOrders({ status, q } = {}) {
  const rows = await loadOrderRows();
  let orders = rows.map(mapAdminOrder);
  if (status && status !== 'ALL') orders = orders.filter((o) => o.status === status);
  if (q) {
    const needle = String(q).trim().toLowerCase();
    orders = orders.filter((o) =>
      `${o.id} ${o.orderNumber} ${o.patientName} ${o.treatmentName} ${o.pharmacyName} ${o.patientState} ${o.customerEmail}`
        .toLowerCase()
        .includes(needle)
    );
  }
  return orders;
}

export async function getAdminOrder(id) {
  const rows = await loadOrderRows();
  const row = rows.find((r) => r.id === id || r.order_number === id);
  if (!row) throw new ApiError(404, 'Order not found');
  return mapAdminOrder(row);
}

export async function getAdminDashboard({ range, start, end } = {}) {
  const { startDate, endDate, prevStart, prevEnd } = rangeBounds({ range, start, end });
  const rows = await loadOrderRows();
  const current = rows.filter((r) => inRange(r, startDate, endDate));
  const previous = rows.filter((r) => inRange(r, prevStart, prevEnd));
  const currentPaid = paidRows(current);
  const previousPaid = paidRows(previous);
  const platformEvents = await loadPlatformRevenueEvents();

  const revenue = money(platformTotal(platformEvents, startDate, endDate) + productCommissionTotal(current));
  const prevRevenue = money(
    platformTotal(platformEvents, prevStart, prevEnd) + productCommissionTotal(previous)
  );
  const ordersCount = current.length;
  const prevOrders = previous.length;
  const patients = uniquePatients(currentPaid);
  const prevPatients = uniquePatients(previousPaid);
  const pendingOrders = current.filter((r) => r.status === 'pending_payment' || r.status === 'paid').length;
  const conversionBase = current.filter((r) => r.status !== 'failed').length;
  const prevConversionBase = previous.filter((r) => r.status !== 'failed').length;
  const conversionRate = conversionBase ? Math.round((currentPaid.length / conversionBase) * 1000) / 10 : 0;
  const prevConversionRate = prevConversionBase
    ? Math.round((previousPaid.length / prevConversionBase) * 1000) / 10
    : 0;
  const prevPendingOrders = previous.filter((r) => r.status === 'pending_payment' || r.status === 'paid').length;

  const seriesDays = range === 'today' ? 1 : range === '7d' ? 7 : range === 'quarter' ? 90 : 30;
  const series =
    range === 'quarter'
      ? buildAdminRevenueSeries(rows, platformEvents, 90).filter((_, idx) => idx % 7 === 0 || idx === 89)
      : range === 'today'
        ? buildAdminRevenueSeries(rows, platformEvents, 1)
        : buildAdminRevenueSeries(rows, platformEvents, seriesDays);

  const spark = (key) => buildAdminRevenueSeries(rows, platformEvents, 12).map((d) => d[key]);

  const planCounts = { Monthly: 0, Quarterly: 0 };
  for (const row of currentPaid) {
    for (const item of row.items) {
      if (item.plan === 'quarterly') planCounts.Quarterly += Number(item.quantity);
      else planCounts.Monthly += Number(item.quantity);
    }
  }
  const planTotal = planCounts.Monthly + planCounts.Quarterly || 1;

  const partnerMap = new Map();
  for (const row of currentPaid) {
    const currentPartner = partnerMap.get(row.affiliate_id) || {
      id: row.affiliate_id,
      name: row.affiliate_name,
      code: row.affiliate_code,
      tier: row.affiliate_tier || 'Emerging',
      status: row.affiliate_status || 'Active',
      patientsReferred: new Set(),
      monthlyRevenue: 0,
    };
    currentPartner.patientsReferred.add(String(row.customer_email || '').toLowerCase());
    currentPartner.monthlyRevenue = money(currentPartner.monthlyRevenue + Number(row.total));
    partnerMap.set(row.affiliate_id, currentPartner);
  }
  const partners = Array.from(partnerMap.values())
    .map((p) => ({ ...p, patientsReferred: p.patientsReferred.size }))
    .sort((a, b) => b.monthlyRevenue - a.monthlyRevenue);

  const topTreatments = productPerformance(current).slice(0, 5).map((t) => ({
    id: t.productId,
    name: t.name,
    monthlyRevenue: t.revenue,
  }));

  return {
    stats: {
      totalPatients: patients,
      totalOrders: ordersCount,
      activeLeads: 0,
      revenue,
      conversionRate,
      pendingOrders,
      patientsTrend: pctChange(patients, prevPatients),
      ordersTrend: pctChange(ordersCount, prevOrders),
      revenueTrend: pctChange(revenue, prevRevenue),
      leadsTrend: 0,
      conversionTrend: pctChange(conversionRate, prevConversionRate),
      pendingTrend: pctChange(pendingOrders, prevPendingOrders),
      patientsSpark: spark('patients'),
      ordersSpark: spark('orders'),
      revenueSpark: spark('revenue'),
    },
    series,
    planMix: [
      { label: 'Monthly', share: Math.round((planCounts.Monthly / planTotal) * 100), color: 'var(--primary)' },
      { label: 'Quarterly', share: Math.round((planCounts.Quarterly / planTotal) * 100), color: 'var(--accent)' },
    ],
    health: {
      activePlans: currentPaid.length,
      retention: conversionRate,
      pendingRebills: current.filter((r) => r.status === 'pending_payment').length,
      rebillValue: money(
        current.filter((r) => r.status === 'pending_payment').reduce((s, r) => s + Number(r.total), 0)
      ),
      mrr: revenue,
    },
    partners,
    orderStatus: statusMix(current).map((row) => ({ name: row.status, value: row.count })),
    topTreatments,
    recentOrders: rows.slice(0, 8).map(mapAdminOrder),
    recentActivity: rows.slice(0, 6).map((row) => ({
      id: row.id,
      action: row.status === 'paid' ? 'Payment captured' : `Order ${mapUiStatus(row.status)}`,
      target: `${row.order_number} · ${row.customer_first_name} ${row.customer_last_name}`,
      actorName: row.affiliate_name,
      timestamp: toIso(row.paid_at || row.created_at),
    })),
  };
}

export async function getAffiliateOrderBundle(affiliateId) {
  const rows = await loadOrderRows({ affiliateId });
  const mapped = rows.map((row) => mapAffiliateOrder(row));
  const paid = paidRows(rows);
  const series30 = buildDailySeries(rows, 30);
  const series12 = buildMonthlySeries(rows, 12);

  const monthStart = new Date();
  monthStart.setDate(monthStart.getDate() - 30);
  const prevStart = new Date();
  prevStart.setDate(prevStart.getDate() - 60);
  const currentPaid = paid.filter((r) => new Date(r.paid_at || r.created_at) >= monthStart);
  const previousPaid = paid.filter((r) => {
    const t = new Date(r.paid_at || r.created_at);
    return t >= prevStart && t < monthStart;
  });

  const revenue = money(currentPaid.reduce((s, r) => s + Number(r.total), 0));
  const prevRevenue = money(previousPaid.reduce((s, r) => s + Number(r.total), 0));
  const commission = money(currentPaid.reduce((s, r) => s + orderCommission(r), 0));
  const prevCommission = money(previousPaid.reduce((s, r) => s + orderCommission(r), 0));
  const patients = uniquePatients(currentPaid);
  const prevPatients = uniquePatients(previousPaid);

  return {
    preview: false,
    note: '',
    orders: mapped,
    recentOrders: mapped.slice(0, 8),
    series30,
    series12,
    byProduct: productPerformance(rows),
    statusMix: statusMix(rows),
    kpis: {
      revenue,
      revenueTrend: pctChange(revenue, prevRevenue),
      revenueSpark: series30.slice(-12).map((d) => d.revenue),
      orders: currentPaid.length,
      ordersTrend: pctChange(currentPaid.length, previousPaid.length),
      ordersSpark: series30.slice(-12).map((d) => d.orders),
      commission,
      commissionTrend: pctChange(commission, prevCommission),
      commissionSpark: series30.slice(-12).map((d) => d.commission),
      patients,
      patientsTrend: pctChange(patients, prevPatients),
      patientsSpark: series30.slice(-12).map((d) => d.patients),
      aov: money(currentPaid.length ? revenue / currentPaid.length : 0),
      conversionRate: rows.length ? Math.round((paid.length / rows.length) * 1000) / 10 : 0,
      pendingPayout: commission,
      paidOutYtd: 0,
      allTimeOrders: rows.length,
      allTimeRevenue: money(paid.reduce((s, r) => s + Number(r.total), 0)),
      allTimeCommission: money(paid.reduce((s, r) => s + orderCommission(r), 0)),
    },
  };
}

export { loadCommissionRates };
