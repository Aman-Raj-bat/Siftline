"use client";

import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";

/** Asks before anything is deleted. */
export function ConfirmDialog({ open, onOpenChange, title, description, action, onConfirm, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; action: string;
  onConfirm: () => void; children?: React.ReactNode;
}) {
  return (
    <Dialog isOpen={open} onOpenChange={onOpenChange} purpose="form" width={440} role="alertdialog" padding={5}>
      <DialogHeader title={title} />
      <div className="space-y-4 pt-2">
        <p className="text-soft">{description}</p>
        {children}
        <div className="flex justify-end gap-2 pt-2">
          <Button label="Cancel" onClick={() => onOpenChange(false)} />
          <Button variant="destructive" label={action} onClick={() => { onConfirm(); onOpenChange(false); }} />
        </div>
      </div>
    </Dialog>
  );
}
