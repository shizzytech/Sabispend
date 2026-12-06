import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Checks on the server whether a canonical user ID has admin/owner permissions
 * for the specified group.
 */
export async function isGroupAdmin(
  supabase: SupabaseClient,
  groupId: string,
  userId: string
): Promise<boolean> {
  const [{ data: group }, { data: membership }] = await Promise.all([
    supabase.from('groups').select('owner_id').eq('id', groupId).maybeSingle(),
    supabase
      .from('group_members')
      .select('role')
      .eq('group_id', groupId)
      .eq('user_id', userId)
      .eq('role', 'owner')
      .maybeSingle(),
  ]);

  if (!group) {
    return false;
  }

  return group.owner_id === userId || membership?.role === 'owner';
}
