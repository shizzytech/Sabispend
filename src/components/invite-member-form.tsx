'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/hooks/use-toast';
import { inviteMember } from '@/app/actions';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';

const formSchema = z.object({
  name: z.string().min(1, 'Please enter a name.'),
  phone: z.string().min(1, 'Please enter a phone number.'),
  role: z.enum(['member', 'owner']),
  expiry: z.string(),
});

export function InviteMemberForm({ groupId, groupName }: { groupId: string; groupName?: string }) {
  const { toast } = useToast();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [lastInvitedName, setLastInvitedName] = React.useState<string | null>(null);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      phone: '',
      role: 'member',
      expiry: '168', // 7 days
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setIsSubmitting(true);

    const formData = new FormData();
    formData.append('name', values.name);
    formData.append('phone', values.phone);
    formData.append('role', values.role);
    formData.append('expiry', values.expiry);
    formData.append('groupId', groupId);

    const result = await inviteMember(formData);

    setIsSubmitting(false);

    if (result.error) {
      toast({
        variant: 'destructive',
        title: 'Failed to send invite',
        description: result.error,
      });
    } else {
      setLastInvitedName(values.name);
      toast({
        title: 'Invite Sent!',
        description: groupName
          ? `Invitation generated for ${values.name} to join ${groupName}.`
          : `An invite has been generated for ${values.name}.`,
      });
      form.reset(); // Reset form on success
      router.refresh();
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid sm:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Full Name</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. Ada" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Phone Number</FormLabel>
                <FormControl>
                  <Input type="tel" placeholder="+234 801 234 5678" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="role"
          render={({ field }) => (
            <FormItem className="space-y-3">
              <FormLabel>Role</FormLabel>
              <FormControl>
                <RadioGroup
                  onValueChange={field.onChange}
                  defaultValue={field.value}
                  className="flex gap-4"
                >
                  <FormItem className="flex items-center space-x-2">
                    <FormControl>
                      <RadioGroupItem value="member" id="role-member" />
                    </FormControl>
                    <FormLabel htmlFor="role-member" className="font-normal">
                      Member
                    </FormLabel>
                  </FormItem>
                  <FormItem className="flex items-center space-x-2">
                    <FormControl>
                      <RadioGroupItem value="owner" id="role-admin" />
                    </FormControl>
                    <FormLabel htmlFor="role-admin" className="font-normal">
                      Admin
                    </FormLabel>
                  </FormItem>
                </RadioGroup>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="expiry"
          render={({ field }) => (
            <FormItem className="space-y-3">
              <FormLabel>Link Expiry</FormLabel>
              <FormControl>
                <RadioGroup
                  onValueChange={field.onChange}
                  defaultValue={field.value}
                  className="flex gap-4"
                >
                  <FormItem className="flex items-center space-x-2">
                    <FormControl>
                      <RadioGroupItem value="24" id="expiry-24h" />
                    </FormControl>
                    <FormLabel htmlFor="expiry-24h" className="font-normal">
                      24 hours
                    </FormLabel>
                  </FormItem>
                  <FormItem className="flex items-center space-x-2">
                    <FormControl>
                      <RadioGroupItem value="168" id="expiry-7d" />
                    </FormControl>
                    <FormLabel htmlFor="expiry-7d" className="font-normal">
                      7 days
                    </FormLabel>
                  </FormItem>
                  <FormItem className="flex items-center space-x-2">
                    <FormControl>
                      <RadioGroupItem value="never" id="expiry-never" />
                    </FormControl>
                    <FormLabel htmlFor="expiry-never" className="font-normal">
                      Never
                    </FormLabel>
                  </FormItem>
                </RadioGroup>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {lastInvitedName && groupName && (
          <div className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/10 px-3 py-2 text-sm text-foreground">
            <CheckCircle2 className="h-4 w-4 text-primary flex-shrink-0" />
            <span>
              Invitation generated for <strong>{lastInvitedName}</strong> to join{' '}
              <strong>{groupName}</strong>.
            </span>
          </div>
        )}

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Generate Invite
        </Button>
      </form>
    </Form>
  );
}
