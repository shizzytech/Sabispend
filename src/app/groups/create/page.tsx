import Header from "@/components/header";
import { CreateGroupForm } from "@/components/create-group-form";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function CreateGroupPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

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
