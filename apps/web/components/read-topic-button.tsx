import { Button } from './ui/button';

/**
 * On a vocabulary or phrase topic page: opens the reading composer with this
 * topic chosen. Unlike "Drill this topic" it needs no exercises, only items.
 */
export function ReadTopicButton({ umbrellaKey }: { umbrellaKey: string }) {
  return (
    <Button href={`/read?topic=${encodeURIComponent(umbrellaKey)}`} size="md">
      Read a text with these
    </Button>
  );
}
