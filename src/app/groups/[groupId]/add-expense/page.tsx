import Header from "@/components/header";
import { AddExpenseForm } from "@/components/add-expense-form";
import { getGroupById } from "@/lib/data";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/require-user";

export default async function AddExpensePage({ params }: { params: { groupId: string } }) {
  await requireUser();

  const group = getGroupById(params.groupId);

  if (!group) {
    notFound();
  }
  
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
