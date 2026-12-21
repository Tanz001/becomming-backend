import { v4 as uuid } from 'uuid';
import { query, withTransaction } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';
import { getPublicStorefront } from '../storefronts/storefronts.service.js';
import { ensurePatientForUser } from '../patientPortal/patientPortal.service.js';
import {
  capturePayPalOrder,
  createPayPalOrder,
  paypalPublicConfig,
} from '../../integrations/paypal/client.js';

const QUARTERLY_DISCOUNT = 0.15;
const PROMO_CODES = { BECOME10: 0.1 };

const STATE_CODES = {
  Alabama: 'AL',
  Alaska: 'AK',
  Arizona: 'AZ',
  Arkansas: 'AR',
  California: 'CA',
  Colorado: 'CO',
  Connecticut: 'CT',
  Delaware: 'DE',
  'District of Columbia': 'DC',
  Florida: 'FL',
  Georgia: 'GA',
  Hawaii: 'HI',
  Idaho: 'ID',
  Illinois: 'IL',
  Indiana: 'IN',
  Iowa: 'IA',
  Kansas: 'KS',
  Kentucky: 'KY',
  Louisiana: 'LA',
  Maine: 'ME',
  Maryland: 'MD',
  Massachusetts: 'MA',
  Michigan: 'MI',
  Minnesota: 'MN',
  Mississippi: 'MS',
  Missouri: 'MO',
  Montana: 'MT',
  Nebraska: 'NE',
  Nevada: 'NV',
  'New Hampshire': 'NH',
  'New Jersey': 'NJ',
  'New Mexico': 'NM',
  'New York': 'NY',
  'North Carolina': 'NC',
  'North Dakota': 'ND',
  Ohio: 'OH',
  Oklahoma: 'OK',
  Oregon: 'OR',
  Pennsylvania: 'PA',
  'Rhode Island': 'RI',
  'South Carolina': 'SC',
  'South Dakota': 'SD',
  Tennessee: 'TN',
  Texas: 'TX',
  Utah: 'UT',
  Vermont: 'VT',
  Virginia: 'VA',
  Washington: 'WA',
  'West Virginia': 'WV',
  Wisconsin: 'WI',
  Wyoming: 'WY',
};

function money(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function moneyStr(value) {
  return money(value).toFixed(2);
}

function planMonthlyPrice(monthlyPrice, plan) {
  if (plan === 'quarterly') return Math.round(monthlyPrice * (1 - QUARTERLY_DISCOUNT));
  return monthlyPrice;
}

function planChargePrice(monthlyPrice, plan) {
  if (plan === 'quarterly') return planMonthlyPrice(monthlyPrice, 'quarterly') * 3;
  return monthlyPrice;
}

function stateCode(state) {
  const trimmed = String(state || '').trim();
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase();
  return STATE_CODES[trimmed] || trimmed.slice(0, 2).toUpperCase();
}

function makeOrderNumber() {
  return `BCM-${Date.now().toString().slice(-8)}${Math.floor(Math.random() * 90 + 10)}`;
}

function mapPublicOrder(order, items) {
  return {
    id: order.id,
    orderNumber: order.order_number,
    status: order.status,
    createdAt: order.created_at,
    paidAt: order.paid_at,
    affiliateId: order.affiliate_id || null,
    patientId: order.patient_id || null,
    purchaseChannel: order.purchase_channel || (order.affiliate_id ? 'storefront' : 'landing'),
    subtotal: Number(order.subtotal),
    discount: Number(order.discount),
    shipping: Number(order.shipping_amount),
    total: Number(order.total),
    promoCode: order.promo_code,
    paypalOrderId: order.paypal_order_id,
    paypalCaptureId: order.paypal_capture_id,
    customer: {
      firstName: order.customer_first_name,
      lastName: order.customer_last_name,
      email: order.customer_email,
      phone: order.customer_phone,
      address: order.shipping_address,
      apt: order.shipping_apt || '',
      city: order.shipping_city,
      state: order.shipping_state,
      zip: order.shipping_zip,
    },
    items: items.map((item) => ({
      productId: item.product_id,
      name: item.product_name,
      categoryLabel: item.category_label,
      plan: item.plan,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      lineTotal: Number(item.line_total),
    })),
  };
}

async function loadOrderByPayPalId(paypalOrderId) {
  const orders = await query('SELECT * FROM orders WHERE paypal_order_id = :paypalOrderId LIMIT 1', {
    paypalOrderId,
  });
  const order = orders[0];
  if (!order) return null;
  const items = await query('SELECT * FROM order_items WHERE order_id = :orderId', { orderId: order.id });
  return { order, items };
}

async function priceCart(affiliateId, items, promoCode) {
  const assigned = await query(
    `SELECT p.id, p.name, p.category, p.base_price, p.monthly_price, p.heroship_clinic_price,
            ap.custom_price
     FROM affiliate_products ap
     JOIN products p ON p.id = ap.product_id
     WHERE ap.affiliate_id = :affiliateId
       AND ap.enabled = 1
       AND p.is_active = 1`,
    { affiliateId }
  );
  const catalog = new Map(assigned.map((row) => [row.id, row]));

  const priced = items.map((item) => {
    const product = catalog.get(item.productId);
    if (!product) {
      throw new ApiError(400, 'One or more products are not assigned to this storefront');
    }
    const monthlyPrice = Number(
      product.custom_price != null
        ? product.custom_price
        : product.base_price ?? product.monthly_price ?? product.heroship_clinic_price ?? 0
    );
    const baseMonthly = Number(
      product.base_price ?? product.monthly_price ?? product.heroship_clinic_price ?? 0
    );
    const unitPrice = money(planChargePrice(monthlyPrice, item.plan));
    const baseUnitPrice = money(planChargePrice(baseMonthly, item.plan));
    const quantity = Number(item.quantity);
    return {
      productId: product.id,
      name: product.name,
      categoryLabel: product.category || 'Treatment',
      plan: item.plan,
      quantity,
      unitPrice,
      baseUnitPrice,
      lineTotal: money(unitPrice * quantity),
    };
  });

  const subtotal = money(priced.reduce((sum, item) => sum + item.lineTotal, 0));
  const normalizedPromo = String(promoCode || '')
    .trim()
    .toUpperCase();
  const discountRate = PROMO_CODES[normalizedPromo] || 0;
  const discount = money(subtotal * discountRate);
  const shipping = 0;
  const total = money(Math.max(0, subtotal - discount + shipping));

  if (total <= 0) {
    throw new ApiError(400, 'Order total must be greater than zero');
  }

  return {
    items: priced,
    subtotal,
    discount,
    shipping,
    total,
    promoCode: discountRate ? normalizedPromo : null,
  };
}

function applyPromo(priced, promoCode) {
  const subtotal = money(priced.reduce((sum, item) => sum + item.lineTotal, 0));
  const normalizedPromo = String(promoCode || '')
    .trim()
    .toUpperCase();
  const discountRate = PROMO_CODES[normalizedPromo] || 0;
  const discount = money(subtotal * discountRate);
  const shipping = 0;
  const total = money(Math.max(0, subtotal - discount + shipping));

  if (total <= 0) {
    throw new ApiError(400, 'Order total must be greater than zero');
  }

  return {
    items: priced,
    subtotal,
    discount,
    shipping,
    total,
    promoCode: discountRate ? normalizedPromo : null,
  };
}

async function priceDirectCart(items, promoCode) {
  const ids = items.map((item) => item.productId);
  const placeholders = ids.map((_, i) => `:id${i}`).join(', ');
  const rows = await query(
    `SELECT id, name, category, base_price, monthly_price, heroship_clinic_price
     FROM products
     WHERE is_active = 1
       AND id IN (${placeholders})`,
    Object.fromEntries(ids.map((id, i) => [`id${i}`, id]))
  );
  const catalog = new Map(rows.map((row) => [row.id, row]));

  const priced = items.map((item) => {
    const product = catalog.get(item.productId);
    if (!product) {
      throw new ApiError(400, 'One or more products are not available');
    }
    const baseMonthly = Number(
      product.base_price ?? product.monthly_price ?? product.heroship_clinic_price ?? 0
    );
    const unitPrice = money(planChargePrice(baseMonthly, item.plan));
    const quantity = Number(item.quantity);
    return {
      productId: product.id,
      name: product.name,
      categoryLabel: product.category || 'Treatment',
      plan: item.plan,
      quantity,
      unitPrice,
      baseUnitPrice: unitPrice,
      lineTotal: money(unitPrice * quantity),
    };
  });

  return applyPromo(priced, promoCode);
}

async function resolveCheckoutContext(input, patient) {
  const store = String(input.store || '').trim();
  const host = String(input.host || '').trim();
  const wantsStorefront = Boolean(store || host) || input.channel === 'storefront';

  if (wantsStorefront) {
    const storefront = await getPublicStorefront({ subdomain: store, host });
    return {
      affiliateId: storefront.affiliateId,
      channel: 'storefront',
      brandName: storefront.branding.brandName || 'Storefront',
      storefront,
    };
  }

  if (patient.signup_source === 'storefront' && patient.signup_affiliate_id) {
    const rows = await query(
      `SELECT a.id, a.name, a.status, s.brand_name
       FROM affiliates a
       LEFT JOIN affiliate_storefronts s ON s.affiliate_id = a.id
       WHERE a.id = :id
       LIMIT 1`,
      { id: patient.signup_affiliate_id }
    );
    const affiliate = rows[0];
    if (affiliate && affiliate.status === 'Active') {
      return {
        affiliateId: affiliate.id,
        channel: 'storefront',
        brandName: affiliate.brand_name || affiliate.name || 'Storefront',
        storefront: null,
      };
    }
  }

  return {
    affiliateId: null,
    channel: 'landing',
    brandName: 'Becoming',
    storefront: null,
  };
}

export function getCheckoutConfig() {
  return paypalPublicConfig();
}

export async function createCheckoutPayPalOrder(input, user) {
  if (!user?.id) throw new ApiError(401, 'Create a patient account to buy products');
  const patient = await ensurePatientForUser(user.id);
  const context = await resolveCheckoutContext(input, patient);
  const priced = context.affiliateId
    ? await priceCart(context.affiliateId, input.items, input.promoCode)
    : await priceDirectCart(input.items, input.promoCode);
  const orderId = uuid();
  const orderNumber = makeOrderNumber();
  const customer = {
    ...input.customer,
    email: String(patient.email || user.email).toLowerCase(),
    firstName: input.customer.firstName || patient.first_name,
    lastName: input.customer.lastName || patient.last_name,
  };

  await withTransaction(async (connection) => {
    const baseParams = {
      id: orderId,
      orderNumber,
      affiliateId: context.affiliateId,
      patientId: patient.id,
      purchaseChannel: context.channel,
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.email,
      phone: customer.phone,
      address: customer.address,
      apt: customer.apt || null,
      city: customer.city,
      state: customer.state,
      zip: customer.zip,
      subtotal: priced.subtotal,
      discount: priced.discount,
      shipping: priced.shipping,
      total: priced.total,
      promoCode: priced.promoCode,
    };
    try {
      await connection.execute(
        `INSERT INTO orders (
          id, order_number, affiliate_id, patient_id, purchase_channel, status,
          customer_first_name, customer_last_name, customer_email, customer_phone,
          shipping_address, shipping_apt, shipping_city, shipping_state, shipping_zip,
          subtotal, discount, shipping_amount, total, promo_code, currency
        ) VALUES (
          :id, :orderNumber, :affiliateId, :patientId, :purchaseChannel, 'pending_payment',
          :firstName, :lastName, :email, :phone,
          :address, :apt, :city, :state, :zip,
          :subtotal, :discount, :shipping, :total, :promoCode, 'USD'
        )`,
        baseParams
      );
    } catch (err) {
      if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
      throw new ApiError(503, 'Apply migration 013_patient_signup.sql before patient checkout');
    }

    for (const item of priced.items) {
      const itemParams = {
        id: uuid(),
        orderId,
        productId: item.productId,
        productName: item.name,
        categoryLabel: item.categoryLabel,
        plan: item.plan,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        baseUnitPrice: item.baseUnitPrice,
        lineTotal: item.lineTotal,
      };
      try {
        await connection.execute(
          `INSERT INTO order_items (
            id, order_id, product_id, product_name, category_label, plan, quantity, unit_price, base_unit_price, line_total
          ) VALUES (
            :id, :orderId, :productId, :productName, :categoryLabel, :plan, :quantity, :unitPrice, :baseUnitPrice, :lineTotal
          )`,
          itemParams
        );
      } catch (err) {
        if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
        await connection.execute(
          `INSERT INTO order_items (
            id, order_id, product_id, product_name, category_label, plan, quantity, unit_price, line_total
          ) VALUES (
            :id, :orderId, :productId, :productName, :categoryLabel, :plan, :quantity, :unitPrice, :lineTotal
          )`,
          itemParams
        );
      }
    }
  });

  const paypalItems = priced.items.map((item) => ({
    name: item.name.slice(0, 127),
    quantity: String(item.quantity),
    unit_amount: { currency_code: 'USD', value: moneyStr(item.unitPrice) },
    category: 'PHYSICAL_GOODS',
  }));

  const amount = {
    currency_code: 'USD',
    value: moneyStr(priced.total),
    breakdown: {
      item_total: { currency_code: 'USD', value: moneyStr(priced.subtotal) },
      shipping: { currency_code: 'USD', value: moneyStr(priced.shipping) },
      ...(priced.discount > 0
        ? { discount: { currency_code: 'USD', value: moneyStr(priced.discount) } }
        : {}),
    },
  };

  try {
    const paypalOrder = await createPayPalOrder(
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: orderNumber,
            custom_id: orderId,
            invoice_id: orderNumber,
            description: `${context.brandName} order ${orderNumber}`.slice(0, 127),
            amount,
            items: paypalItems,
            shipping: {
              name: {
                full_name: `${customer.firstName} ${customer.lastName}`.slice(0, 300),
              },
              address: {
                address_line_1: customer.address.slice(0, 300),
                address_line_2: customer.apt ? customer.apt.slice(0, 300) : undefined,
                admin_area_2: customer.city.slice(0, 120),
                admin_area_1: stateCode(customer.state),
                postal_code: customer.zip.slice(0, 60),
                country_code: 'US',
              },
            },
          },
        ],
        payer: {
          email_address: customer.email,
          name: {
            given_name: customer.firstName.slice(0, 140),
            surname: customer.lastName.slice(0, 140),
          },
        },
        application_context: {
          brand_name: String(context.brandName || 'Becoming').slice(0, 127),
          shipping_preference: 'SET_PROVIDED_ADDRESS',
          user_action: 'PAY_NOW',
        },
      },
      orderId
    );

    await query('UPDATE orders SET paypal_order_id = :paypalOrderId WHERE id = :id', {
      paypalOrderId: paypalOrder.id,
      id: orderId,
    });

    return {
      orderId,
      orderNumber,
      paypalOrderId: paypalOrder.id,
      total: priced.total,
      currency: 'USD',
    };
  } catch (err) {
    await query(`UPDATE orders SET status = 'failed' WHERE id = :id`, { id: orderId });
    throw err;
  }
}

export async function captureCheckoutPayPalOrder(paypalOrderId) {
  const existing = await loadOrderByPayPalId(paypalOrderId);
  if (!existing) throw new ApiError(404, 'Checkout order not found');

  if (existing.order.status === 'paid') {
    return mapPublicOrder(existing.order, existing.items);
  }
  if (existing.order.status !== 'pending_payment') {
    throw new ApiError(409, 'This order can no longer be captured');
  }

  const captured = await capturePayPalOrder(paypalOrderId, `capture-${existing.order.id}`);
  const capture = captured?.purchase_units?.[0]?.payments?.captures?.[0];
  const captureStatus = capture?.status || captured?.status;
  const paidAmount = Number(capture?.amount?.value || 0);

  if (captured.status !== 'COMPLETED' || captureStatus !== 'COMPLETED') {
    await query(`UPDATE orders SET status = 'failed' WHERE id = :id`, { id: existing.order.id });
    throw new ApiError(402, 'PayPal payment was not completed');
  }

  if (money(paidAmount) !== money(existing.order.total)) {
    throw new ApiError(409, 'Captured PayPal amount does not match the order total');
  }

  await query(
    `UPDATE orders
     SET status = 'paid',
         paypal_capture_id = :captureId,
         paid_at = UTC_TIMESTAMP()
     WHERE id = :id AND status = 'pending_payment'`,
    { captureId: capture.id, id: existing.order.id }
  );

  const refreshed = await loadOrderByPayPalId(paypalOrderId);
  try {
    const { syncPatientFromOrder } = await import('../patientPortal/patientPortal.service.js');
    await syncPatientFromOrder(refreshed.order);
  } catch {
    // Patient profile sync should not block a completed payment.
  }
  return mapPublicOrder(refreshed.order, refreshed.items);
}
