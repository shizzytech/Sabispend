
'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { ChevronRight, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';

type GroupWithMemberCount = {
  id: string;
  name: string;
  member_count: number;
};

type SettingsFormProps = {
  user: User;
  userGroups: GroupWithMemberCount[];
  participantId: string;
}

export function SettingsForm({ user, userGroups: initialGroups, participantId }: SettingsFormProps) {
  const { toast } = useToast();
  const router = useRouter();
  const supabase = createClient();
  
  const [name, setName] = React.useState(user.user_metadata.full_name || '');
  const [userGroups, setUserGroups] = React.useState(initialGroups);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);

  const handleSaveChanges = async () => {
    setIsSaving(true);
    const { error } = await supabase.auth.updateUser({
      data: { full_name: name }
    });
    
    // Also update the participant display_name
    const { error: participantError } = await supabase
        .from('participants')
        .update({ display_name: name })
        .eq('user_id', user.id);

    setIsSaving(false);

    if (error || participantError) {
      toast({
        variant: "destructive",
        title: "Error updating profile",
        description: error?.message || participantError?.message,
      });
    } else {
      toast({
        title: "Changes Saved",
        description: "Your profile has been updated.",
      });
      router.refresh(); // Refresh to show changes in header
    }
  };

  const handleLeaveGroup = async (groupId: string, groupName: string) => {
    const { error } = await supabase
        .from('group_members')
        .delete()
        .match({ group_id: groupId, participant_id: participantId });
    
    if (error) {
        toast({
            variant: 'destructive',
            title: 'Error leaving group',
            description: error.message
        });
    } else {
        toast({ title: `You have left the "${groupName}" group.` });
        setUserGroups(prevGroups => prevGroups.filter(g => g.id !== groupId));
    }
  }

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    // A proper account deletion would require a server-side operation
    // with admin privileges. For this app, we will sign the user out for safety.
    await supabase.auth.signOut();
    setIsDeleting(false);
    toast({
        variant: "destructive",
        title: "Account Signed Out",
        description: "You have been signed out. To permanently delete your account, please contact support.",
    });
    router.push('/login');
  }

  return (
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
            <Input id="email" value={user.email} disabled />
            <p className="text-xs text-muted-foreground">Your email address can't be changed.</p>
          </div>
          <Button onClick={handleSaveChanges} disabled={isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Changes
          </Button>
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
            {userGroups.length > 0 ? (
                <ul className='space-y-2'>
                    {userGroups.map(group => (
                        <li key={group.id} className="flex items-center justify-between rounded-lg border p-3">
                            <div>
                                <p className="font-medium">{group.name}</p>
                                <p className="text-sm text-muted-foreground">{group.member_count} members</p>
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
                                    <AlertDialogAction onClick={() => handleLeaveGroup(group.id, group.name)}>
                                        Yes, Leave Group
                                    </AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-sm text-muted-foreground">You are not a member of any groups.</p>
            )}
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
                  This action can't be undone. It will sign you out. To permanently delete your account and all your data, you must contact support.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteAccount} disabled={isDeleting}>
                  {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Yes, Sign Me Out
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <p className="text-sm text-muted-foreground mt-2">
            This will sign you out of your account.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
