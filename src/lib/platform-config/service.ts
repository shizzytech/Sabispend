import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { isTableMissingError } from '@/lib/platform-admin/auth';
import {
  CONFIG_DB_KEY_MAP,
  sanitizeAccountConfig,
  sanitizeContributionConfig,
  sanitizeInvitationConfig,
  sanitizeMaintenanceConfig,
  sanitizeSupportConfig,
  type ConfigSectionKey,
  type PlatformConfigSnapshot,
  type PlatformConfigState,
} from '@/lib/platform-config/schema';

export * from '@/lib/platform-config/schema';

/**
 * Central Configuration Service: loads typed operational settings from `platform_settings`,
 * safely falling back to code defaults when unseeded or pre-migration.
 */
export async function getPlatformConfig(): Promise<PlatformConfigSnapshot> {
  const db = createPrivilegedServerClient();
  const { data, error } = await db
    .from('platform_settings')
    .select('key, value, updated_by, updated_at');

  const tableReady = !isTableMissingError(error);
  const rows = tableReady ? data || [] : [];
  const byKey = new Map(rows.map((r) => [r.key, r]));

  const updatedMeta: PlatformConfigSnapshot['updatedMeta'] = {};
  (Object.keys(CONFIG_DB_KEY_MAP) as ConfigSectionKey[]).forEach((section) => {
    const row = byKey.get(CONFIG_DB_KEY_MAP[section]);
    if (row) {
      updatedMeta[section] = {
        updatedBy: row.updated_by || null,
        updatedAt: row.updated_at || null,
      };
    }
  });

  const config: PlatformConfigState = {
    account: sanitizeAccountConfig(byKey.get(CONFIG_DB_KEY_MAP.account)?.value),
    invitations: sanitizeInvitationConfig(byKey.get(CONFIG_DB_KEY_MAP.invitations)?.value),
    contributions: sanitizeContributionConfig(
      byKey.get(CONFIG_DB_KEY_MAP.contributions)?.value
    ),
    support: sanitizeSupportConfig(byKey.get(CONFIG_DB_KEY_MAP.support)?.value),
    maintenance: sanitizeMaintenanceConfig(
      byKey.get(CONFIG_DB_KEY_MAP.maintenance)?.value,
      byKey.get('maintenance_mode')?.value
    ),
  };

  return {
    tableReady,
    config,
    updatedMeta,
  };
}
