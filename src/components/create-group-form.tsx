"use client";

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
import { PlaceHolderImages } from "@/lib/placeholder-images";
import Image from "next/image";
import { RadioGroup, RadioGroupItem } from "./ui/radio-group";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { Checkbox } from "./ui/checkbox";
import React from "react";
import { Loader2 } from "lucide-react";
import { createGroup } from "@/app/actions";
import { computeRoundDates, getDurationLabel, type RotationalFrequency } from "@/lib/rotational/schedule";
import { EARLY_SLOT_POLICY_OPTIONS, type EarlySlotPolicy } from "@/lib/rotational/early-eligibility";
import { buildResolutionTimeline } from "@/lib/rotational/default-stages";

const formSchema = z.object({
  groupKind: z.enum(["shared_expense", "rotational", "accumulated_savings"], {
    required_error: "Please choose the type of contribution group.",
  }),
  name: z.string().min(2, {
    message: "Group name must be at least 2 characters.",
  }),
  description: z.string().optional(),
  iconUrl: z.string().optional(),
  type: z.enum(["friends", "house", "church", "event", "custom"], {
    required_error: "Please select a category.",
  }),
  customCategory: z.string().optional(),
  contributionAmount: z.coerce.number().optional(),
  protectionLevel: z.enum(["trusted", "family_association", "enhanced"]).optional(),
  requireGuarantor: z.boolean().optional(),
  commitmentDepositAmount: z.coerce.number().min(0).optional(),
  gracePeriodDays: z.coerce.number().min(0).max(30).optional(),
  contactWindowDays: z.coerce.number().min(1).max(30).optional(),
  lateFeeAmount: z.coerce.number().min(0).optional(),
  defaultRoundPolicy: z.enum(["strict_continuous", "hold_until_resolved", "use_deposit_reserve", "allow_partial_payout"]).optional(),
  historyVisibility: z.enum(["consented_summary", "cycle_only", "hidden"]).optional(),
  earlySlotPolicy: z.enum(["open_to_all", "require_verified_history", "require_guarantor_early", "require_history_or_guarantor"]).optional(),
  earlySlotCutoff: z.coerce.number().min(1).max(20).optional(),
  frequency: z.enum(["daily", "weekly", "biweekly", "twice_monthly", "monthly", "quarterly", "custom"]).optional(),
  customIntervalDays: z.coerce.number().optional(),
  startDate: z.string().optional(),
  targetMembers: z.coerce.number().optional(),
  deadlineDay: z.coerce.number().optional(),
  payoutDay: z.coerce.number().optional(),
  payoutOffsetDays: z.coerce.number().optional(),
  requireFullCollection: z.boolean().optional(),
  totalPeriods: z.coerce.number().optional(),
  custodyMode: z.enum(["individual_balances", "shared_group_goal"]).optional(),
  withdrawalRule: z.enum(["at_maturity_only", "admin_approved", "anytime_own_balance"]).optional(),
  custodianName: z.string().max(120).optional(),
}).superRefine((data, ctx) => {
  if (data.type === "custom" && (!data.customCategory || data.customCategory.trim().length < 2)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Please enter a custom category name (at least 2 characters).",
      path: ["customCategory"],
    });
  }
  if (data.groupKind === "rotational") {
    if (!data.contributionAmount || data.contributionAmount <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please enter a contribution amount greater than 0.",
        path: ["contributionAmount"],
      });
    }
    if (!data.frequency) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please select a contribution frequency.",
        path: ["frequency"],
      });
    }
    if (data.frequency === "custom" && (!data.customIntervalDays || data.customIntervalDays < 1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter custom interval in days (at least 1).",
        path: ["customIntervalDays"],
      });
    }
    if (!data.targetMembers || data.targetMembers < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A rotational group requires at least 2 members.",
        path: ["targetMembers"],
      });
    }
    if (!data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please choose a cycle start date.",
        path: ["startDate"],
      });
    }
    if (data.frequency === "monthly" || data.frequency === "quarterly") {
      if (data.deadlineDay && (data.deadlineDay < 1 || data.deadlineDay > 28)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Use a day between 1 and 28 so every month is valid.",
          path: ["deadlineDay"],
        });
      }
      if (data.payoutDay && (data.payoutDay < 1 || data.payoutDay > 28)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Use a day between 1 and 28 so every month is valid.",
          path: ["payoutDay"],
        });
      }
    }
    if (
      data.protectionLevel === "enhanced" &&
      (!data.commitmentDepositAmount || data.commitmentDepositAmount <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Additional Financial Protection requires a commitment deposit greater than 0.",
        path: ["commitmentDepositAmount"],
      });
    }
  }
  if (data.groupKind === "accumulated_savings") {
    if (!data.contributionAmount || data.contributionAmount <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please enter a contribution amount greater than 0.",
        path: ["contributionAmount"],
      });
    }
    if (!data.frequency) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please select a savings frequency.",
        path: ["frequency"],
      });
    }
    if (data.frequency === "custom" && (!data.customIntervalDays || data.customIntervalDays < 1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter custom interval in days (at least 1).",
        path: ["customIntervalDays"],
      });
    }
    if (!data.totalPeriods || data.totalPeriods < 1 || data.totalPeriods > 120) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter between 1 and 120 contribution periods.",
        path: ["totalPeriods"],
      });
    }
    if (!data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please choose a savings start date.",
        path: ["startDate"],
      });
    }
  }
});

const groupIcons = PlaceHolderImages.filter((img) =>
  img.id.startsWith("group-icon")
);

export function CreateGroupForm() {
  const { toast } = useToast();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const todayISO = React.useMemo(() => new Date().toISOString().split("T")[0], []);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      groupKind: "shared_expense",
      name: "",
      description: "",
      iconUrl: "",
      customCategory: "",
      frequency: "monthly",
      customIntervalDays: 10,
      startDate: todayISO,
      targetMembers: 10,
      deadlineDay: 5,
      payoutDay: 7,
      payoutOffsetDays: 2,
      requireFullCollection: true,
      protectionLevel: "family_association",
      requireGuarantor: false,
      commitmentDepositAmount: 0,
      gracePeriodDays: 3,
      contactWindowDays: 3,
      lateFeeAmount: 0,
      defaultRoundPolicy: "strict_continuous",
      historyVisibility: "consented_summary",
      earlySlotPolicy: "open_to_all",
      earlySlotCutoff: 3,
      totalPeriods: 6,
      custodyMode: "individual_balances",
      withdrawalRule: "at_maturity_only",
      custodianName: "",
    },
  });

  const groupKind = form.watch("groupKind");
  const selectedCategory = form.watch("type");
  const frequency = form.watch("frequency");
  const customIntervalDays = form.watch("customIntervalDays");
  const startDate = form.watch("startDate") || todayISO;
  const contributionAmount = form.watch("contributionAmount") || 0;
  const protectionLevel = form.watch("protectionLevel") || "family_association";
  const earlySlotPolicy = (form.watch("earlySlotPolicy") || "open_to_all") as EarlySlotPolicy;
  const gracePeriodDaysWatch = form.watch("gracePeriodDays") ?? 3;
  const contactWindowDaysWatch = form.watch("contactWindowDays") ?? 3;
  const commitmentDepositAmount = form.watch("commitmentDepositAmount") || 0;
  const targetMembers = form.watch("targetMembers") || 0;
  const totalPeriods = form.watch("totalPeriods") || 6;

  const savingsMaturityPreview = React.useMemo(() => {
    if (!startDate || totalPeriods < 1) return "";
    const freq = (frequency || "monthly") as RotationalFrequency;
    const { contributionDeadline } = computeRoundDates({
      startDateISO: startDate,
      roundNumber: Math.max(1, Math.round(totalPeriods)),
      frequency: freq,
      customIntervalDays: freq === "custom" ? customIntervalDays : undefined,
    });
    return contributionDeadline;
  }, [startDate, totalPeriods, frequency, customIntervalDays]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setIsSubmitting(true);
    const result = await createGroup(values);

    if (result?.error) {
      toast({
        variant: "destructive",
        title: "Failed to create group",
        description: result.error,
      });
      setIsSubmitting(false);
    } else if (result?.groupId) {
      toast({
        title: "Step 1 Complete",
        description:
          values.groupKind === "rotational"
            ? `Rotational group "${values.name}" created. Invite your ${values.targetMembers} members next.`
            : values.groupKind === "accumulated_savings"
              ? `Savings plan "${values.name}" created. Add or invite members next.`
              : `The group "${values.name}" has been created. Now add your members.`,
      });
      router.push(`/groups/${result.groupId}/add-members`);
    } else {
      toast({
        variant: "destructive",
        title: "An unexpected error occurred",
        description: "Please try again.",
      });
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle>
          {groupKind === "rotational"
            ? "Step 1: Contribution Details"
            : groupKind === "accumulated_savings"
              ? "Step 1: Accumulated Savings Setup"
              : "Group Details"}
        </CardTitle>
        <CardDescription>
          Choose whether you are tracking shared expenses, running a rotating Ajo / Esusu / Adashe contribution cycle, or saving steadily toward accumulated balances.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
            <FormField
              control={form.control}
              name="groupKind"
              render={({ field }) => (
                <FormItem className="space-y-3">
                  <FormLabel className="text-base font-semibold">
                    What type of contribution group are you creating?
                  </FormLabel>
                  <FormControl>
                    <RadioGroup
                      onValueChange={field.onChange}
                      value={field.value}
                      className="grid gap-3"
                    >
                      <label
                        htmlFor="kind-shared"
                        className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-colors ${
                          field.value === "shared_expense"
                            ? "border-primary bg-primary/5"
                            : "border-input hover:bg-muted/40"
                        }`}
                      >
                        <RadioGroupItem
                          value="shared_expense"
                          id="kind-shared"
                          className="mt-1"
                        />
                        <div className="space-y-1">
                          <p className="font-medium leading-none">
                            Option A: Shared Expense Group
                          </p>
                          <p className="text-sm text-muted-foreground">
                            For groups that share bills, purchases, and group collections (e.g. NEPA bills, rent, clothing, events).
                          </p>
                        </div>
                      </label>

                      <label
                        htmlFor="kind-rotational"
                        className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-colors ${
                          field.value === "rotational"
                            ? "border-primary bg-primary/5"
                            : "border-input hover:bg-muted/40"
                        }`}
                      >
                        <RadioGroupItem
                          value="rotational"
                          id="kind-rotational"
                          className="mt-1"
                        />
                        <div className="space-y-1">
                          <p className="font-medium leading-none">
                            Option B: Rotational Contribution Group (Ajo / Esusu / Adashe)
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Members contribute fixed amounts regularly and take turns collecting the pooled money.
                          </p>
                        </div>
                      </label>

                      <label
                        htmlFor="kind-savings"
                        className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-colors ${
                          field.value === "accumulated_savings"
                            ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/20"
                            : "border-input hover:bg-muted/40"
                        }`}
                      >
                        <RadioGroupItem
                          value="accumulated_savings"
                          id="kind-savings"
                          className="mt-1"
                        />
                        <div className="space-y-1">
                          <p className="font-medium leading-none">
                            Option C: Accumulated Savings Contribution
                          </p>
                          <p className="text-sm text-muted-foreground">
                            No collection positions. Everyone contributes into their individual or shared savings balance over time without depending on early collectors.
                          </p>
                        </div>
                      </label>
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {groupKind === "rotational"
                      ? "Contribution Name"
                      : groupKind === "accumulated_savings"
                        ? "Savings Plan Name"
                        : "Group Name"}
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder={
                        groupKind === "rotational"
                          ? "e.g. Monthly Ajo"
                          : groupKind === "accumulated_savings"
                            ? "e.g. 6-Month Target Savings"
                            : "e.g. 'Room 4 NEPA & Water'"
                      }
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    This is the name everyone in the group will see.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {groupKind === "rotational" && (
              <div className="space-y-5 rounded-lg border bg-muted/20 p-4">
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description (Optional)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="e.g. Monthly family contribution"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid sm:grid-cols-3 gap-4">
                  <FormField
                    control={form.control}
                    name="contributionAmount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Contribution Amount (₦)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="e.g. 5000"
                            {...field}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === "" ? "" : parseFloat(e.target.value)
                              )
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="frequency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Frequency</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select frequency" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="daily">Daily</SelectItem>
                            <SelectItem value="weekly">Weekly</SelectItem>
                            <SelectItem value="biweekly">Biweekly (every 14 days)</SelectItem>
                            <SelectItem value="twice_monthly">Twice-monthly (twice per month)</SelectItem>
                            <SelectItem value="monthly">Monthly</SelectItem>
                            <SelectItem value="quarterly">Quarterly</SelectItem>
                            <SelectItem value="custom">Custom interval</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="targetMembers"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Number of Members</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={2}
                            placeholder="e.g. 10"
                            {...field}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === "" ? "" : parseInt(e.target.value, 10)
                              )
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {frequency === "custom" && (
                  <FormField
                    control={form.control}
                    name="customIntervalDays"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Custom Interval (Days between rounds)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={1}
                            placeholder="e.g. 10"
                            {...field}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === "" ? "" : parseInt(e.target.value, 10)
                              )
                            }
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <div className="grid sm:grid-cols-3 gap-4">
                  <FormField
                    control={form.control}
                    name="startDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Start Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {(frequency === "monthly" || frequency === "quarterly") ? (
                    <>
                      <FormField
                        control={form.control}
                        name="deadlineDay"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Contribution Deadline (Day)</FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                min={1}
                                max={28}
                                placeholder="e.g. 5"
                                {...field}
                                onChange={(e) =>
                                  field.onChange(
                                    e.target.value === "" ? "" : parseInt(e.target.value, 10)
                                  )
                                }
                              />
                            </FormControl>
                            <FormDescription>Day of month (1–28)</FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="payoutDay"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Payout / Collection Day</FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                min={1}
                                max={28}
                                placeholder="e.g. 7"
                                {...field}
                                onChange={(e) =>
                                  field.onChange(
                                    e.target.value === "" ? "" : parseInt(e.target.value, 10)
                                  )
                                }
                              />
                            </FormControl>
                            <FormDescription>Separate from deadline</FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </>
                  ) : (
                    <FormField
                      control={form.control}
                      name="payoutOffsetDays"
                      render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                          <FormLabel>Days Between Contribution Deadline &amp; Payout</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min={0}
                              placeholder="e.g. 2"
                              {...field}
                              onChange={(e) =>
                                field.onChange(
                                  e.target.value === "" ? "" : parseInt(e.target.value, 10)
                                )
                              }
                            />
                          </FormControl>
                          <FormDescription>
                            Gives time to verify member contributions before releasing the payout.
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                <FormField
                  control={form.control}
                  name="protectionLevel"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel className="font-semibold">Protection Arrangement</FormLabel>
                      <FormControl>
                        <RadioGroup
                          value={field.value || "family_association"}
                          onValueChange={(val: "trusted" | "family_association" | "enhanced") => {
                            field.onChange(val);
                            if (val === "trusted" || val === "family_association") {
                              form.setValue("commitmentDepositAmount", 0);
                              form.setValue("requireGuarantor", false);
                            } else if (val === "enhanced") {
                              const currentDep = form.getValues("commitmentDepositAmount") || 0;
                              if (currentDep <= 0) {
                                form.setValue(
                                  "commitmentDepositAmount",
                                  contributionAmount > 0 ? contributionAmount : 5000
                                );
                              }
                            }
                          }}
                          className="grid gap-2.5"
                        >
                          <label
                            htmlFor="prot-trusted"
                            className={`flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors ${
                              field.value === "trusted"
                                ? "border-primary bg-primary/5"
                                : "bg-background hover:bg-muted/40"
                            }`}
                          >
                            <RadioGroupItem value="trusted" id="prot-trusted" className="mt-0.5" />
                            <div className="space-y-0.5 text-xs">
                              <p className="font-semibold text-sm">For Trusted Groups</p>
                              <p className="text-muted-foreground">
                                No commitment deposit · No guarantor required · Members accept contribution terms · All contributions tracked · Late-payment reminders enabled.
                              </p>
                            </div>
                          </label>

                          <label
                            htmlFor="prot-family"
                            className={`flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors ${
                              (field.value || "family_association") === "family_association"
                                ? "border-primary bg-primary/5"
                                : "bg-background hover:bg-muted/40"
                            }`}
                          >
                            <RadioGroupItem value="family_association" id="prot-family" className="mt-0.5" />
                            <div className="space-y-0.5 text-xs">
                              <p className="font-semibold text-sm">
                                For Family, Friends &amp; Established Associations
                              </p>
                              <p className="text-muted-foreground">
                                Admin invites members · Members approve collection order &amp; rules before start · No compulsory deposit · Shared contribution history visible to all.
                              </p>
                            </div>
                          </label>

                          <label
                            htmlFor="prot-enhanced"
                            className={`flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors ${
                              field.value === "enhanced"
                                ? "border-primary bg-primary/5"
                                : "bg-background hover:bg-muted/40"
                            }`}
                          >
                            <RadioGroupItem value="enhanced" id="prot-enhanced" className="mt-0.5" />
                            <div className="space-y-0.5 text-xs">
                              <p className="font-semibold text-sm">
                                Additional Financial Protection
                              </p>
                              <p className="text-muted-foreground">
                                Commitment deposit required · Members accept binding rules · Optional compulsory guarantor requirement · Documented default procedures.
                              </p>
                            </div>
                          </label>
                        </RadioGroup>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {protectionLevel === "enhanced" && (
                  <FormField
                    control={form.control}
                    name="requireGuarantor"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-2.5 space-y-0 rounded-md border bg-background p-3">
                        <FormControl>
                          <Checkbox
                            checked={Boolean(field.value)}
                            onCheckedChange={(checked) => field.onChange(checked === true)}
                          />
                        </FormControl>
                        <div className="space-y-0.5 leading-none">
                          <FormLabel className="text-xs font-medium cursor-pointer">
                            Require Confirmed Guarantor Before Cycle Activation
                          </FormLabel>
                          <FormDescription className="text-[11px]">
                            Every member must nominate a guarantor who accepts the documented terms before the cycle can start.
                          </FormDescription>
                        </div>
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="commitmentDepositAmount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Commitment Deposit (₦){' '}
                        {protectionLevel === "enhanced" ? "(Required Buffer)" : "(Optional Security Buffer)"}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={0}
                          placeholder="e.g. 5000 (leave 0 for no deposit)"
                          {...field}
                          onChange={(e) =>
                            field.onChange(
                              e.target.value === "" ? "" : parseFloat(e.target.value)
                            )
                          }
                        />
                      </FormControl>
                      <FormDescription>
                        Separate refundable security buffer held before activation to cover partial default risk. Returned when all obligations finish.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="requireFullCollection"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Payout Release Rule</FormLabel>
                      <Select
                        onValueChange={(val) => field.onChange(val === "full")}
                        value={field.value === false ? "partial" : "full"}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select payout rule" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="full">
                            Require 100% full collection before payout (Recommended Default)
                          </SelectItem>
                          <SelectItem value="partial">
                            Allow early partial payout before all members have paid
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormDescription>
                        Default requires every member to contribute before releasing that round&apos;s payout.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="gracePeriodDays"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Grace Period (Days)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            max={30}
                            placeholder="e.g. 3"
                            {...field}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === "" ? "" : parseInt(e.target.value, 10)
                              )
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          Days after deadline before escalation (locked on activation).
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="lateFeeAmount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Fixed Late Fee (₦)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            placeholder="e.g. 500 (or 0)"
                            {...field}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === "" ? "" : parseFloat(e.target.value)
                              )
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          Flat, non-compounding penalty after grace expires. Tracked separately from debt.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="defaultRoundPolicy"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Defaulted Round Policy</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value || "strict_continuous"}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select default policy" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="strict_continuous">
                              Strict Rotation with Continuous Collection (Recommended · No Reserve Fund)
                            </SelectItem>
                            <SelectItem value="hold_until_resolved">
                              Hold payout until default is resolved
                            </SelectItem>
                            <SelectItem value="use_deposit_reserve">
                              Apply commitment deposit buffer &amp; recover arrears
                            </SelectItem>
                            <SelectItem value="allow_partial_payout">
                              Release collected pool &amp; keep default open
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <FormDescription>
                          Subsequent rounds stay open, while underfunded payouts remain blocked until full collection.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="contactWindowDays"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Admin Contact Window (Days)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={1}
                            max={30}
                            placeholder="e.g. 3"
                            {...field}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value === "" ? "" : parseInt(e.target.value, 10)
                              )
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          Days after default recording for outreach before formal group resolution.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="rounded-md bg-background border p-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">Agreed Default Resolution Timeline Preview</span>
                    <span className="text-[11px] text-muted-foreground">
                      Scheduled recipients keep their position even if someone defaults
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5 text-[11px]">
                    {buildResolutionTimeline({
                      gracePeriodDays: Number(gracePeriodDaysWatch || 3),
                      contactWindowDays: Number(contactWindowDaysWatch || 3),
                    }).milestones.map((m) => (
                      <div key={m.key} className="rounded border bg-muted/30 px-2 py-1.5">
                        <p className="font-semibold text-foreground">{m.periodLabel}</p>
                        <p className="text-muted-foreground leading-tight">{m.action}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <FormField
                  control={form.control}
                  name="historyVisibility"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Member History Visibility (Privacy Control)</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value || "consented_summary"}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select history visibility" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="consented_summary">
                            Show consented reliability summaries (Recommended · hides unrelated group names)
                          </SelectItem>
                          <SelectItem value="cycle_only">
                            Show payment history from this cycle only
                          </SelectItem>
                          <SelectItem value="hidden">
                            Aggregate group counts only (hide individual history)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormDescription>
                        Helps prospective late-round members assess risk while respecting member consent and privacy.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="earlySlotPolicy"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Early Collection Eligibility</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value || "open_to_all"}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Choose early position rule" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {EARLY_SLOT_POLICY_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription>
                          Decide whether early rounds (#1, #2, #3...) are open to all or require extra safeguards without forcing later collectors into extra checks.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {earlySlotPolicy !== "open_to_all" && (
                    <FormField
                      control={form.control}
                      name="earlySlotCutoff"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Protected Early Rounds (#1 to #N)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min={1}
                              max={Math.max(1, (targetMembers || 10) - 1)}
                              placeholder="e.g. 3"
                              {...field}
                              onChange={(e) =>
                                field.onChange(
                                  e.target.value === "" ? "" : parseInt(e.target.value, 10)
                                )
                              }
                            />
                          </FormControl>
                          <FormDescription>
                            Positions #1 through #{field.value || 3} must meet your eligibility condition before cycle activation.
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                <div className="rounded-md border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-xs text-amber-950 dark:text-amber-100 space-y-1.5">
                  <p className="font-semibold">
                    &quot;Collect your turn, honour your commitment.&quot; · Recommended Rules &amp; Honest Disclosure
                  </p>
                  <p>
                    Built on Commitment Agreement, Payment Discipline, Contribution Reputation, and Default Management: Full collection before payout is mandatory, no reserve fund required, 3-day grace period, continuous subsequent rounds, factual group-only notices, and non-negotiable anti-manipulation guards.
                  </p>
                  <p className="font-medium">
                    Honest Limitation: These controls discourage default and support accountability, but digital agreements and reputation records do not guarantee repayment or substitute for enforceable security or actual funds.
                  </p>
                </div>

                {targetMembers >= 2 && contributionAmount > 0 && (
                  <div className="rounded-md bg-background border p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Rounds: <strong>{targetMembers} rounds</strong>
                      </span>
                      <span>
                        Pool per Round:{' '}
                        <strong className="text-primary">
                          ₦{(contributionAmount * targetMembers).toLocaleString()}
                        </strong>
                      </span>
                      {commitmentDepositAmount > 0 && (
                        <span>
                          Initial Payment / Member:{' '}
                          <strong>
                            ₦{(contributionAmount + commitmentDepositAmount).toLocaleString()}
                          </strong>{' '}
                          <span className="text-muted-foreground">
                            (₦{contributionAmount.toLocaleString()} + ₦
                            {commitmentDepositAmount.toLocaleString()} deposit)
                          </span>
                        </span>
                      )}
                      <span>
                        Cycle Duration:{' '}
                        <strong>
                          {getDurationLabel(
                            targetMembers,
                            (frequency || 'monthly') as RotationalFrequency,
                            customIntervalDays
                          )}
                        </strong>
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      Number of payout rounds is set by participating members (1 payout per member), independent of frequency. Biweekly runs strictly every 14 days.
                    </p>
                  </div>
                )}
              </div>
            )}

            {groupKind === "accumulated_savings" && (
              <div className="space-y-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/15 p-4">
                <div>
                  <h3 className="text-sm font-semibold">Accumulated Savings Configuration</h3>
                  <p className="text-xs text-muted-foreground">
                    Everyone saves steadily and builds their own cumulative balance over the plan duration — nobody collects early.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="contributionAmount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Contribution Per Period (₦)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={100}
                            placeholder="e.g. 5000"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="frequency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Contribution Frequency</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select frequency" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="daily">Daily</SelectItem>
                            <SelectItem value="weekly">Weekly</SelectItem>
                            <SelectItem value="biweekly">Biweekly (Every 14 days)</SelectItem>
                            <SelectItem value="twice_monthly">Twice Monthly (Every 15 days)</SelectItem>
                            <SelectItem value="monthly">Monthly</SelectItem>
                            <SelectItem value="quarterly">Quarterly</SelectItem>
                            <SelectItem value="custom">Custom interval (days)</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {frequency === "custom" && (
                    <FormField
                      control={form.control}
                      name="customIntervalDays"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Custom Interval (Days)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min={1}
                              max={365}
                              placeholder="e.g. 10"
                              {...field}
                              value={field.value ?? ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}

                  <FormField
                    control={form.control}
                    name="totalPeriods"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Duration (Number of Periods)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={1}
                            max={120}
                            placeholder="e.g. 6"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <FormDescription>
                          e.g. 6 months = ₦5,000 × 6 = ₦30,000 target savings.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="startDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Savings Start Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} value={field.value ?? ""} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <FormField
                    control={form.control}
                    name="custodyMode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Custody Mode</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="individual_balances">
                              Individual Member Balances
                            </SelectItem>
                            <SelectItem value="shared_group_goal">
                              Shared Group Savings Goal
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <FormDescription>
                          Individual balances track each member’s own saved pool; shared goal pools funds toward a joint target.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="withdrawalRule"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Withdrawal & Access Rule</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="at_maturity_only">
                              At Maturity Only (Locked)
                            </SelectItem>
                            <SelectItem value="admin_approved">
                              Admin / Custodian Approved Anytime
                            </SelectItem>
                            <SelectItem value="anytime_own_balance">
                              Anytime (Own Balance Only)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <FormDescription>
                          Controls when members can withdraw accumulated savings.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="custodianName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Custodian / Treasury Name (Optional)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="e.g. Cooperative Wallet / Group Treasurer — Mrs. Ade"
                          {...field}
                          value={field.value ?? ""}
                        />
                      </FormControl>
                      <FormDescription>
                        Helps members see who holds custody of the pooled funds.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {contributionAmount > 0 && totalPeriods > 0 && (
                  <div className="rounded-md bg-background border p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Periods: <strong>{totalPeriods}</strong> (
                        {getDurationLabel(
                          totalPeriods,
                          (frequency || "monthly") as RotationalFrequency,
                          customIntervalDays
                        )}
                        )
                      </span>
                      <span>
                        Target Savings / Member:{" "}
                        <strong className="text-emerald-700 dark:text-emerald-400">
                          ₦{(contributionAmount * totalPeriods).toLocaleString()}
                        </strong>
                      </span>
                      {savingsMaturityPreview && (
                        <span>
                          Estimated Maturity:{" "}
                          <strong>{savingsMaturityPreview}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a category" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="friends">Friends</SelectItem>
                      <SelectItem value="house">House</SelectItem>
                      <SelectItem value="church">Church</SelectItem>
                      <SelectItem value="event">Event</SelectItem>
                      <SelectItem value="custom">Custom</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    This helps organize your groups.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {selectedCategory === "custom" && (
              <FormField
                control={form.control}
                name="customCategory"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Custom Category Name</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. Office Team, Family, Alumni Association"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Enter your own category label manually.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="iconUrl"
              render={({ field }) => (
                <FormItem className="space-y-3">
                  <FormLabel>Choose a Group Icon (Optional)</FormLabel>
                  <FormControl>
                    <RadioGroup
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      className="grid grid-cols-3 sm:grid-cols-6 gap-4"
                    >
                      {groupIcons.map((icon) => (
                        <FormItem
                          key={icon.id}
                          className="flex items-center justify-center"
                        >
                          <FormControl>
                            <div id={icon.id}>
                              <RadioGroupItem
                                value={icon.imageUrl}
                                id={`r-${icon.id}`}
                                className="sr-only"
                              />
                              <Label
                                htmlFor={`r-${icon.id}`}
                                className="cursor-pointer"
                              >
                                <Image
                                  src={icon.imageUrl}
                                  alt={icon.description}
                                  data-ai-hint={icon.imageHint}
                                  width={80}
                                  height={80}
                                  className={`rounded-full aspect-square object-cover transition-all ${
                                    field.value === icon.imageUrl
                                      ? "ring-4 ring-offset-2 ring-primary"
                                      : "opacity-60 hover:opacity-100"
                                  }`}
                                />
                              </Label>
                            </div>
                          </FormControl>
                        </FormItem>
                      ))}
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {groupKind === "rotational"
                ? "Continue to Step 2: Invite Members"
                : "Continue to Add Members"}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
