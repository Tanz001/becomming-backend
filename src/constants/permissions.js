export const MODULES = [
  'providers',
  'pharmacies',
  'products',
  'patients',
  'orders',
  'leads',
  'partners',
  'messenger',
  'payments',
  'settings',
];

export const ACTIONS = ['view', 'create', 'edit', 'delete'];

export function permissionKey(module, action) {
  return `${module}:${action}`;
}
