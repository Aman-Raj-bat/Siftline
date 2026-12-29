"use client";

import { Button } from "@astryxdesign/core/Button";

import { EmptyState } from "@/components/states";

export default function NotFound() {
  return (
    <EmptyState title="This page does not exist" action={<Button variant="primary" href="/" label="Go to Overview" />}>
      The address may be mistyped, or the page may have moved.
    </EmptyState>
  );
}
