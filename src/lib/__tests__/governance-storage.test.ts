import { describe, it, expect } from 'vitest';
import {
  parseAllowedOutlets,
  serializeAllowedOutlets,
  resolveAuthorizedBranch,
} from '../permissions';
import { buildRawReportStorageKey } from '../storage';
import { resolveCanonicalOutlet, type OutletRecord } from '../outlets';

describe('Multi-Outlet RBAC (resolveAuthorizedBranch)', () => {
  it('allows superadmin and admin to access any outlet', () => {
    expect(resolveAuthorizedBranch(['Greenville'], 'Kemang', 'admin')).toEqual({
      allowed: true,
      branch: 'Kemang',
    });
    expect(resolveAuthorizedBranch(['Greenville'], undefined, 'superadmin')).toEqual({
      allowed: true,
      branch: undefined,
    });
  });

  it('clamps scoped staff with no branch param to their first assigned outlet', () => {
    expect(resolveAuthorizedBranch(['Greenville'], undefined, 'staff')).toEqual({
      allowed: true,
      branch: 'Greenville',
    });
    expect(resolveAuthorizedBranch(['Greenville'], 'all', 'staff')).toEqual({
      allowed: true,
      branch: 'Greenville',
    });
  });

  it('rejects scoped staff requesting an unassigned outlet', () => {
    const res = resolveAuthorizedBranch(['Greenville'], 'Kemang', 'staff');
    expect(res.allowed).toBe(false);
  });

  it('parses and serializes allowed_outlets JSON safely', () => {
    expect(parseAllowedOutlets(null)).toEqual(['*']);
    expect(parseAllowedOutlets('["Greenville","Kemang"]')).toEqual(['Greenville', 'Kemang']);
    expect(serializeAllowedOutlets([' Greenville ', 'Greenville', ''])).toBe('["Greenville"]');
  });
});

describe('Storage Key Builder', () => {
  it('builds deterministic <fileType>/<YYYY-MM>/<canonicalName> keys', () => {
    expect(
      buildRawReportStorageKey('klikit_orders', 'klikit_orders_2026-12-01_to_2026-12-15.csv', '2026-12-01')
    ).toBe('klikit_orders/2026-12/klikit_orders_2026-12-01_to_2026-12-15.csv');
  });
});

describe('Canonical Outlet Alias Resolution', () => {
  const outlets: OutletRecord[] = [
    {
      outletId: 'OUT-GREENVILLE',
      name: 'Greenville',
      code: 'GRV',
      address: 'Jakarta Barat',
      isCentralKitchen: false,
      isActive: true,
      aliases: ['Tyfel Coffee Greenville', 'Herbox Greenville'],
      createdAt: '',
      updatedAt: '',
    },
  ];

  it('resolves exact name, code, and alias matches', () => {
    expect(resolveCanonicalOutlet('Tyfel Coffee Greenville', outlets)?.outletId).toBe('OUT-GREENVILLE');
    expect(resolveCanonicalOutlet('GRV', outlets)?.outletId).toBe('OUT-GREENVILLE');
    expect(resolveCanonicalOutlet('Herbox - Greenville', outlets)?.outletId).toBe('OUT-GREENVILLE');
    expect(resolveCanonicalOutlet('Unknown Outlet', outlets)).toBeNull();
  });
});
