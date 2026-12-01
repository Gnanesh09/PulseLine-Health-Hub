import React from 'react';
import type { TimelineEvent } from '@workspace/api-client-react';
import { Card } from '@/components/ui';
import { EventRow } from '@/components/timeline/EventRow';
import { space } from '@/constants/layout';

/** The last few events from the Pulse Line, as a compact card. */
export function RecentPulse({ events }: { events: TimelineEvent[] }) {
  return (
    <Card style={{ paddingVertical: space.sm }}>
      {events.map((e, i) => (
        <EventRow key={e.id} event={e} compact last={i === events.length - 1} />
      ))}
    </Card>
  );
}
