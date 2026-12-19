import { query } from '../../config/db.js';
import { ApiError } from '../../utils/ApiError.js';

const DEFAULTS = {
  affiliateSetupFee: 1000,
  affiliateMonthlyFee: 500,
};

function money(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function isMissingTable(err) {
  return err?.code === 'ER_NO_SUCH_TABLE';
}

async function readSettingsMap() {
  try {
    const rows = await query(`SELECT setting_key, setting_value FROM platform_settings`);
    return new Map(rows.map((row) => [row.setting_key, row.setting_value]));
  } catch (err) {
    if (isMissingTable(err)) return new Map();
    throw err;
  }
}

export async function getAffiliateFees() {
  const map = await readSettingsMap();
  return {
    setupFee: money(map.get('affiliate_setup_fee') ?? DEFAULTS.affiliateSetupFee),
    monthlyFee: money(map.get('affiliate_monthly_fee') ?? DEFAULTS.affiliateMonthlyFee),
  };
}

export async function updateAffiliateFees({ setupFee, monthlyFee }) {
  const nextSetup = money(setupFee);
  const nextMonthly = money(monthlyFee);
  if (nextSetup < 0 || nextMonthly < 0) {
    throw new ApiError(400, 'Fees cannot be negative');
  }

  try {
    await query(
      `INSERT INTO platform_settings (setting_key, setting_value)
       VALUES ('affiliate_setup_fee', :setupFee)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      { setupFee: nextSetup.toFixed(2) }
    );
    await query(
      `INSERT INTO platform_settings (setting_key, setting_value)
       VALUES ('affiliate_monthly_fee', :monthlyFee)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      { monthlyFee: nextMonthly.toFixed(2) }
    );
  } catch (err) {
    if (isMissingTable(err)) {
      throw new ApiError(503, 'Apply migration 009_affiliate_pricing_fees.sql before saving fees');
    }
    throw err;
  }

  return getAffiliateFees();
}
