import { B1, ES, type ConversationScenario } from '../types';

export const esB1Directions: ConversationScenario = {
  key: 'es-b1-directions',
  version: 1,
  language: ES,
  cefr: B1,
  title: '¿Por dónde se va?',
  settingEn: "You're in the old town of a Spanish city you don't know. You stop someone in the street.",
  learnerRoleEn: 'A visitor who needs to find a place.',
  interlocutor: {
    roleEn: 'local resident stopped in the street',
    name: 'Javi',
    register: 'tú',
    mannerEn: 'friendly and a bit chatty; gives directions step by step using landmarks rather than street names where he can',
  },
  goals: [
    {
      id: 'route',
      descriptionEn: 'Find out how to get there',
      doneWhenEn:
        'The local has given the learner a usable route to their destination (the main turns, or which transport to take and where to get off).',
    },
    {
      id: 'duration',
      descriptionEn: 'Find out how long it takes',
      doneWhenEn: 'The local has said roughly how long it takes to get there.',
    },
    {
      id: 'landmark',
      descriptionEn: 'Get a landmark so you know you are in the right place',
      doneWhenEn: 'The local has named a landmark on the way or next to the destination.',
    },
  ],
  variants: [
    {
      id: 'post-office',
      learnerFactsEn: [
        'You need the post office to send a parcel.',
        'It is 13:30 and you think the post office closes at 14:00.',
      ],
      interlocutorFacts: [
        'Correos está en la calle Real. Hay que seguir esta calle todo recto hasta una fuente, girar a la derecha en la calle Real, y está a la izquierda.',
        'Andando son unos diez minutos.',
        'Está justo al lado de un banco, enfrente de una iglesia pequeña.',
        'Correos cierra a las dos y media, así que va bien de tiempo (dilo solo si te pregunta por el horario).',
      ],
    },
    {
      id: 'bus-station',
      learnerFactsEn: [
        'You need to get to the bus station: your bus to the coast leaves at 18:00.',
        'You are carrying a heavy suitcase.',
      ],
      interlocutorFacts: [
        'La estación de autobuses está lejos para ir andando con maleta: unos treinta minutos.',
        'Mejor coger el autobús urbano número 3 en la parada de enfrente del ayuntamiento y bajarse en la cuarta parada, que se llama "Estación".',
        'El autobús tarda unos diez minutos y pasa cada cuarto de hora. El billete se paga al conductor: 1,50 €.',
        'La estación está justo enfrente de un centro comercial grande.',
      ],
    },
    {
      id: 'quiet-beach',
      learnerFactsEn: [
        'You want to go to the beach on foot.',
        'You would prefer a quiet beach, not the main city beach.',
      ],
      interlocutorFacts: [
        'La playa principal está a diez minutos: bajar por la avenida del Mar todo recto.',
        'Para una cala tranquila, Cala Blanca: bajar a la playa principal y seguir el paseo marítimo hacia la izquierda, pasando el puerto deportivo.',
        'Hasta Cala Blanca son unos veinticinco minutos andando.',
        'Al final del paseo hay un faro; la cala está justo debajo del faro, se baja por unas escaleras.',
      ],
    },
  ],
  warmupVocab: [
    { term: '¿Sabes dónde está…?', glossEn: 'Do you know where … is?' },
    { term: 'todo recto', glossEn: 'straight on' },
    { term: 'girar a la derecha', glossEn: 'to turn right' },
    { term: 'la esquina', glossEn: 'the corner' },
    { term: 'cruzar', glossEn: 'to cross' },
    { term: 'al lado de', glossEn: 'next to' },
    { term: 'la parada', glossEn: 'the (bus) stop' },
    { term: '¿Cuánto se tarda?', glossEn: 'How long does it take?' },
  ],
  targetGrammarPoints: [
    'es-b1-indirect-questions',
    'es-b1-llevar-time-expressions',
    'es-a2-periphrases-obligation-aspect',
  ],
  opener: 'learner',
  maxLearnerTurns: 10,
};
