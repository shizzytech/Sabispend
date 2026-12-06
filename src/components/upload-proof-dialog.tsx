'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Loader2, UploadCloud } from 'lucide-react';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';
import { UpgradeNudge } from './upgrade-nudge';

type PendingShare = {
  to: string;
  amount: number;
  for: string;
};

type UploadProofDialogProps = {
  share: PendingShare;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function UploadProofDialog({ share, open, onOpenChange }: UploadProofDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();
  const [showUpgradeNudge, setShowUpgradeNudge] = useState(false);
  const [isGuest, setIsGuest] = useState<boolean|null>(null);

  useEffect(() => {
    const checkUserIsGuest = async () => {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        setIsGuest(!session);
    };
    if (open) {
      checkUserIsGuest();
    }
  }, [open]);


  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      const selectedFile = event.target.files[0];
      setFile(selectedFile);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      setPreviewUrl(URL.createObjectURL(selectedFile));
    }
  };

  const handleSubmit = () => {
     if (isGuest) {
      setShowUpgradeNudge(true);
      return;
    }

    if (!file) {
      toast({
        variant: 'destructive',
        title: 'No file selected',
        description: 'Please select a file to upload.',
      });
      return;
    }

    setIsLoading(true);
    // Mock submission
    setTimeout(() => {
      setIsLoading(false);
      onOpenChange(false);
      toast({
        title: 'Proof Submitted',
        description: `Your payment proof for '${share.for}' has been sent to the group for clarity.`,
      });
    }, 1500);
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      setFile(null);
      setNote('');
      setPreviewUrl(null);
    }
    onOpenChange(open);
  };
  
  // Clean up the object URL on unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record a Payment</DialogTitle>
            <DialogDescription>
              To keep records clear and avoid awkward follow-ups, you can upload proof that you paid ₦{share.amount.toLocaleString()} to {share.to} for "{share.for}". The proof is only visible to group members.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid w-full items-center gap-1.5">
              <Label htmlFor="picture">Payment Proof Screenshot</Label>
              <div className="flex items-center justify-center w-full">
                <label
                  htmlFor="dropzone-file"
                  className="relative flex flex-col items-center justify-center w-full h-40 border-2 border-dashed rounded-lg cursor-pointer bg-muted hover:bg-muted/80 overflow-hidden"
                >
                  {previewUrl ? (
                    <Image src={previewUrl} alt="Payment proof preview" layout="fill" objectFit="contain" />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center">
                      <UploadCloud className="w-8 h-8 mb-2 text-muted-foreground" />
                      <p className="mb-1 text-sm text-muted-foreground">
                        <span className="font-semibold">Click to upload file</span>
                      </p>
                      <p className="text-xs text-muted-foreground">PNG, JPG, GIF (e.g. a screenshot)</p>
                    </div>
                  )}
                  <Input id="dropzone-file" type="file" className="hidden" onChange={handleFileChange} accept="image/png, image/jpeg, image/gif" />
                </label>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="note">Add a note (optional)</Label>
              <Textarea
                id="note"
                placeholder="e.g., 'Sent from my Kuda'"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="sm:justify-between gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button onClick={handleSubmit} disabled={isLoading || !file}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Submit Proof
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <UpgradeNudge open={showUpgradeNudge} onOpenChange={setShowUpgradeNudge} />
    </>
  );
}
