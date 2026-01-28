import Header from '@/components/header';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { groups, getBalances, currentUser, users } from '@/lib/data';
import Image from 'next/image';
import { ArrowDownLeft, ArrowUpRight, PlusCircle, ArrowRight } from 'lucide-react';

export default async function Dashboard() {
  /*
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }
  */

  // Mock data for current user
  const currentUserId = currentUser.id;
  const balance = getBalances(currentUserId);
  const userGroups = groups.filter(g => g.members.some(m => m.id === currentUserId));

  // Find who owes you and whom you owe from all expenses
  const pendingItems = {
    getsBack: [] as { from: string, amount: number, for: string, group: string }[],
    shares: [] as { to: string, amount: number, for: string, group: string }[],
  }

  groups.forEach(group => {
    group.expenses.forEach(expense => {
      // If current user paid, others owe them
      if (expense.paidBy === currentUserId) {
        expense.splits.forEach(split => {
          if (split.userId !== currentUserId && !split.isPaid) {
            const member = users.find(u => u.id === split.userId);
            if(member) {
              pendingItems.getsBack.push({ from: member.name, amount: split.amount, for: expense.description, group: group.name });
            }
          }
        });
      }
      // If someone else paid and current user is in split
      const userSplit = expense.splits.find(s => s.userId === currentUserId);
      if (userSplit && expense.paidBy !== currentUserId && !userSplit.isPaid) {
        const payer = users.find(u => u.id === expense.paidBy);
        if(payer) {
          pendingItems.shares.push({ to: payer.name, amount: userSplit.amount, for: expense.description, group: group.name });
        }
      }
    });
  });

  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="container mx-auto">
          <div className="mb-8">
            <h1 className="font-headline text-3xl md:text-4xl">
              Hello, {currentUser.name.split(' ')[0] || 'Friend'}!
            </h1>
            <p className="text-muted-foreground">Here’s a summary of your activity, to keep things clear.</p>
          </div>

          <div className="grid gap-4 md:grid-cols-3 mb-8">
            <Card className="bg-primary/10 border-primary/20">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Gets Back</span>
                  <ArrowUpRight className="h-5 w-5 text-primary" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-primary">
                  ₦{balance.owed.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-accent/10 border-accent/20">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Pending Shares</span>
                  <ArrowDownLeft className="h-5 w-5 text-accent" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold text-accent-foreground">
                  ₦{balance.owes.toLocaleString()}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-card">
              <CardHeader>
                <CardTitle>Net Balance</CardTitle>
              </CardHeader>
              <CardContent>
                <p className={`text-3xl font-bold ${balance.net >= 0 ? 'text-foreground' : 'text-amber-600'}`}>
                  {balance.net < 0 ? '-' : ''}₦{Math.abs(balance.net).toLocaleString()}
                </p>
              </CardContent>
            </Card>
          </div>
          
          <div className="grid gap-8 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Pending Contributions from Others</CardTitle>
                <CardDescription>A quick look at contributions pending from others.</CardDescription>
              </CardHeader>
              <CardContent>
                {pendingItems.getsBack.length > 0 ? (
                  <ul className="space-y-3">
                    {pendingItems.getsBack.slice(0, 3).map((item, i) => (
                      <li key={i} className="flex justify-between items-center text-sm p-2 rounded-md bg-background">
                        <span><strong>{item.from}</strong>'s share for "{item.for}"</span>
                        <span className="font-bold">₦{item.amount.toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Nobody owes you right now. All clear.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Your Pending Shares</CardTitle>
                <CardDescription>A summary of your pending contributions.</CardDescription>
              </CardHeader>
              <CardContent>
                {pendingItems.shares.length > 0 ? (
                  <ul className="space-y-3">
                    {pendingItems.shares.slice(0, 3).map((item, i) => (
                      <li key={i} className="flex justify-between items-center text-sm p-2 rounded-md bg-background">
                        <span>Your share to <strong>{item.to}</strong> for "{item.for}"</span>
                        <span className="font-bold">₦{item.amount.toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">You have no pending shares. All clear.</p>
                )}
              </CardContent>
               {pendingItems.shares.length > 0 && (
                <CardFooter>
                  <Button asChild variant="secondary" className="w-full">
                    <Link href="/my-debts">
                      See All Your Shares <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </CardFooter>
              )}
            </Card>
          </div>

          <div className="mt-8">
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-headline text-2xl">Your Groups</h2>
              <Button variant="outline" asChild>
                <Link href="/groups/create">
                  <PlusCircle className="mr-2 h-4 w-4" />
                  New Group
                </Link>
              </Button>
            </div>
            {userGroups.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {userGroups.map((group) => (
                  <Link key={group.id} href={`/groups/${group.id}`} passHref>
                    <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full flex flex-col">
                      <CardHeader className="flex-row items-center gap-4">
                        <Image
                          src={group.iconUrl}
                          alt={group.name}
                          width={64}
                          height={64}
                          className="rounded-lg aspect-square object-cover"
                        />
                        <div>
                          <CardTitle className="font-headline">{group.name}</CardTitle>
                          <CardDescription>{group.members.length} members</CardDescription>
                        </div>
                      </CardHeader>
                      <CardContent className="flex-grow">
                        <p className="text-sm text-muted-foreground">
                          {group.expenses.length} expenses tracked.
                        </p>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-center py-10 border-2 border-dashed rounded-lg">
                <h3 className="text-lg font-semibold">No groups yet.</h3>
                <p className="text-muted-foreground mb-4">Create a group to start sharing costs with friends.</p>
                <Button asChild>
                  <Link href="/groups/create">
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Create a Group
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
