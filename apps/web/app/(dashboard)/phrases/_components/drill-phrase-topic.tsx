import { ExerciseType } from '@language-drill/shared';
import { Button } from '../../../../components/ui/button';

type DrillPhraseTopicProps = {
  umbrellaKey: string;
  drillable: boolean;
};

/**
 * "Drill this topic" on the phrase topic page: a targeted translation drill
 * on the topic (the session route treats the umbrella key as the grammar
 * point). Hidden while no phrase has an approved exercise (`drillable` =
 * false), mirroring vocab's DrillThisTopic, so the tap never dead-ends on
 * INSUFFICIENT_EXERCISES.
 */
export function DrillPhraseTopic({ umbrellaKey, drillable }: DrillPhraseTopicProps) {
  if (!drillable) return null;

  const href = `/drill?start=quick&grammarPoint=${encodeURIComponent(umbrellaKey)}&exerciseType=${ExerciseType.TRANSLATION}`;

  return (
    <Button href={href} variant="primary" size="md">
      Drill this topic
    </Button>
  );
}
