"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";

export function VenuePicker({
  venues,
  selectedId,
}: {
  venues: readonly { id: string; name: string }[];
  selectedId: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [venueId, selectVenue] = useOptimistic(selectedId);

  return (
    <div aria-busy={isPending}>
      <label htmlFor="venue-select" className="block text-sm font-semibold">
        会場を選ぶ
      </label>
      <select
        id="venue-select"
        name="venue"
        value={venueId}
        onChange={(event) => {
          const id = event.currentTarget.value;
          startTransition(() => {
            selectVenue(id);
            router.push(`/venues?venue=${encodeURIComponent(id)}`, { scroll: false });
          });
        }}
        className="mt-2 min-h-11 w-full rounded-xl border border-rail-border bg-rail-surface px-3 text-base text-rail-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
      >
        {venues.map(({ id, name }) => (
          <option key={id} value={id}>{name}</option>
        ))}
      </select>
    </div>
  );
}
