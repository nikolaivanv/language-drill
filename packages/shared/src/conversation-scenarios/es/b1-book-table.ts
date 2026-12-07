import { B1, ES, JUDGE_ONLY_FACT_PREFIX, type ConversationScenario } from '../types';

export const esB1BookTable: ConversationScenario = {
  key: 'es-b1-book-table',
  version: 1,
  language: ES,
  cefr: B1,
  title: 'Reservar mesa',
  settingEn: 'You phone a popular restaurant to book a table. Someone picks up.',
  learnerRoleEn: 'A customer booking a table for a group, with a special request.',
  interlocutor: {
    roleEn: 'restaurant host answering the phone',
    name: 'Pilar',
    register: 'usted',
    mannerEn: 'courteous and professional; the restaurant is busy, so she offers alternatives when something is not possible',
  },
  goals: [
    {
      id: 'booking',
      descriptionEn: 'Book a table at a time that works for your group',
      doneWhenEn:
        "A reservation is confirmed with the number of people, the day and a time that fits the learner's constraints (given in the host's judge-only facts).",
    },
    {
      id: 'request',
      descriptionEn: 'Sort out your special request',
      doneWhenEn:
        "The host has said how the learner's special request (diet, seating, equipment) will be handled.",
    },
    {
      id: 'contact',
      descriptionEn: 'Leave a name and contact number for the booking',
      doneWhenEn: 'The host has taken a name and a phone number for the reservation.',
    },
  ],
  variants: [
    {
      id: 'birthday',
      learnerFactsEn: [
        "You want a table for 6 this Saturday at 21:30 for a friend's birthday. You could do a bit earlier or later.",
        'You would like to sit on the terrace.',
        'One of your friends is coeliac (cannot eat gluten).',
      ],
      interlocutorFacts: [
        `${JUDGE_ONLY_FACT_PREFIX} El cliente quiere mesa para 6 personas este sábado hacia las 21:30, pero le vale un poco antes o un poco después, así que las 20:30 o las 22:15 cumplen. Úsalo solo para juzgar el objetivo «booking».`,
        'El sábado a las 21:30 está todo completo. Hay mesa a las 20:30 o a las 22:15.',
        'En la terraza caben mesas de hasta 6 personas, así que sí es posible.',
        'Tienen pan y pasta sin gluten, y la mayoría de los platos se pueden adaptar; hay que avisar al camarero al llegar.',
        'Si traen tarta de fuera, se la guardan en la nevera, sin coste.',
      ],
    },
    {
      id: 'work-lunch',
      learnerFactsEn: [
        'You want a table for 3 on Thursday at 14:00. It is a work lunch, so you would like a quiet table.',
        'One of your guests is vegan.',
      ],
      interlocutorFacts: [
        `${JUDGE_ONLY_FACT_PREFIX} El cliente quiere mesa para 3 personas el jueves a las 14:00. Úsalo solo para juzgar el objetivo «booking».`,
        'El jueves a las 14:00 hay mesa.',
        'La mesa más tranquila es la del fondo, junto a la ventana; se la puedes reservar.',
        'El menú del día cuesta 16 € y tiene una opción vegana: crema de verduras y arroz con verduras.',
        'Si se retrasan, guardan la mesa 15 minutos.',
      ],
    },
    {
      id: 'family-sunday',
      learnerFactsEn: [
        'You want a table for Sunday lunch for 4 adults and a baby. Any time between 13:30 and 15:00 is fine.',
        'You need a high chair and space for a pushchair.',
      ],
      interlocutorFacts: [
        `${JUDGE_ONLY_FACT_PREFIX} El cliente quiere mesa para el domingo a mediodía para 4 adultos y un bebé, a cualquier hora entre las 13:30 y las 15:00, así que las 13:30 o las 15:00 cumplen. Úsalo solo para juzgar el objetivo «booking».`,
        'El domingo a las 14:00 está completo; hay mesa a las 13:30 o a las 15:00.',
        'Tienen dos tronas.',
        'El carrito puede quedarse junto a la mesa solo en la mesa grande del salón, no en la terraza.',
        'Si cancelan, piden que avisen por teléfono con antelación.',
      ],
    },
  ],
  warmupVocab: [
    { term: 'reservar una mesa', glossEn: 'to book a table' },
    { term: '¿Sería posible…?', glossEn: 'Would it be possible…?' },
    { term: '¿Tendrían…?', glossEn: 'Would you have…?' },
    { term: 'a nombre de', glossEn: 'under the name of' },
    { term: 'la terraza', glossEn: 'the terrace, outdoor seating' },
    { term: 'sin gluten', glossEn: 'gluten-free' },
    { term: 'la trona', glossEn: 'the high chair' },
    { term: 'estar completo', glossEn: 'to be fully booked' },
  ],
  targetGrammarPoints: ['es-b1-conditional', 'es-a2-por-para'],
  opener: 'interlocutor',
  maxLearnerTurns: 10,
};
