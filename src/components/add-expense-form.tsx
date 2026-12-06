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
import { Checkbox } from "./ui/checkbox";
import { Separator } from "./ui/separator";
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
  fundingType: z.enum(["reimbursement", "group_collection", "partial_advance"], {
    required_error: "Please select a funding arrangement.",
  }),
  title: z.string().min(1, "Please enter an expense title."),
  description: z.string().optional(),
  amount: z.coerce.number({ required_error: "Please enter an amount." }).min(0.01, "Amount must be greater than 0."),
  paidBy: z.string().optional(),
  paidTo: z.string().optional(),
  advanceAmount: z.coerce.number().min(0, "Advance cannot be negative.").optional(),
  category: z.string({ required_error: "Please select a category." }),
  date: z.string().min(1, "Please select an expense date."),
  participantIds: z.array(z.string()).min(1, "Select at least one participating member."),
  splitType: z.enum(["equal", "custom"], {
    required_error: "You need to select a split type.",
  }),
  customSplits: z.array(z.object({
    userId: z.string(),
    amount: z.coerce.number().min(0, "Amount cannot be negative."),
  })).optional(),
}).superRefine((data, ctx) => {
  if ((data.fundingType === "reimbursement" || data.fundingType === "partial_advance") && !data.paidBy) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Please select who paid upfront.",
      path: ["paidBy"],
    });
  }

  if (data.fundingType === "partial_advance") {
    const adv = Number(data.advanceAmount || 0);
    if (adv <= 0 || adv >= data.amount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Advance amount must be greater than 0 and less than the total expense amount.",
        path: ["advanceAmount"],
      });
    }
  }

  if (data.splitType === "custom" && data.customSplits) {
    const selectedSet = new Set(data.participantIds);
    const totalCustom = data.customSplits
      .filter((split) => selectedSet.has(split.userId))
      .reduce((acc, split) => acc + (split.amount || 0), 0);

    if (Math.abs(data.amount - totalCustom) >= 0.01) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "The sum of custom amounts for selected participants must equal the total expense amount.",
        path: ["customSplits"],
      });
    }
  }
});

type FormValues = z.infer<typeof formSchema>;

type AddExpenseFormProps = {
  group: {
    id: string;
    name: string;
    members: { id: string; name: string }[];
  };
};

function buildEqualSplits(totalAmount: number, participantIds: string[]) {
  const count = participantIds.length;
  if (count === 0) return [];
  const baseShare = Math.floor((totalAmount / count) * 100) / 100;
  const remainder = Math.round((totalAmount - baseShare * count) * 100) / 100;
  return participantIds.map((userId, index) => ({
    userId,
    amount: index === 0 ? Math.round((baseShare + remainder) * 100) / 100 : baseShare,
  }));
}

export function AddExpenseForm({ group }: AddExpenseFormProps) {
  const { toast } = useToast();
  const router = useRouter();
  const [isLoading, setIsLoading] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);
  const [formValues, setFormValues] = React.useState<FormValues | null>(null);
  const [previewSplits, setPreviewSplits] = React.useState<{ name: string; amount: number }[]>([]);

  const todayISO = React.useMemo(() => new Date().toISOString().split("T")[0], []);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      fundingType: "reimbursement",
      splitType: "equal",
      title: "",
      description: "",
      paidTo: "",
      date: todayISO,
      participantIds: group.members.map((m) => m.id),
      customSplits: group.members.map((m) => ({ userId: m.id, amount: 0 })),
    },
  });

  const fundingType = form.watch("fundingType");
  const splitType = form.watch("splitType");
  const amount = form.watch("amount") || 0;
  const participantIds = form.watch("participantIds") || [];
  const customSplitsValues = form.watch("customSplits") || [];
  const paidById = form.watch("paidBy");
  const advanceAmount = form.watch("advanceAmount") || 0;

  const selectedSet = React.useMemo(() => new Set(participantIds), [participantIds]);
  const totalCustomSplit = customSplitsValues
    .filter((split) => selectedSet.has(split.userId))
    .reduce((sum, split) => sum + (split.amount || 0), 0);
  const remainingAmount = amount - totalCustomSplit;
  const allSelected = participantIds.length === group.members.length;

  const computeSplits = (values: FormValues) => {
    if (values.splitType === "equal") {
      return buildEqualSplits(values.amount, values.participantIds);
    }
    const chosenSet = new Set(values.participantIds);
    return (values.customSplits || [])
      .filter((s) => chosenSet.has(s.userId))
      .map((s) => ({ userId: s.userId, amount: s.amount || 0 }));
  };

  function onSubmit(values: FormValues) {
    setFormValues(values);
    const splits = computeSplits(values);

    const previewData = splits.map((split) => {
      const member = group.members.find((m) => m.id === split.userId);
      return {
        name: member?.name || "Unknown",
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

    const splits = computeSplits(formValues);
    const result = await addExpense({
      title: formValues.title,
      description: formValues.description?.trim() || formValues.title,
      amount: formValues.amount,
      paidBy: formValues.fundingType === "group_collection" ? null : formValues.paidBy,
      paidTo: formValues.paidTo?.trim() || undefined,
      advanceAmount: formValues.fundingType === "partial_advance" ? formValues.advanceAmount : undefined,
      category: formValues.category,
      date: formValues.date,
      fundingType: formValues.fundingType,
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
        title:
          formValues.fundingType === "group_collection"
            ? "Group Collection Created"
            : formValues.fundingType === "partial_advance"
            ? "Partial Advance Expense Created"
            : "Expense Added",
        description: `${formValues.title} (₦${formValues.amount.toLocaleString()}) has been added.`,
      });
      router.push(`/groups/${group.id}`);
      router.refresh();
    }
  }

  const toggleParticipant = (memberId: string, checked: boolean) => {
    const current = form.getValues("participantIds");
    if (checked) {
      if (!current.includes(memberId)) {
        form.setValue("participantIds", [...current, memberId], { shouldValidate: true });
      }
    } else {
      form.setValue(
        "participantIds",
        current.filter((id) => id !== memberId),
        { shouldValidate: true }
      );
    }
  };

  const toggleAllParticipants = () => {
    if (allSelected) {
      form.setValue("participantIds", [], { shouldValidate: true });
    } else {
      form.setValue(
        "participantIds",
        group.members.map((m) => m.id),
        { shouldValidate: true }
      );
    }
  };

  const categories = ["Utilities", "Contribution", "Fuel", "Food", "Rent", "Other"];

  const arrangementLabel =
    formValues?.fundingType === "group_collection"
      ? "Collect Contributions"
      : formValues?.fundingType === "partial_advance"
      ? "Partial Advance"
      : "Someone Has Already Paid";

  const paidByMemberName = group.members.find((m) => m.id === paidById)?.name;

  return (
    <>
      <Card className="w-full max-w-2xl mx-auto">
        <CardContent className="pt-6">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              {/* Step 1: Expense Details */}
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Step 1 of 4
                  </p>
                  <h2 className="font-headline text-xl">Expense Details</h2>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Expense Title</FormLabel>
                        <FormControl>
                          <Input placeholder="e.g. NEPA Electricity" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Description (Optional)</FormLabel>
                        <FormControl>
                          <Input placeholder="e.g. Monthly electricity bill" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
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
                            onChange={(e) =>
                              field.onChange(e.target.value === "" ? "" : parseFloat(e.target.value))
                            }
                          />
                        </FormControl>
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
                              <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {categories.map((category) => (
                              <SelectItem key={category} value={category.toLowerCase()}>
                                {category}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="date"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              <Separator />

              {/* Step 2: Select Participants */}
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Step 2 of 4
                  </p>
                  <h2 className="font-headline text-xl">Select Participants</h2>
                </div>

                <FormField
                  control={form.control}
                  name="participantIds"
                  render={() => (
                    <FormItem className="space-y-3">
                      <div className="flex items-center justify-between">
                        <FormLabel>
                          Participating Members ({participantIds.length} of {group.members.length})
                        </FormLabel>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={toggleAllParticipants}
                        >
                          {allSelected ? "Clear All" : "Select All"}
                        </Button>
                      </div>
                      <FormDescription>
                        Choose all members or specific members. Unchecked members have no financial obligation.
                      </FormDescription>
                      <div className="grid sm:grid-cols-2 gap-2 rounded-lg border p-3">
                        {group.members.map((member) => {
                          const isChecked = selectedSet.has(member.id);
                          return (
                            <label
                              key={member.id}
                              htmlFor={`participant-${member.id}`}
                              className="flex items-center gap-2.5 rounded-md p-2 hover:bg-muted/50 cursor-pointer"
                            >
                              <Checkbox
                                id={`participant-${member.id}`}
                                checked={isChecked}
                                onCheckedChange={(checked) =>
                                  toggleParticipant(member.id, checked === true)
                                }
                              />
                              <span className="text-sm font-medium">{member.name}</span>
                            </label>
                          );
                        })}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="splitType"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel>Contribution Split</FormLabel>
                      <FormControl>
                        <RadioGroup
                          onValueChange={field.onChange}
                          value={field.value}
                          className="flex flex-col sm:flex-row gap-4"
                        >
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="equal" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Equal contributions
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="custom" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Custom contributions
                            </FormLabel>
                          </FormItem>
                        </RadioGroup>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {splitType === "custom" && (
                  <Card className="bg-muted/30">
                    <CardHeader>
                      <CardTitle className="text-lg">Custom Contributions</CardTitle>
                      <CardDescription>
                        Enter each participating member&apos;s agreed share. Total must equal ₦{amount.toLocaleString()}.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {group.members.map((member, index) => {
                        if (!selectedSet.has(member.id)) return null;
                        return (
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
                                      onChange={(e) =>
                                        field.onChange(
                                          e.target.value === "" ? "" : parseFloat(e.target.value)
                                        )
                                      }
                                    />
                                  </FormControl>
                                </div>
                              </FormItem>
                            )}
                          />
                        );
                      })}
                      {form.formState.errors.customSplits && (
                        <FormMessage>{form.formState.errors.customSplits.message}</FormMessage>
                      )}
                      <div
                        className={`text-sm text-right pr-2 font-medium ${
                          Math.abs(remainingAmount) >= 0.01
                            ? "text-destructive"
                            : "text-muted-foreground"
                        }`}
                      >
                        Remaining: ₦
                        {remainingAmount.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>

              <Separator />

              {/* Step 3: Funding Arrangement */}
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Step 3 of 4
                  </p>
                  <h2 className="font-headline text-xl">Funding Arrangement</h2>
                </div>

                <FormField
                  control={form.control}
                  name="fundingType"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel>How is this expense funded?</FormLabel>
                      <FormControl>
                        <RadioGroup
                          onValueChange={field.onChange}
                          value={field.value}
                          className="grid gap-3"
                        >
                          <label
                            htmlFor="funding-reimbursement"
                            className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-colors ${
                              field.value === "reimbursement"
                                ? "border-primary bg-primary/5"
                                : "border-input hover:bg-muted/40"
                            }`}
                          >
                            <RadioGroupItem
                              value="reimbursement"
                              id="funding-reimbursement"
                              className="mt-1"
                            />
                            <div className="space-y-1">
                              <p className="font-medium leading-none">
                                Someone has already paid
                              </p>
                              <p className="text-sm text-muted-foreground">
                                Select who paid upfront; calculate what participating members owe that person.
                              </p>
                            </div>
                          </label>

                          <label
                            htmlFor="funding-collection"
                            className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-colors ${
                              field.value === "group_collection"
                                ? "border-primary bg-primary/5"
                                : "border-input hover:bg-muted/40"
                            }`}
                          >
                            <RadioGroupItem
                              value="group_collection"
                              id="funding-collection"
                              className="mt-1"
                            />
                            <div className="space-y-1">
                              <p className="font-medium leading-none">
                                Collect contributions
                              </p>
                              <p className="text-sm text-muted-foreground">
                                Collect agreed shares from participating members and track collection progress before paying the provider.
                              </p>
                            </div>
                          </label>

                          <label
                            htmlFor="funding-partial-advance"
                            className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-colors ${
                              field.value === "partial_advance"
                                ? "border-primary bg-primary/5"
                                : "border-input hover:bg-muted/40"
                            }`}
                          >
                            <RadioGroupItem
                              value="partial_advance"
                              id="funding-partial-advance"
                              className="mt-1"
                            />
                            <div className="space-y-1">
                              <p className="font-medium leading-none">
                                Someone has paid part of it
                              </p>
                              <p className="text-sm text-muted-foreground">
                                Record the amount already advanced, collect the remaining contributions, and track reimbursement &amp; provider payment.
                              </p>
                            </div>
                          </label>
                        </RadioGroup>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {(fundingType === "reimbursement" || fundingType === "partial_advance") && (
                  <div className="grid sm:grid-cols-2 gap-4 rounded-lg border bg-muted/20 p-4">
                    <FormField
                      control={form.control}
                      name="paidBy"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            {fundingType === "partial_advance" ? "Who Paid the Advance?" : "Who Paid?"}
                          </FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select member" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {group.members.map((member) => (
                                <SelectItem key={member.id} value={member.id}>
                                  {member.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {fundingType === "partial_advance" && (
                      <FormField
                        control={form.control}
                        name="advanceAmount"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Amount Already Advanced (₦)</FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                placeholder="e.g. 8000"
                                {...field}
                                onChange={(e) =>
                                  field.onChange(
                                    e.target.value === "" ? "" : parseFloat(e.target.value)
                                  )
                                }
                              />
                            </FormControl>
                            <FormDescription>
                              Remaining to pay provider: ₦
                              {Math.max(0, amount - advanceAmount).toLocaleString()}
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}

                    {fundingType === "partial_advance" && (
                      <FormField
                        control={form.control}
                        name="paidTo"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel>Service Provider / Recipient (Optional)</FormLabel>
                            <FormControl>
                              <Input placeholder="e.g. NEPA" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}
                  </div>
                )}
              </div>

              <Button type="submit" disabled={isLoading} className="w-full">
                {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Review &amp; Create Expense (Step 4)
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>

      {/* Step 4: Review and Create */}
      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Review &amp; Create Expense</DialogTitle>
            <DialogDescription>
              Verify each member&apos;s agreed contribution and the funding details below.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="text-center space-y-1">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                {arrangementLabel}
              </p>
              <p className="font-bold text-3xl">₦{amount.toLocaleString()}</p>
              <p className="text-sm text-muted-foreground">
                {formValues?.title} · {formValues?.date}
              </p>
              {formValues?.fundingType === "reimbursement" && paidByMemberName && (
                <p className="text-xs text-primary font-medium">
                  Paid in full by {paidByMemberName}
                </p>
              )}
              {formValues?.fundingType === "partial_advance" && formValues.advanceAmount && (
                <p className="text-xs text-primary font-medium">
                  Advance paid: ₦{Number(formValues.advanceAmount).toLocaleString()} by{" "}
                  {paidByMemberName || "member"} · Remaining provider bill: ₦
                  {Math.max(0, amount - Number(formValues.advanceAmount)).toLocaleString()}
                </p>
              )}
            </div>
            <ul className="space-y-2 max-h-60 overflow-y-auto">
              {previewSplits.map((split, i) => (
                <li
                  key={i}
                  className="flex justify-between items-center bg-muted/50 p-3 rounded-md"
                >
                  <span className="font-medium">{split.name}</span>
                  <span className="font-mono">
                    ₦
                    {split.amount.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <DialogFooter className="sm:justify-between gap-2">
            <DialogClose asChild>
              <Button variant="outline">Go Back &amp; Edit</Button>
            </DialogClose>
            <Button onClick={handleConfirmSplit} disabled={isLoading}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create Expense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
