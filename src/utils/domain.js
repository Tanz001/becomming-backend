export function normalizeDomain(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^www\./, '');
}

export function storefrontRootDomain() {
  return String(process.env.STOREFRONT_ROOT_DOMAIN || 'becoming.health')
    .trim()
    .toLowerCase()
    .replace(/^\.+/, '');
}
