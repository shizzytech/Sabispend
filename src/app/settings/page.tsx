'use client';

import * as React from 'react';
import Header from '@/components/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { currentUser, groups } from '@/lib/data';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export default function SettingsPage() {
  const { toast } = useToast();
  const [name, setName] = React.useState(currentUser.name);
  const userGroups = groups.filter(g => g.members.some(m => m.id === currentUser.id));

  const handleSaveChanges = () => {
    toast({
      title: "Changes Saved",
      description: "Your profile has been updated.",
    });
  };

  const handleDeleteAccount = () => {
    toast({
        variant: "destructive",
        title: "Account Deleted",
        description: "Your account has been permanently deleted.",
    });
  }

  return (
    <div className="flex min-h-screen w-full flex-col">
      <Header />
      <main className="flex min-h-[calc(100vh-4rem)] flex-1 flex-col gap-4 bg-background p-4 md:gap-8 md:p-10">
        <div className="container mx-auto max-w-2xl">
          <div className="mb-8">
             <Button asChild variant="link" className="p-0 text-muted-foreground mb-2">
                <Link href="/dashboard">
                  &larr; Back to Dashboard
                </Link>
              </Button>
            <h1 className="font-headline text-3xl md:text-4xl">Settings</h1>
            <p className="text-muted-foreground">Manage your account and app preferences.</p>
          </div>

          <div className="space-y-8">
            <Card>
              <CardHeader>
                <CardTitle>Your Profile</CardTitle>
                <CardDescription>You can update your name here.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Full Name</Label>
                  <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" value={currentUser.email} disabled />
                  <p className="text-xs text-muted-foreground">Your email address can't be changed.</p>
                </div>
                <Button onClick={handleSaveChanges}>Save Changes</Button>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader>
                <CardTitle>Your Notifications</CardTitle>
                <CardDescription>Choose how you get notifications from SabiSpend.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between">
                  <Label htmlFor="in-app-notifications" className="flex flex-col space-y-1">
                    <span>In-app alerts</span>
                    <span className="font-normal leading-snug text-muted-foreground">
                      For alerts inside the app.
                    </span>
                  </Label>
                  <Switch id="in-app-notifications" defaultChecked />
                </div>
              </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Your Groups</CardTitle>
                    <CardDescription>Leave groups you're no longer part of.</CardDescription>
                </CardHeader>
                <CardContent>
                    <ul className='space-y-2'>
                        {userGroups.map(group => (
                            <li key={group.id} className="flex items-center justify-between rounded-lg border p-3">
                                <div>
                                    <p className="font-medium">{group.name}</p>
                                    <p className="text-sm text-muted-foreground">{group.members.length} members</p>
                                </div>
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button variant="destructive" size="sm">Leave</Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent>
                                        <AlertDialogHeader>
                                        <AlertDialogTitle>Are you sure you want to leave the "{group.name}" group?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                            This can't be undone. You will be removed from the group and its history, but any pending shares will remain.
                                        </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                                        <AlertDialogAction onClick={() => toast({title: `You have left the "${group.name}" group.`})}>
                                            Yes, Leave Group
                                        </AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            </li>
                        ))}
                    </ul>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Support & Legal</CardTitle>
                </CardHeader>
                <CardContent className="divide-y">
                    <Link href="#" className="flex items-center justify-between p-3 -mx-3 hover:bg-muted/50 rounded-md">
                        <span>Help & FAQ</span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground"/>
                    </Link>
                    <Link href="#" className="flex items-center justify-between p-3 -mx-3 hover:bg-muted/50 rounded-md">
                        <span>Terms of Service</span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground"/>
                    </Link>
                    <Link href="#" className="flex items-center justify-between p-3 -mx-3 hover:bg-muted/50 rounded-md">
                        <span>Privacy Policy</span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground"/>
                    </Link>
                </CardContent>
            </Card>

            <Card className="border-destructive">
              <CardHeader>
                <CardTitle className="text-destructive">Danger Zone</CardTitle>
              </CardHeader>
              <CardContent>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive">Delete Account</Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This action can't be undone. It will permanently delete your account and all your data.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={handleDeleteAccount}>
                        Yes, Delete Account
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <p className="text-sm text-muted-foreground mt-2">
                  Permanently remove your account and all associated data.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
