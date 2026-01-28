"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { useRouter } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { RadioGroup, RadioGroupItem } from "./ui/radio-group";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { addExpense } from "@/app/actions";

const formSchema = z.object({
  description: z.string().min(1, "Please enter a description."),
  amount: z.coerce.number({ required_error: "Please enter an amount." }).min(0.01, "Amount must be greater than 0."),
  paidBy: z.string({ required_error: "Please select who paid." }), // This will be participant_id
  category: z.string({ required_error: "Please select a category." }),
  splitType: z.enum(["equal", "custom"], {
    required_error: "You need to select a split type.",
  }),
  customSplits: z.array(z.object({
    userId: z.string(),
    amount: z.coerce.number().min(0, "Amount cannot be negative."),
  })).optional()
}).refine((data) => {
  if (data.splitType === 'custom' && data.customSplits) {
    const totalCustom = data.customSplits.reduce((acc, split) => acc + split.amount, 0);
    // Use a small tolerance for floating point comparisons
    return Math.abs(data.amount - totalCustom) < 0.01;
  }
  return true;
}, {
  message: "The sum of custom amounts must equal the total expense amount.",
  path: ["customSplits"],
});


type AddExpenseFormProps = {
    group: {
      id: string;
      name: string;
      members: { id: string; name: string; }[]
    };
}

export function AddExpenseForm({ group }: AddExpenseFormProps) {
  const { toast } = useToast();
  const router = useRouter();
  const [isLoading, setIsLoading] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);
  const [formValues, setFormValues] = React.useState<z.infer<typeof formSchema> | null>(null);
  const [previewSplits, setPreviewSplits] = React.useState<{ name: string; amount: number }[]>([]);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      splitType: "equal",
      description: "",
      customSplits: group.members.map(m => ({ userId: m.id, amount: 0 })),
    },
  });

  const splitType = form.watch("splitType");
  const amount = form.watch("amount") || 0;
  const customSplitsValues = form.watch('customSplits') || [];
  const totalCustomSplit = customSplitsValues.reduce((sum, split) => sum + (split.amount || 0), 0);
  const remainingAmount = amount - totalCustomSplit;


  function onSubmit(values: z.infer<typeof formSchema>) {
    setFormValues(values);
    let splits: { userId: string, amount: number }[];
    if (values.splitType === 'equal') {
      const splitAmount = values.amount / group.members.length;
      splits = group.members.map(member => ({
        userId: member.id,
        amount: splitAmount,
      }));
    } else {
      splits = values.customSplits!;
    }
    
    const previewData = splits.map(split => {
      const member = group.members.find(m => m.id === split.userId);
      return {
        name: member?.name || 'Unknown',
        amount: split.amount,
      };
    });

    setPreviewSplits(previewData);
    setShowPreview(true);
  }

  async function handleConfirmSplit() {
    if (!formValues) return;
    
    setIsLoading(true);
    setShowPreview(false);
    
    let splits: { userId: string, amount: number }[];
    if (formValues.splitType === 'equal') {
        const memberCount = group.members.length;
        const splitAmount = memberCount > 0 ? formValues.amount / memberCount : 0;
        splits = group.members.map(member => ({
            userId: member.id,
            amount: splitAmount
        }));
    } else {
        splits = formValues.customSplits!;
    }

    const result = await addExpense({
        ...formValues,
        groupId: group.id,
        splits,
    });

    setIsLoading(false);

    if (result.error) {
        toast({
            variant: "destructive",
            title: "Failed to add expense",
            description: result.error,
        });
    } else {
        toast({
            title: "Expense Added",
            description: `${formValues.description || 'The expense'} of ₦${formValues.amount.toLocaleString()} has been added.`,
        });
        router.push(`/groups/${group.id}`);
        router.refresh();
    }
  }

  const categories = ["Fuel", "Food", "Rent", "Utilities", "Contribution", "Other"];

  return (
    <>
    <Card className="w-full max-w-2xl mx-auto">
      <CardContent className="pt-6">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
            <FormField
              control={form.control}
              name="amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Amount (₦)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      placeholder="e.g. 20000"
                      {...field}
                      onChange={e => field.onChange(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="paidBy"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Paid by</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select who paid" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {group.members.map(member => (
                          <SelectItem key={member.id} value={member.id}>{member.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Add a note</FormLabel>
                    <FormControl>
                        <Input placeholder="e.g. 'Ibadan trip fuel'" {...field} />
                    </FormControl>
                    <FormDescription>
                        Give the expense a short name for your records.
                    </FormDescription>
                    <FormMessage />
                    </FormItem>
                )}
            />
            
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a category" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                        {categories.map(category => (
                            <SelectItem key={category} value={category.toLowerCase()}>{category}</SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="splitType"
              render={({ field }) => (
                <FormItem className="space-y-3">
                  <FormLabel>How to split this expense?</FormLabel>
                  <FormControl>
                    <RadioGroup
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      className="flex space-x-4"
                    >
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <RadioGroupItem value="equal" />
                        </FormControl>
                        <FormLabel className="font-normal">
                         Split equally among everyone
                        </FormLabel>
                      </FormItem>
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <RadioGroupItem value="custom" />
                        </FormControl>
                        <FormLabel className="font-normal">
                          Enter custom amounts for each person
                        </FormLabel>
                      </FormItem>
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            {splitType === 'custom' && (
                <Card className="bg-muted/30">
                    <CardHeader>
                        <CardTitle className="text-lg">Custom Split</CardTitle>
                        <CardDescription>
                            Enter each person's share. The total must match the expense amount.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {group.members.map((member, index) => (
                            <FormField
                                key={member.id}
                                control={form.control}
                                name={`customSplits.${index}.amount`}
                                render={({ field }) => (
                                    <FormItem className="flex items-center justify-between">
                                        <FormLabel>{member.name}</FormLabel>
                                        <div className="flex items-center gap-2">
                                            <span className="text-muted-foreground">₦</span>
                                            <FormControl>
                                                <Input
                                                    type="number"
                                                    placeholder="0.00"
                                                    className="w-32 text-right"
                                                    {...field}
                                                    onChange={e => field.onChange(e.target.value === '' ? '' : parseFloat(e.target.value))}
                                                />
                                            </FormControl>
                                        </div>
                                    </FormItem>
                                )}
                            />
                        ))}
                        {form.formState.errors.customSplits && (
                            <FormMessage>{form.formState.errors.customSplits.message}</FormMessage>
                        )}
                        <div className={`text-sm text-right pr-2 font-medium ${remainingAmount !== 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                            Remaining: ₦{remainingAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                    </CardContent>
                </Card>
            )}

            <Button type="submit" disabled={isLoading} className="w-full">
              {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Continue
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>

    <Dialog open={showPreview} onOpenChange={setShowPreview}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm Split Details</DialogTitle>
          <DialogDescription>
              Please check the details below. Once you confirm, the expense will be added.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
            <div className="text-center">
                <p className="text-sm text-muted-foreground">Total Expense Amount</p>
                <p className="font-bold text-3xl">₦{amount.toLocaleString()}</p>
            </div>
            <ul className="space-y-2 max-h-60 overflow-y-auto">
                {previewSplits.map((split, i) => (
                    <li key={i} className="flex justify-between items-center bg-muted/50 p-3 rounded-md">
                        <span className="font-medium">{split.name}</span>
                        <span className="font-mono">₦{split.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </li>
                ))}
            </ul>
        </div>
        <DialogFooter className="sm:justify-between gap-2">
            <DialogClose asChild>
                <Button variant="outline">Go Back & Edit</Button>
            </DialogClose>
            <Button onClick={handleConfirmSplit} disabled={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirm & Add Expense
            </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
