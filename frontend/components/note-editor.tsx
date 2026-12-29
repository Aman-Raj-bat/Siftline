"use client";

import { Button } from "@astryxdesign/core/Button";
import { TextArea } from "@astryxdesign/core/TextArea";
import { useState } from "react";

import { useSaveNote } from "@/hooks/use-siftline";
import { relativeTime } from "@/lib/format";
import type { Item } from "@/types/api";

export function NoteEditor({ item }: { item: Pick<Item, "id" | "note" | "title"> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = useSaveNote();

  if (draft === null) {
    return item.note ? (
      <div className="max-w-[72ch] rounded-lg bg-raised px-4 py-3">
        <p className="leading-normal whitespace-pre-wrap">{item.note.body}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Your note, {relativeTime(item.note.updated_at)}
          <button type="button" className="link ml-2" onClick={() => setDraft(item.note?.body ?? "")}>Edit</button>
        </p>
      </div>
    ) : (
      <Button size="sm" label="Add a note" onClick={() => setDraft("")} />
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ id: item.id, body: draft }, { onSuccess: () => setDraft(null) });
      }}
    >
      <TextArea hasAutoFocus isLabelHidden label={`Note on ${item.title}`} value={draft} maxLength={10_000} rows={3} onChange={setDraft} placeholder="What do you want to remember about this?" />
      <div className="mt-2 flex gap-2">
        <Button type="submit" size="sm" isLoading={save.isPending} isDisabled={!draft.trim() && !item.note} label={item.note && !draft.trim() ? "Remove note" : "Save note"} />
        <Button variant="ghost" size="sm" label="Cancel" onClick={() => setDraft(null)} />
      </div>
    </form>
  );
}
