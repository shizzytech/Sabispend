import { declineInvite } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";

export default async function DeclineInvitePage({ params }: { params: { token: string } }) {
  const result = await declineInvite(params.token);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            {result.error ? "An Error Occurred" : "Invitation Declined"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">
            {result.error
              ? result.error
              : `You have successfully declined the invitation to join the group. No further action is needed.`}
          </p>
          <Button asChild className="mt-6 w-full">
            <Link href="/">Go to Homepage</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
