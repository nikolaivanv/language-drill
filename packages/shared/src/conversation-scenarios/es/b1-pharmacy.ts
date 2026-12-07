import { B1, ES, type ConversationScenario } from '../types';

export const esB1Pharmacy: ConversationScenario = {
  key: 'es-b1-pharmacy',
  version: 1,
  language: ES,
  cefr: B1,
  title: 'En la farmacia',
  settingEn: "You're visiting Valencia and you don't feel well. You walk into a small pharmacy.",
  learnerRoleEn: 'A visitor who needs something for a minor health problem.',
  interlocutor: {
    roleEn: 'pharmacist in a small neighbourhood pharmacy',
    name: 'Carmen',
    register: 'usted',
    mannerEn: 'busy but kind; brisk sentences; asks one follow-up question about symptoms before recommending',
  },
  goals: [
    {
      id: 'remedy',
      descriptionEn: 'Get something for it',
      doneWhenEn:
        'After the learner has described their symptoms, the pharmacist has recommended a specific product.',
    },
    {
      id: 'dosage',
      descriptionEn: 'Find out how often to take it',
      doneWhenEn: 'The pharmacist has stated how often (and how much) to take the recommended product.',
    },
    {
      id: 'prescription',
      descriptionEn: 'Ask whether you need a prescription',
      doneWhenEn: 'The learner has asked about a prescription and the pharmacist has said whether one is needed.',
    },
  ],
  variants: [
    {
      id: 'sore-throat',
      learnerFactsEn: [
        'You have had a sore throat and a mild fever since yesterday.',
        'You are allergic to penicillin.',
        'You are staying in Valencia for 4 more days.',
      ],
      interlocutorFacts: [
        'Recomiendas ibuprofeno de 400 mg para la fiebre y el dolor, y unas pastillas para chupar para la garganta.',
        'Ibuprofeno: un comprimido cada 8 horas, siempre con comida, como máximo 3 días. Pastillas: una cada 3 o 4 horas.',
        'No hace falta receta para ninguno de los dos. Un antibiótico sí necesitaría receta, y no lo vendes sin ella.',
        'La alergia a la penicilina no es un problema con el ibuprofeno.',
        'Si la fiebre pasa de 38,5 o no mejora en tres días, debe ir al centro de salud.',
      ],
    },
    {
      id: 'stomach',
      learnerFactsEn: [
        'You have had an upset stomach and diarrhoea since last night, after eating seafood.',
        'You have a flight home in 2 days.',
        'You are not taking any other medicine.',
      ],
      interlocutorFacts: [
        'Recomiendas suero oral en sobres y, si lo necesita para el viaje, loperamida de 2 mg.',
        'Suero oral: un sobre disuelto en un litro de agua, a sorbos a lo largo del día. Loperamida: dos cápsulas al principio y después una tras cada deposición líquida, como máximo seis al día.',
        'No hace falta receta para ninguno de los dos.',
        'Le aconsejas dieta blanda (arroz, plátano, pollo a la plancha) y beber mucha agua.',
        'Si tiene fiebre alta o ve sangre, tiene que ir al médico.',
      ],
    },
    {
      id: 'hay-fever',
      learnerFactsEn: [
        'For a week your eyes have been itchy and you keep sneezing. You think it is an allergy to pollen.',
        'You drive a rental car every day, so you need something that does not make you sleepy.',
      ],
      interlocutorFacts: [
        'Recomiendas loratadina de 10 mg, un antihistamínico que normalmente no da sueño, y un colirio para los picores de los ojos.',
        'Loratadina: un comprimido al día, cada 24 horas. Colirio: dos gotas en cada ojo dos veces al día.',
        'No hace falta receta para ninguno de los dos.',
        'Si conduce, que no lo tome con alcohol y que deje de conducir si nota sueño.',
      ],
    },
  ],
  warmupVocab: [
    { term: 'me duele…', glossEn: 'my … hurts' },
    { term: 'la garganta', glossEn: 'the throat' },
    { term: 'tener fiebre', glossEn: 'to have a fever' },
    { term: 'el comprimido', glossEn: 'the tablet' },
    { term: 'cada ocho horas', glossEn: 'every eight hours' },
    { term: 'la receta', glossEn: 'the prescription' },
    { term: 'ser alérgico a', glossEn: 'to be allergic to' },
    { term: 'dar sueño', glossEn: 'to make (someone) sleepy' },
  ],
  targetGrammarPoints: [
    'es-a2-gustar-type-verbs',
    'es-b1-llevar-time-expressions',
    'es-b1-conditional',
  ],
  opener: 'interlocutor',
  maxLearnerTurns: 10,
};
