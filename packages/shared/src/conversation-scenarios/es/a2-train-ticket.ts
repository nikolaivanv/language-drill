import { A2, ES, JUDGE_ONLY_FACT_PREFIX, type ConversationScenario } from '../types';

export const esA2TrainTicket: ConversationScenario = {
  key: 'es-a2-train-ticket',
  version: 1,
  language: ES,
  cefr: A2,
  title: 'Un billete de tren',
  settingEn: 'The ticket office at a Spanish train station. It is your turn at the counter.',
  learnerRoleEn: 'A traveller buying a train ticket.',
  interlocutor: {
    roleEn: 'ticket clerk at a train station counter',
    name: 'Lucía',
    register: 'usted',
    mannerEn: 'efficient and polite; clear, short sentences; asks for each detail she needs',
  },
  goals: [
    {
      id: 'ticket',
      descriptionEn: 'Buy the right ticket',
      doneWhenEn:
        "The clerk has confirmed the destination, the day and train, and the ticket type (one-way or return, and for how many people) that match what the traveller needs (given in the clerk's judge-only facts).",
    },
    {
      id: 'price',
      descriptionEn: 'Find out how much it costs',
      doneWhenEn: 'The clerk has stated the total price of the ticket(s).',
    },
    {
      id: 'platform',
      descriptionEn: 'Find out when the train leaves and from which platform',
      doneWhenEn: 'The clerk has said the departure time and the platform (vía) number.',
    },
  ],
  variants: [
    {
      id: 'madrid-sevilla',
      learnerFactsEn: [
        'You are in Madrid. You want a one-way ticket to Seville for tomorrow morning, arriving before midday.',
        'You would like a window seat if possible.',
      ],
      interlocutorFacts: [
        `${JUDGE_ONLY_FACT_PREFIX} El viajero necesita un billete de ida para una persona a Sevilla, mañana por la mañana, con llegada antes del mediodía. Úsalo solo para juzgar el objetivo «ticket».`,
        'Trenes a Sevilla mañana por la mañana: a las 8:00 (llega a las 10:30) y a las 9:30 (llega a las 12:00).',
        'Billete de ida en clase turista: 45 €.',
        'Solo quedan asientos de ventanilla en el tren de las 9:30; en el de las 8:00 solo hay pasillo.',
        'Los trenes a Sevilla salen de la vía 4.',
      ],
    },
    {
      id: 'barcelona-girona',
      learnerFactsEn: [
        'You are in Barcelona. You want a return ticket to Girona, going today as soon as possible.',
        'You want to come back on Sunday evening.',
      ],
      interlocutorFacts: [
        `${JUDGE_ONLY_FACT_PREFIX} El viajero necesita un billete de ida y vuelta a Girona para una persona: ida hoy, lo antes posible, y vuelta el domingo por la tarde. Úsalo solo para juzgar el objetivo «ticket».`,
        'El próximo tren a Girona sale a las 11:15 y llega a las 12:30.',
        'Vuelta el domingo por la tarde: hay un tren a las 18:40 y otro a las 20:10.',
        'Billete de ida y vuelta: 32 €.',
        'El tren de las 11:15 sale de la vía 9.',
      ],
    },
    {
      id: 'valencia-madrid',
      learnerFactsEn: [
        'You are in Valencia. You want two one-way tickets to Madrid this afternoon: one for you and one for your 8-year-old son.',
        'You need to be in Madrid before 18:00.',
      ],
      interlocutorFacts: [
        `${JUDGE_ONLY_FACT_PREFIX} El viajero necesita dos billetes de ida a Madrid para esta tarde, uno de adulto y otro para su hijo de 8 años, con llegada antes de las 18:00. Úsalo solo para juzgar el objetivo «ticket».`,
        'Trenes a Madrid esta tarde: a las 16:05 (llega a las 17:50) y a las 17:30 (llega a las 19:15).',
        'Billete de ida adulto: 28 €. Los niños de 4 a 13 años tienen un 40 % de descuento: 16,80 €. Total para los dos: 44,80 €.',
        'El tren de las 16:05 sale de la vía 2; el de las 17:30, de la vía 5.',
      ],
    },
  ],
  warmupVocab: [
    { term: 'un billete de ida', glossEn: 'a one-way ticket' },
    { term: 'de ida y vuelta', glossEn: 'return (ticket)' },
    { term: '¿A qué hora sale…?', glossEn: 'What time does … leave?' },
    { term: 'llegar', glossEn: 'to arrive' },
    { term: 'la vía', glossEn: 'the platform (track number at Spanish stations)' },
    { term: '¿Cuánto cuesta?', glossEn: 'How much is it?' },
    { term: 'la ventanilla', glossEn: 'the window seat' },
    { term: 'mañana por la mañana', glossEn: 'tomorrow morning' },
  ],
  targetGrammarPoints: [
    'es-a2-por-para',
    'es-a2-present-irregular-stem-changes',
    'es-a2-ir-a-future',
  ],
  opener: 'learner',
  maxLearnerTurns: 8,
};
