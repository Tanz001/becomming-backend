import { query } from '../../config/db.js';
import { getAffiliateFees } from '../settings/settings.service.js';

function money(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function isMissing(err) {
  return err?.code === 'ER_NO_SUCH_TABLE' || err?.code === 'ER_BAD_FIELD_ERROR';
}

function toDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toIso(value) {
  const d = toDate(value);
  return d ? d.toISOString() : new Date().toISOString();
}

function ymd(value) {
  return toIso(value).slice(0, 10);
}

function addMonths(date, months) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < day) d.setUTCDate(0);
  return d;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 86400000);
}

async function safeQuery(sql, params) {
  try {
    return await query(sql, params);
  } catch (err) {
    if (isMissing(err)) return [];
    throw err;
  }
}

function mapSetupStatus(paid) {
  return Number(paid) === 1 ? 'Succeeded' : 'Pending';
}

function mapMonthlyStatus(status) {
  if (status === 'paid') return 'Succeeded';
  if (status === 'refunded') return 'Refunded';
  if (status === 'failed') return 'Failed';
  return 'Pending';
}

function mapPlatformPayment(row, fallbackFee) {
  const amount = money(row.setup_fee_amount ?? fallbackFee);
  const status = mapSetupStatus(row.setup_fee_paid);
  return {
    id: row.setup_paypal_order_id || `platform-${row.code || row.id}`,
    kind: 'platform',
    patientName: row.contact_name || row.name,
    partnerId: row.id,
    partnerName: row.name,
    amount,
    fee: 0,
    net: status === 'Succeeded' ? amount : 0,
    currency: 'USD',
    status,
    method: 'PayPal',
    description: status === 'Succeeded' ? 'Platform setup fee' : 'Platform setup fee unpaid',
    paypalOrderId: row.setup_paypal_order_id || null,
    paypalCaptureId: null,
    createdAt: toIso(status === 'Succeeded' ? row.updated_at || row.created_at : row.created_at),
  };
}

function mapStoredMonthlyPayment(row) {
  const amount = money(row.amount);
  const status = mapMonthlyStatus(row.status);
  return {
    id: row.paypal_capture_id || row.paypal_order_id || `monthly-${row.affiliate_code}-${ymd(row.period_start)}`,
    kind: 'monthly',
    patientName: row.contact_name || row.affiliate_name,
    partnerId: row.affiliate_id,
    partnerName: row.affiliate_name,
    amount,
    fee: 0,
    net: status === 'Succeeded' ? amount : 0,
    currency: 'USD',
    status,
    method: 'PayPal',
    description: `Monthly platform fee · ${ymd(row.period_start)} to ${ymd(row.period_end)}`,
    paypalOrderId: row.paypal_order_id || null,
    paypalCaptureId: row.paypal_capture_id || null,
    createdAt: toIso(row.paid_at || row.period_start || row.created_at),
  };
}

function mapPendingMonthlyPayment(affiliate, periodStart, periodEnd, amount, upcoming = false) {
  return {
    id: `monthly-${affiliate.code || affiliate.id}-${ymd(periodStart)}`,
    kind: 'monthly',
    patientName: affiliate.contact_name || affiliate.name,
    partnerId: affiliate.id,
    partnerName: affiliate.name,
    amount: money(amount),
    fee: 0,
    net: 0,
    currency: 'USD',
    status: 'Pending',
    method: 'PayPal',
    description: upcoming
      ? `Upcoming monthly platform fee · due ${ymd(periodStart)}`
      : `Monthly platform fee · ${ymd(periodStart)} to ${ymd(periodEnd)}`,
    paypalOrderId: null,
    paypalCaptureId: null,
    createdAt: toIso(periodStart),
  };
}

function includePlatformPayment(row, fallbackFee) {
  const amount = row.setup_fee_amount != null ? Number(row.setup_fee_amount) : null;
  const unpaid = Number(row.setup_fee_paid) !== 1;
  if (unpaid) return (amount ?? fallbackFee) > 0;
  return Boolean(row.setup_paypal_order_id) || (amount != null && amount > 0);
}

async function loadAffiliateFeeRows() {
  try {
    return await query(
      `SELECT id, name, code, contact_name, email, status, setup_fee_paid, setup_fee_amount,
              setup_paypal_order_id, contract_start, created_at, updated_at
       FROM affiliates
       ORDER BY created_at DESC`
    );
  } catch (err) {
    if (isMissing(err)) return [];
    throw err;
  }
}

async function loadStoredMonthlyPayments() {
  return safeQuery(
    `SELECT m.*, a.name AS affiliate_name, a.code AS affiliate_code, a.contact_name
     FROM affiliate_monthly_payments m
     JOIN affiliates a ON a.id = m.affiliate_id
     ORDER BY m.period_start DESC`
  );
}

function billingAnchor(row) {
  return toDate(row.contract_start) || toDate(row.created_at) || new Date();
}

function buildMonthlyPayments(affiliates, stored, monthlyFee) {
  const storedByKey = new Map(
    stored.map((row) => [`${row.affiliate_id}:${ymd(row.period_start)}`, row])
  );
  const payments = stored.map(mapStoredMonthlyPayment);
  if (monthlyFee <= 0) return payments;

  const now = new Date();
  for (const affiliate of affiliates) {
    if (Number(affiliate.setup_fee_paid) !== 1) continue;
    const anchor = billingAnchor(affiliate);
    // Setup fee covers the first month. Monthly billing starts after that.
    for (let month = 1; month < 36; month += 1) {
      const periodStart = addMonths(anchor, month);
      const key = `${affiliate.id}:${ymd(periodStart)}`;
      const periodEnd = addDays(addMonths(anchor, month + 1), -1);
      if (periodStart > now) {
        if (!storedByKey.has(key)) {
          payments.push(mapPendingMonthlyPayment(affiliate, periodStart, periodEnd, monthlyFee, true));
        }
        break;
      }
      if (storedByKey.has(key)) continue;
      payments.push(mapPendingMonthlyPayment(affiliate, periodStart, periodEnd, monthlyFee));
    }
  }
  return payments;
}

async function loadPlatformPayments() {
  const fees = await getAffiliateFees();
  const affiliates = await loadAffiliateFeeRows();
  return {
    fees,
    affiliates,
    payments: affiliates
      .filter((row) => includePlatformPayment(row, fees.setupFee))
      .map((row) => mapPlatformPayment(row, fees.setupFee)),
  };
}

function matchesQuery(payment, q) {
  if (!q) return true;
  const hay = [
    payment.id,
    payment.patientName,
    payment.partnerName,
    payment.description,
    payment.paypalOrderId,
    payment.paypalCaptureId,
    payment.kind,
    payment.status,
    payment.method,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

export async function listAdminPayments({ status, method, kind, partnerId, q } = {}) {
  const [{ fees, affiliates, payments: platform }, storedMonthly] = await Promise.all([
    loadPlatformPayments(),
    loadStoredMonthlyPayments(),
  ]);
  const monthly = buildMonthlyPayments(affiliates, storedMonthly, fees.monthlyFee);
  let payments = [...platform, ...monthly].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const needle = String(q || '')
    .trim()
    .toLowerCase();
  payments = payments.filter((payment) => {
    if (status && status !== 'ALL' && payment.status !== status) return false;
    if (method && method !== 'ALL' && payment.method !== method) return false;
    if (kind && kind !== 'ALL' && payment.kind !== kind) return false;
    if (partnerId && partnerId !== 'ALL' && payment.partnerId !== partnerId) return false;
    return matchesQuery(payment, needle);
  });

  return payments;
}
