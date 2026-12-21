import { v4 as uuidv4 } from 'uuid';
import { query } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';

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

function toIso(value) {
  if (!value) return new Date().toISOString();
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
}

function mapUiStatus(status) {
  return STATUS_MAP[status] || 'Pending';
}

function mapTxnStatus(status) {
  if (status === 'paid') return 'Succeeded';
  if (status === 'refunded') return 'Refunded';
  if (status === 'failed') return 'Failed';
  if (status === 'cancelled') return 'Cancelled';
  return 'Pending';
}

function missingPatientsTable(err) {
  return err?.code === 'ER_NO_SUCH_TABLE';
}

async function loadUser(userId) {
  const rows = await query(
    `SELECT id, email, full_name, status FROM users WHERE id = :userId LIMIT 1`,
    { userId }
  );
  if (!rows[0]) throw new ApiError(404, 'User not found');
  return rows[0];
}

async function latestOrderForEmail(email) {
  const rows = await query(
    `SELECT *
     FROM orders
     WHERE LOWER(customer_email) = :email
     ORDER BY created_at DESC
     LIMIT 1`,
    { email }
  );
  return rows[0] || null;
}

function splitName(fullName) {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return {
    firstName: parts[0] || 'Patient',
    lastName: parts.slice(1).join(' ') || 'Account',
  };
}

export async function ensurePatientForUser(userId) {
  const user = await loadUser(userId);
  const email = String(user.email || '').toLowerCase();
  try {
    const existing = await query(
      `SELECT * FROM patients WHERE user_id = :userId OR email = :email LIMIT 1`,
      { userId, email }
    );
    if (existing[0]) {
      if (!existing[0].user_id) {
        await query(`UPDATE patients SET user_id = :userId WHERE id = :id`, {
          userId,
          id: existing[0].id,
        });
        existing[0].user_id = userId;
      }
      return existing[0];
    }

    const order = await latestOrderForEmail(email);
    const names = order
      ? { firstName: order.customer_first_name, lastName: order.customer_last_name }
      : splitName(user.full_name);
    const id = uuidv4();
    const insertParams = {
      id,
      userId,
      email,
      firstName: names.firstName,
      lastName: names.lastName,
      phone: order?.customer_phone || null,
      address: order?.shipping_address || null,
      apt: order?.shipping_apt || null,
      city: order?.shipping_city || null,
      state: order?.shipping_state || null,
      zip: order?.shipping_zip || null,
    };
    try {
      await query(
        `INSERT INTO patients (
          id, user_id, email, first_name, last_name, phone,
          shipping_address, shipping_apt, shipping_city, shipping_state, shipping_zip,
          signup_source
        ) VALUES (
          :id, :userId, :email, :firstName, :lastName, :phone,
          :address, :apt, :city, :state, :zip,
          'landing'
        )`,
        insertParams
      );
    } catch (insertErr) {
      if (insertErr?.code !== 'ER_BAD_FIELD_ERROR') throw insertErr;
      await query(
        `INSERT INTO patients (
          id, user_id, email, first_name, last_name, phone,
          shipping_address, shipping_apt, shipping_city, shipping_state, shipping_zip
        ) VALUES (
          :id, :userId, :email, :firstName, :lastName, :phone,
          :address, :apt, :city, :state, :zip
        )`,
        insertParams
      );
    }
    const created = await query(`SELECT * FROM patients WHERE id = :id LIMIT 1`, { id });
    return created[0];
  } catch (err) {
    if (missingPatientsTable(err)) {
      throw new ApiError(503, 'Apply migration 012_patient_portal.sql before opening the patient portal');
    }
    throw err;
  }
}

export async function syncPatientFromOrder(order) {
  if (!order?.customer_email) return;
  const email = String(order.customer_email).toLowerCase();
  try {
    const users = await query(
      `SELECT u.id
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.email = :email AND r.code = 'patient'
       LIMIT 1`,
      { email }
    );
    if (users[0]) {
      await ensurePatientForUser(users[0].id);
      return;
    }
    const existing = await query(`SELECT id FROM patients WHERE email = :email LIMIT 1`, { email });
    if (existing[0]) return;
    await query(
      `INSERT INTO patients (
        id, user_id, email, first_name, last_name, phone,
        shipping_address, shipping_apt, shipping_city, shipping_state, shipping_zip
      ) VALUES (
        :id, NULL, :email, :firstName, :lastName, :phone,
        :address, :apt, :city, :state, :zip
      )`,
      {
        id: uuidv4(),
        email,
        firstName: order.customer_first_name,
        lastName: order.customer_last_name,
        phone: order.customer_phone || null,
        address: order.shipping_address || null,
        apt: order.shipping_apt || null,
        city: order.shipping_city || null,
        state: order.shipping_state || null,
        zip: order.shipping_zip || null,
      }
    );
  } catch (err) {
    if (missingPatientsTable(err)) return;
    throw err;
  }
}

async function loadOrderRows(email) {
  const rows = await query(
    `SELECT o.*, a.name AS affiliate_name, a.code AS affiliate_code
     FROM orders o
     LEFT JOIN affiliates a ON a.id = o.affiliate_id
     WHERE LOWER(o.customer_email) = :email
     ORDER BY o.created_at DESC`,
    { email }
  );
  if (!rows.length) return [];
  const items = await query(
    `SELECT oi.*, p.category, p.image_url, p.heroship_pharmacy_name
     FROM order_items oi
     LEFT JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id IN (${rows.map((_, i) => `:id${i}`).join(', ')})
     ORDER BY oi.product_name ASC`,
    Object.fromEntries(rows.map((row, i) => [`id${i}`, row.id]))
  );
  const byOrder = new Map();
  for (const item of items) {
    const list = byOrder.get(item.order_id) || [];
    list.push(item);
    byOrder.set(item.order_id, list);
  }
  return rows.map((row) => ({ ...row, items: byOrder.get(row.id) || [] }));
}

function mapOrder(row) {
  const first = row.items[0];
  const extra = Math.max(0, row.items.length - 1);
  return {
    id: row.id,
    orderNumber: row.order_number,
    createdAt: toIso(row.created_at),
    paidAt: row.paid_at ? toIso(row.paid_at) : null,
    status: mapUiStatus(row.status),
    paymentStatus: row.status,
    amount: money(row.total),
    subtotal: money(row.subtotal),
    discount: money(row.discount),
    shipping: money(row.shipping_amount),
    productName: first ? `${first.product_name}${extra ? ` +${extra}` : ''}` : 'Storefront order',
    pharmacyName: first?.heroship_pharmacy_name || 'Pending pharmacy',
    affiliateName: row.affiliate_name || 'Becoming',
    billingCycle: first?.plan === 'quarterly' ? 'Quarterly' : 'Monthly',
    items: row.items.map((item) => ({
      productId: item.product_id,
      name: item.product_name,
      category: item.category || item.category_label || 'Treatment',
      plan: item.plan === 'quarterly' ? 'Quarterly' : 'Monthly',
      quantity: Number(item.quantity),
      unitPrice: money(item.unit_price),
      lineTotal: money(item.line_total),
      imageUrl: item.image_url || '',
    })),
  };
}

function mapProfile(patient, user) {
  return {
    id: patient.id,
    email: patient.email || user.email,
    firstName: patient.first_name,
    lastName: patient.last_name,
    fullName: `${patient.first_name} ${patient.last_name}`.trim(),
    phone: patient.phone || '',
    shippingAddress: patient.shipping_address || '',
    shippingApt: patient.shipping_apt || '',
    shippingCity: patient.shipping_city || '',
    shippingState: patient.shipping_state || '',
    shippingZip: patient.shipping_zip || '',
    signupSource: patient.signup_source || 'landing',
    signupAffiliateId: patient.signup_affiliate_id || null,
    signupStore: patient.signup_store || '',
  };
}

export async function getCatalog(userId) {
  const patient = await ensurePatientForUser(userId);
  if (patient.signup_source === 'storefront' && patient.signup_affiliate_id) {
    const rows = await query(
      `SELECT p.id, p.name, p.category, p.image_url, p.heroship_pharmacy_name,
              p.base_price, p.monthly_price, p.heroship_clinic_price, ap.custom_price
       FROM affiliate_products ap
       JOIN products p ON p.id = ap.product_id
       WHERE ap.affiliate_id = :affiliateId
         AND ap.enabled = 1
         AND p.is_active = 1
       ORDER BY p.name ASC`,
      { affiliateId: patient.signup_affiliate_id }
    );
    return rows.map((row) => {
      const monthlyPrice = Number(
        row.custom_price != null
          ? row.custom_price
          : row.base_price ?? row.monthly_price ?? row.heroship_clinic_price ?? 0
      );
      return {
        productId: row.id,
        name: row.name,
        category: row.category || 'Treatment',
        imageUrl: row.image_url || '',
        pharmacyName: row.heroship_pharmacy_name || 'Partner pharmacy',
        monthlyPrice: money(monthlyPrice),
        attributed: true,
      };
    });
  }

  const rows = await query(
    `SELECT id, name, category, image_url, heroship_pharmacy_name,
            base_price, monthly_price, heroship_clinic_price
     FROM products
     WHERE is_active = 1
     ORDER BY name ASC`
  );
  return rows.map((row) => ({
    productId: row.id,
    name: row.name,
    category: row.category || 'Treatment',
    imageUrl: row.image_url || '',
    pharmacyName: row.heroship_pharmacy_name || 'Partner pharmacy',
    monthlyPrice: money(row.base_price ?? row.monthly_price ?? row.heroship_clinic_price ?? 0),
    attributed: false,
  }));
}

export async function getMyProfile(userId) {
  const user = await loadUser(userId);
  const patient = await ensurePatientForUser(userId);
  return mapProfile(patient, user);
}

export async function getMyDashboard(userId) {
  const profile = await getMyProfile(userId);
  const rows = await loadOrderRows(profile.email.toLowerCase());
  const orders = rows.map(mapOrder);
  const paid = rows.filter((row) => row.status === 'paid');
  const products = new Set();
  for (const row of paid) {
    for (const item of row.items) products.add(item.product_id);
  }
  const spent = money(paid.reduce((sum, row) => sum + Number(row.total), 0));
  return {
    profile,
    stats: {
      orders: orders.length,
      openOrders: orders.filter((order) =>
        ['Pending', 'Under Review'].includes(order.status)
      ).length,
      products: products.size,
      totalSpent: spent,
      lastOrderAt: orders[0]?.createdAt || null,
    },
    recentOrders: orders.slice(0, 6),
    recentTransactions: paid.slice(0, 6).map((row) => ({
      id: row.paypal_capture_id || row.order_number,
      orderNumber: row.order_number,
      amount: money(row.total),
      status: mapTxnStatus(row.status),
      createdAt: toIso(row.paid_at || row.created_at),
    })),
  };
}

export async function getMyProducts(userId) {
  const profile = await getMyProfile(userId);
  const rows = await loadOrderRows(profile.email.toLowerCase());
  const map = new Map();
  for (const row of rows) {
    for (const item of row.items) {
      const current = map.get(item.product_id) || {
        productId: item.product_id,
        name: item.product_name,
        category: item.category || item.category_label || 'Treatment',
        imageUrl: item.image_url || '',
        pharmacyName: item.heroship_pharmacy_name || 'Pending pharmacy',
        plan: item.plan === 'quarterly' ? 'Quarterly' : 'Monthly',
        quantity: 0,
        lastPrice: money(item.unit_price),
        lastOrderAt: toIso(row.created_at),
        lastStatus: mapUiStatus(row.status),
        orders: 0,
      };
      current.quantity += Number(item.quantity || 0);
      current.orders += 1;
      if (new Date(row.created_at) >= new Date(current.lastOrderAt)) {
        current.lastPrice = money(item.unit_price);
        current.lastOrderAt = toIso(row.created_at);
        current.lastStatus = mapUiStatus(row.status);
        current.plan = item.plan === 'quarterly' ? 'Quarterly' : 'Monthly';
      }
      map.set(item.product_id, current);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.lastOrderAt).getTime() - new Date(a.lastOrderAt).getTime()
  );
}

export async function getMyOrders(userId, { status, q } = {}) {
  const profile = await getMyProfile(userId);
  let orders = (await loadOrderRows(profile.email.toLowerCase())).map(mapOrder);
  if (status && status !== 'ALL') orders = orders.filter((order) => order.status === status);
  if (q) {
    const needle = String(q).trim().toLowerCase();
    orders = orders.filter((order) =>
      `${order.orderNumber} ${order.productName} ${order.pharmacyName} ${order.affiliateName}`
        .toLowerCase()
        .includes(needle)
    );
  }
  return {
    orders,
    summary: {
      total: orders.length,
      open: orders.filter((order) => ['Pending', 'Under Review'].includes(order.status)).length,
      paid: orders.filter((order) => order.paymentStatus === 'paid').length,
    },
  };
}

export async function getMyOrder(userId, id) {
  const profile = await getMyProfile(userId);
  const rows = await loadOrderRows(profile.email.toLowerCase());
  const row = rows.find((order) => order.id === id || order.order_number === id);
  if (!row) throw new ApiError(404, 'Order not found');
  return {
    ...mapOrder(row),
    shippingAddress: {
      address: row.shipping_address,
      apt: row.shipping_apt,
      city: row.shipping_city,
      state: row.shipping_state,
      zip: row.shipping_zip,
    },
    paypalOrderId: row.paypal_order_id,
    paypalCaptureId: row.paypal_capture_id,
  };
}

export async function getMyTransactions(userId) {
  const profile = await getMyProfile(userId);
  const rows = await loadOrderRows(profile.email.toLowerCase());
  const transactions = rows.map((row) => ({
    id: row.paypal_capture_id || row.paypal_order_id || row.order_number,
    orderId: row.id,
    orderNumber: row.order_number,
    amount: money(row.total),
    status: mapTxnStatus(row.status),
    method: 'PayPal',
    description: `Order ${row.order_number}`,
    createdAt: toIso(row.paid_at || row.created_at),
  }));
  const paid = transactions.filter((txn) => txn.status === 'Succeeded');
  return {
    transactions,
    summary: {
      total: transactions.length,
      succeeded: paid.length,
      spent: money(paid.reduce((sum, txn) => sum + txn.amount, 0)),
    },
  };
}

export async function updateMySettings(userId, input) {
  const patient = await ensurePatientForUser(userId);
  await query(
    `UPDATE patients
     SET first_name = COALESCE(:firstName, first_name),
         last_name = COALESCE(:lastName, last_name),
         phone = COALESCE(:phone, phone),
         shipping_address = COALESCE(:shippingAddress, shipping_address),
         shipping_apt = COALESCE(:shippingApt, shipping_apt),
         shipping_city = COALESCE(:shippingCity, shipping_city),
         shipping_state = COALESCE(:shippingState, shipping_state),
         shipping_zip = COALESCE(:shippingZip, shipping_zip)
     WHERE id = :id`,
    {
      id: patient.id,
      firstName: input.firstName ?? null,
      lastName: input.lastName ?? null,
      phone: input.phone ?? null,
      shippingAddress: input.shippingAddress ?? null,
      shippingApt: input.shippingApt ?? null,
      shippingCity: input.shippingCity ?? null,
      shippingState: input.shippingState ?? null,
      shippingZip: input.shippingZip ?? null,
    }
  );
  if (input.firstName || input.lastName) {
    const next = await query(`SELECT first_name, last_name FROM patients WHERE id = :id LIMIT 1`, {
      id: patient.id,
    });
    await query(`UPDATE users SET full_name = :fullName WHERE id = :userId`, {
      userId,
      fullName: `${next[0].first_name} ${next[0].last_name}`.trim(),
    });
  }
  return getMyProfile(userId);
}
