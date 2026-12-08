import Header from "@/components/header";
import { AddExpenseForm } from "@/components/add-expense-form";
import { FullAccountRequiredCard } from "@/components/full-account-required";
import { notFound } from "next/navigation";
import { getCurrentSessionContext, requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";

export default async function AddExpensePage({ params }: { params: { groupId: string } }) {
  const user = await requireUser();
  const sessionCtx = await getCurrentSessionContext();

  if (sessionCtx?.authMethod !== 'supabase_auth') {
    return (
      <div className="flex min-h-screen w-full flex-col">
        <Header />
        <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col justify-center bg-background p-4 md:p-10">
          <FullAccountRequiredCard
            featureName="Add Group Expenses"
            description="Guest members can view the groups they joined, track their balances, and leave from their Guest Profile. Complete full account setup to create new shared expenses."
            backHref={`/groups/${params.groupId}`}
            backLabel="Back to Group"
          />
        </main>
      </div>
    );
  }

  const supabase = createClient();

  // Membership check
  const { count: memberCheck } = await supabase
    .from('group_members')
    .select('*', { count: 'exact', head: true })
    .eq('group_id', params.groupId)
    .eq('user_id', user.id);

  if (memberCheck === 0) {
    notFound();
  }

  const { data: groupData, error } = await supabase
    .from('groups')
    .select(`
        id,
        name,
        group_members (
            users ( id, display_name )
        )
    `)
    .eq('id', params.groupId)
    .single();

  if (error || !groupData) {
    notFound();
  }

  // The form component expects a simpler structure for members.
  const group = {
    id: groupData.id,
    name: groupData.name,
    members: groupData.group_members.map(m => ({
        id: m.users!.id,
        name: m.users!.display_name || 'Unknown User',
        avatarUrl: '', // Not needed for this form
        email: '' // Not needed for this form
    }))
  };
  
  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="mx-auto w-full max-w-2xl">
            <div className="text-center mb-8">
                <h1 className="font-headline text-3xl md:text-4xl">Add Expense in "{group.name}"</h1>
                <p className="text-muted-foreground mt-2">Log what was paid for and how to share the cost, for clarity.</p>
            </div>
            <AddExpenseForm group={group} />
        </div>
      </main>
    </div>
  );
}
