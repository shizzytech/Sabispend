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
import { users as allUsers, currentUser } from "@/lib/data";
import { Checkbox } from "./ui/checkbox";

const formSchema = z.object({
  name: z.string().min(2, {
    message: "Group name must be at least 2 characters.",
  }),
  iconUrl: z.string().nonempty({ message: "Please select an icon." }),
  members: z.array(z.string()).refine((value) => value.some((item) => item), {
    message: "You have to select at least one member.",
  }),
});

const groupIcons = PlaceHolderImages.filter((img) =>
  img.id.startsWith("group-icon")
);
const availableMembers = allUsers.filter((u) => u.id !== currentUser.id);

export function CreateGroupForm() {
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      iconUrl: "",
      members: [],
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    console.log(values);
    toast({
      title: "Group Created! 🎉",
      description: `The group "${values.name}" has been successfully created.`,
    });
    router.push("/dashboard");
  }

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle>Create a New Group</CardTitle>
        <CardDescription>
          Set up a group to start tracking shared expenses.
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
                    This is your group's public display name.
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
                  <FormLabel>Select a Group Icon</FormLabel>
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
                            <>
                              <RadioGroupItem
                                value={icon.imageUrl}
                                id={icon.id}
                                className="sr-only"
                              />
                              <Label
                                htmlFor={icon.id}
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
                            </>
                          </FormControl>
                        </FormItem>
                      ))}
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="members"
              render={() => (
                <FormItem>
                  <div className="mb-4">
                    <FormLabel className="text-base">Add Members</FormLabel>
                    <FormDescription>
                      Select the friends you want to add to this group. You are automatically included.
                    </FormDescription>
                  </div>
                  <div className="space-y-2">
                    {availableMembers.map((item) => (
                      <FormField
                        key={item.id}
                        control={form.control}
                        name="members"
                        render={({ field }) => {
                          return (
                            <FormItem
                              key={item.id}
                              className="flex flex-row items-center space-x-3 space-y-0 p-3 rounded-md border bg-card hover:bg-accent/50 transition-colors"
                            >
                              <FormControl>
                                <Checkbox
                                  checked={field.value?.includes(item.id)}
                                  onCheckedChange={(checked) => {
                                    return checked
                                      ? field.onChange([
                                          ...(field.value || []),
                                          item.id,
                                        ])
                                      : field.onChange(
                                          field.value?.filter(
                                            (value) => value !== item.id
                                          )
                                        );
                                  }}
                                />
                              </FormControl>
                              <FormLabel className="font-normal flex-1 cursor-pointer">
                                {item.name}
                              </FormLabel>
                            </FormItem>
                          );
                        }}
                      />
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button type="submit" className="w-full">
              Create Group
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
