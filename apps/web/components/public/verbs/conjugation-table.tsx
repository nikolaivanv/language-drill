import {
  conjugate,
  isPublishedCell,
  type TrPerson,
  type TrPolarity,
  type TrSectionSpec,
  type TrVerbEntry,
} from '@language-drill/shared';

/** Row labels: the Turkish pronoun a reader matches, with the English beside it. */
const PERSON_LABEL: Record<TrPerson, { tr: string; en: string }> = {
  '1sg': { tr: 'ben', en: 'I' },
  '2sg': { tr: 'sen', en: 'you' },
  '3sg': { tr: 'o', en: 'he/she/it' },
  '1pl': { tr: 'biz', en: 'we' },
  '2pl': { tr: 'siz', en: 'you (pl./formal)' },
  '3pl': { tr: 'onlar', en: 'they' },
};

type Column = { label: string; polarity: TrPolarity; question: boolean };

const STATEMENT_COLUMNS: readonly Column[] = [
  { label: 'Positive', polarity: 'pos', question: false },
  { label: 'Negative', polarity: 'neg', question: false },
];

const QUESTION_COLUMNS: readonly Column[] = [
  { label: 'Question', polarity: 'pos', question: true },
  { label: 'Negative question', polarity: 'neg', question: true },
];

/**
 * One section's table: a row per person the grammar point teaches
 * (`section.persons`), and positive / negative columns plus the two question
 * columns when the section teaches questions.
 *
 * Every cell goes through `isPublishedCell` FIRST. A withheld cell (spelling not
 * settled — e.g. the ye-/de- imperative 2pl) renders an em dash with a
 * screen-reader "not shown"; `conjugate` is never called for it, so its
 * unsettled output cannot leak into the HTML.
 *
 * Wrapped in a horizontal scroller: five columns of Turkish forms do not fit a
 * phone, and wrapping a form mid-word would be worse than a scroll.
 */
export function ConjugationTable({
  verb,
  section,
}: {
  verb: TrVerbEntry;
  section: TrSectionSpec;
}) {
  const columns = section.hasQuestion
    ? [...STATEMENT_COLUMNS, ...QUESTION_COLUMNS]
    : STATEMENT_COLUMNS;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">
          {verb.infinitive}: {section.title}
        </caption>
        <thead>
          <tr className="border-b border-rule">
            <th
              scope="col"
              className="t-mono py-s-2 pr-s-4 text-[11px] font-normal tracking-[1px] text-ink-mute uppercase"
            >
              Person
            </th>
            {columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                className="t-mono py-s-2 pr-s-4 text-[11px] font-normal tracking-[1px] whitespace-nowrap text-ink-mute uppercase"
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {section.persons.map((person) => (
            <tr key={person} className="border-b border-rule">
              <th scope="row" className="t-body py-s-2 pr-s-4 font-medium whitespace-nowrap text-ink">
                {PERSON_LABEL[person].tr}{' '}
                <span className="t-small font-normal text-ink-mute">
                  ({PERSON_LABEL[person].en})
                </span>
              </th>
              {columns.map((c) => (
                <td key={c.label} className="t-body py-s-2 pr-s-4 whitespace-nowrap text-ink-2">
                  {isPublishedCell(verb, section.id, person, c.polarity, c.question) ? (
                    <span lang="tr">
                      {conjugate(verb, section.id, person, c.polarity, c.question)}
                    </span>
                  ) : (
                    <>
                      <span aria-hidden="true" className="text-ink-mute">—</span>
                      <span className="sr-only">not shown</span>
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
