import { createPrivilegedServerClient } from '@/lib/supabase/admin';
import { computePhoneLookupHashes } from '@/lib/auth/guest-identity';
import {
  getPlatformAdminSession,
  recordPlatformAdminAuditLog,
  type PlatformAdminSession,
} from '@/lib/platform-admin/auth';
import { maskPhoneNumber } from '@/lib/platform-admin/format';
import {
  canAccessSection,
  type ControlCentreSection,
  type PlatformAdminRole,
} from '@/lib/platform-admin/rbac';
import { fetchPlatformMemberDetail } from '@/lib/platform-admin/member-detail';
import { fetchPlatformGroupDetail } from '@/lib/platform-admin/group-detail';
import {
  fetchFinancialInvestigationDetail,
  fetchFinancialOperationsMonitors,
} from '@/lib/platform-admin/financial-ops';
import {
  fetchDisputeInvestigationDetail,
  fetchDisputesDashboardData,
} from '@/lib/platform-admin/disputes-ops';
import { fetchSupportDeskTicketDetail } from '@/lib/platform-admin/support-desk';
import { fetchIdentityRecoveryInvestigation } from '@/lib/platform-admin/identity-recovery';
import {
  fetchInvitationDashboardData,
  fetchInvitationDetail,
} from '@/lib/platform-admin/invites-ops';
import { fetchNotificationsDashboardData } from '@/lib/platform-admin/notifications-ops';
import { fetchSystemHealthDiagnostics } from '@/lib/platform-admin/system-health-ops';
import { fetchUserExperienceDiagnostics } from '@/lib/platform-admin/assisted-support';
import { getPlatformConfig } from '@/lib/platform-config/service';

/**
 * Platform Administration Service Layer
 *
 * Architectural bridge between the Control Centre UI and Supabase:
 * 1. Verifies administrator authentication (`getPlatformAdminSession`).
 * 2. Enforces per-module RBAC (`canAccessSection` / `allowedRoles`).
 * 3. Executes narrowly scoped privileged queries (`createPrivilegedServerClient`) server-side.
 * 4. Filters and masks sensitive fields (e.g., phone numbers, bank/recovery secrets) before returning.
 * 5. Records administrative inspections/access in `platform_admin_audit_logs` where warranted.
 */

export interface AdminServiceContext {
  admin?: PlatformAdminSession;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authorizeAdminServiceCall(options: {
  requiredSection: ControlCentreSection;
  allowedRoles?: PlatformAdminRole[];
  context?: AdminServiceContext;
  auditReadAction?: {
    action: string;
    targetType: string;
    targetId: string;
    reason: string;
  };
}): Promise<PlatformAdminSession> {
  let admin = options.context?.admin;
  if (!admin) {
    const session = await getPlatformAdminSession();
    if (session.status !== 'authorized') {
      throw new Error('Unauthorized: Valid Platform Administrator session required.');
    }
    admin = session.admin;
  }

  if (!canAccessSection(admin.role, options.requiredSection)) {
    throw new Error(
      `Forbidden: Role "${admin.role}" cannot access "${options.requiredSection}" services.`
    );
  }

  if (options.allowedRoles && !options.allowedRoles.includes(admin.role)) {
    throw new Error(
      `Forbidden: Operation requires ${options.allowedRoles.join(' or ')} role.`
    );
  }

  if (options.auditReadAction) {
    await recordPlatformAdminAuditLog({
      admin,
      action: options.auditReadAction.action,
      targetType: options.auditReadAction.targetType,
      targetId: options.auditReadAction.targetId,
      reason: options.auditReadAction.reason,
    });
  }

  return admin;
}

export interface AdminUserSearchResult {
  id: string;
  displayName: string;
  maskedPhone: string | null;
  accountType: 'Registered' | 'Guest';
  createdAt: string;
}

export const adminUsers = {
  /**
   * Searches SabiSpend users by display name, raw/normalized phone number (`phone_hash`),
   * or internal UUID without exposing unmasked PII or raw credentials.
   */
  async search(
    input: { query: string; limit?: number },
    context?: AdminServiceContext
  ): Promise<AdminUserSearchResult[]> {
    await authorizeAdminServiceCall({
      requiredSection: 'users',
      context,
    });

    const query = input.query.trim();
    if (query.length < 2) return [];

    const db = createPrivilegedServerClient();
    const limit = Math.max(1, Math.min(25, Number(input.limit || 8)));
    const escaped = query.replace(/[,%()]/g, ' ').trim();
    const isUuid = UUID_REGEX.test(query);
    const phoneHashes = computePhoneLookupHashes(query);

    const orClauses: string[] = [];
    if (isUuid) {
      orClauses.push(`id.eq.${query}`, `auth_id.eq.${query}`);
    } else {
      if (escaped) {
        orClauses.push(
          `display_name.ilike.%${escaped}%`,
          `phone_number.ilike.%${escaped}%`
        );
      }
      if (phoneHashes && phoneHashes.candidateHashes.length > 0) {
        orClauses.push(
          ...phoneHashes.candidateHashes.map((h) => `phone_hash.eq.${h}`)
        );
      }
    }

    if (orClauses.length === 0) return [];

    const { data } = await db
      .from('users')
      .select('id, auth_id, display_name, phone_number, created_at')
      .or(orClauses.join(','))
      .order('created_at', { ascending: false })
      .limit(limit);

    return (data || []).map((u) => ({
      id: u.id,
      displayName: u.display_name || 'Unnamed Member',
      maskedPhone: maskPhoneNumber(u.phone_number),
      accountType: u.auth_id ? 'Registered' : 'Guest',
      createdAt: u.created_at,
    }));
  },

  async getProfile(userId: string, context?: AdminServiceContext) {
    const admin = await authorizeAdminServiceCall({
      requiredSection: 'users',
      context,
    });
    return fetchPlatformMemberDetail(userId, { viewerRole: admin.role });
  },

  async investigateExperience(userId: string, context?: AdminServiceContext) {
    const admin = await authorizeAdminServiceCall({
      requiredSection: 'users',
      context,
    });
    return fetchUserExperienceDiagnostics({
      targetUserId: userId,
      adminAuthId: admin.authUser.id,
    });
  },
};

export const adminGroups = {
  async getProfile(groupId: string, context?: AdminServiceContext) {
    const admin = await authorizeAdminServiceCall({
      requiredSection: 'groups',
      context,
    });
    return fetchPlatformGroupDetail(groupId, { viewerRole: admin.role });
  },
};

export const adminFinancial = {
  async getMonitors(context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'contributions',
      context,
    });
    return fetchFinancialOperationsMonitors();
  },

  async getContributionInvestigation(
    source: 'rotational' | 'savings',
    contributionId: string,
    context?: AdminServiceContext
  ) {
    await authorizeAdminServiceCall({
      requiredSection: 'contributions',
      context,
    });
    return fetchFinancialInvestigationDetail(source, contributionId);
  },

  async getDisputeList(context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'disputes',
      context,
    });
    return fetchDisputesDashboardData();
  },

  async getDisputeInvestigation(
    kind: 'default' | 'case',
    id: string,
    context?: AdminServiceContext
  ) {
    await authorizeAdminServiceCall({
      requiredSection: 'disputes',
      context,
    });
    return fetchDisputeInvestigationDetail(kind, id);
  },
};

export const adminSupport = {
  async listTickets(context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'support',
      context,
    });
    const db = createPrivilegedServerClient();
    const { data } = await db
      .from('support_tickets')
      .select('id, ticket_number, subject, category, priority, status, assigned_admin_email, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    return data || [];
  },

  async getTicket(ticketId: string, context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'support',
      context,
    });
    return fetchSupportDeskTicketDetail(ticketId);
  },
};

export const adminRecovery = {
  async getInvestigation(userId: string, context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'recovery',
      context,
    });
    return fetchIdentityRecoveryInvestigation(userId);
  },
};

export const adminInvitations = {
  async getDashboard(context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'invitations',
      context,
    });
    return fetchInvitationDashboardData();
  },

  async getDetail(inviteId: string, context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'invitations',
      context,
    });
    return fetchInvitationDetail(inviteId);
  },
};

export const adminNotifications = {
  async getDashboard(context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'notifications',
      context,
    });
    return fetchNotificationsDashboardData();
  },
};

export const adminConfig = {
  async getRuntimeConfig(context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'config',
      context,
    });
    return getPlatformConfig();
  },
};

export const adminSystemHealth = {
  async getDiagnostics(context?: AdminServiceContext) {
    await authorizeAdminServiceCall({
      requiredSection: 'health',
      context,
    });
    return fetchSystemHealthDiagnostics();
  },
};

export const platformAdminServices = {
  users: adminUsers,
  groups: adminGroups,
  financial: adminFinancial,
  support: adminSupport,
  recovery: adminRecovery,
  invitations: adminInvitations,
  notifications: adminNotifications,
  config: adminConfig,
  systemHealth: adminSystemHealth,
};
