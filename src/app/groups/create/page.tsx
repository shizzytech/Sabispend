import Header from "@/components/header";
import { CreateGroupForm } from "@/components/create-group-form";
import { FullAccountRequiredCard } from "@/components/full-account-required";
import { getCurrentSessionContext, requireAuthUser } from "@/lib/auth/require-user";

export default async function CreateGroupPage() {
  const sessionCtx = await getCurrentSessionContext();

  if (sessionCtx && sessionCtx.authMethod !== 'supabase_auth') {
    return (
      <div className="flex min-h-screen w-full flex-col">
        <Header />
        <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col justify-center bg-background p-4 md:p-10">
          <FullAccountRequiredCard
            featureName="Create a New Group"
            description="Guest members can view and leave the groups they joined via invite. Complete full account setup to create and administer your own Rotational Ajo, Accumulated Savings, or Shared Expense groups."
          />
        </main>
      </div>
    );
  }

  await requireAuthUser();

  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="mx-auto w-full max-w-4xl">
            <h1 className="font-headline text-3xl md:text-4xl mb-6">Create a New Group</h1>
            <CreateGroupForm />
        </div>
      </main>
    </div>
  );
}
