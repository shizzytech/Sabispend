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

const formSchema = z.object({
  name: z.string().min(2, {
    message: "Group name must be at least 2 characters.",
  }),
  iconUrl: z.string().optional(),
  type: z.enum(["friends", "house", "church", "event", "custom"], {
      required_error: "Please select a group type."
  }),
});

const groupIcons = PlaceHolderImages.filter((img) =>
  img.id.startsWith("group-icon")
);

export function CreateGroupForm() {
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      iconUrl: "",
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    console.log(values);
    // This is a mock submission. In a real app, you would create the group,
    // get its new ID, and then redirect.
    // For now, we'll redirect to the "add members" page for an existing mock group.
    const mockGroupId = 'group-3'; 
    
    toast({
      title: "Step 1 Complete!",
      description: `The group "${values.name}" has been created. Now add your members.`,
    });
    router.push(`/groups/${mockGroupId}/add-members`);
  }

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle>Group Details</CardTitle>
        <CardDescription>
          Set up a group to share costs and keep things clear. No wahala.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Group Name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. 'Room 4 NEPA & Water'"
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
            
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Group Type</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a group type" />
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

            <Button type="submit" className="w-full">
              Continue to Add Members
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
