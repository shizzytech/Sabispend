import Header from "@/components/header";
import { AddExpenseForm } from "@/components/add-expense-form";
import { notFound } from "next/navigation";
import { requireParticipant } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/server";

export default async function AddExpensePage({ params }: { params: { groupId: string } }) {
  const participant = await requireParticipant();
  const supabase = createClient();

  // Membership check
  const { count: memberCheck } = await supabase
    .from('group_members')
    .select('*', { count: 'exact', head: true })
    .eq('group_id', params.groupId)
    .eq('participant_id', participant.id);

  if (memberCheck === 0) {
    notFound();
  }

  const { data: groupData, error } = await supabase
    .from('groups')
    .select(`
        id,
        name,
        group_members (
            participants ( id, display_name )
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
        id: m.participants!.id,
        name: m.participants!.display_name || 'Unknown User',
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
