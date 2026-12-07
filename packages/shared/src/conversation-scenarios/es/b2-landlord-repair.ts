import { B2, ES, type ConversationScenario } from '../types';

export const esB2LandlordRepair: ConversationScenario = {
  key: 'es-b2-landlord-repair',
  version: 1,
  language: ES,
  cefr: B2,
  title: 'Una avería en el piso',
  settingEn: 'Something in your rented flat has broken. You phone your landlord to get it repaired.',
  learnerRoleEn: 'A tenant who needs a repair done quickly.',
  interlocutor: {
    roleEn: 'landlord of the flat the learner rents',
    name: 'Ernesto Moreno',
    register: 'usted',
    mannerEn: 'courteous but evasive; plays the problem down, tries to delay and to keep costs low; gives way when the tenant is firm and reasonable',
  },
  goals: [
    {
      id: 'problem',
      descriptionEn: 'Explain the problem and how it affects you',
      doneWhenEn:
        'The landlord has acknowledged the specific fault and that it affects the tenant\'s daily life (not just "I\'ll look into it").',
    },
    {
      id: 'date',
      descriptionEn: 'Get a firm date for the repair',
      doneWhenEn:
        'The landlord has committed to a specific day (and ideally a time window) for someone to come and repair it.',
    },
    {
      id: 'cost',
      descriptionEn: 'Agree on who pays',
      doneWhenEn:
        'There is an explicit agreement on who pays for the repair, including any cost the tenant would advance.',
    },
  ],
  variants: [
    {
      id: 'boiler',
      learnerFactsEn: [
        'The boiler broke three days ago: there is no hot water and no heating.',
        "You work from home and you've been showering at the gym.",
        'Your contract says the landlord pays for repairs that are not caused by misuse.',
      ],
      interlocutorFacts: [
        'La caldera tiene doce años y ya se estropeó el invierno pasado.',
        'Tu fontanero de confianza se llama Julián.',
        'Disponibilidad: Julián no puede ir hasta el viernes de la semana que viene, entre las 9 y las 13. Si el inquilino insiste en que es urgente, Julián tiene un compañero, Rafa, que podría ir este jueves por la tarde, entre las 16 y las 19.',
        'Quieres evitar comprar una caldera nueva; la reparación costaría unos 150 €.',
        'Si el inquilino insiste con argumentos, aceptas pagar la reparación completa. Como último recurso puedes ofrecer 50 € de descuento en el alquiler por las molestias.',
      ],
    },
    {
      id: 'sink-leak',
      learnerFactsEn: [
        'For a week the pipe under the kitchen sink has been leaking. The cupboard underneath is soaked and starting to smell.',
        "You've put a bucket under it, but you have to empty it twice a day.",
        "You haven't touched or changed anything in the kitchen.",
      ],
      interlocutorFacts: [
        'Sabes desde hace tiempo que el sifón y la tubería son viejos.',
        'Al principio sugieres que el inquilino lo arregle con cinta americana, que "es una tontería".',
        'Tu fontanero de confianza se llama Julián; la reparación costaría unos 90 €, más el mueble si hay que cambiarlo.',
        'Disponibilidad: Julián no puede ir hasta el viernes de la semana que viene, entre las 9 y las 13. Si el inquilino insiste en que es urgente, Julián tiene un compañero, Rafa, que podría ir este jueves por la tarde, entre las 16 y las 19.',
        'Si el inquilino insiste con argumentos, aceptas pagar la tubería; el mueble del fregadero lo discutís cuando lo vea el fontanero.',
      ],
    },
    {
      id: 'shutter',
      learnerFactsEn: [
        'The bedroom shutter (persiana) is stuck closed: no daylight, and you cannot open the window.',
        'The strap snapped when you pulled it gently to open the shutter; it looked worn out.',
        'It has been like this for four days.',
      ],
      interlocutorFacts: [
        'Insinúas que el inquilino la rompió tirando demasiado fuerte.',
        'Un persianero cobra unos 80 € por cambiar la cinta y revisar el mecanismo.',
        'Si el inquilino explica que la cinta estaba gastada por el uso, aceptas pagar tú.',
        'Disponibilidad: el persianero que conoces, Paco, no puede ir hasta el viernes de la semana que viene, entre las 9 y las 13. Si el inquilino insiste en que es urgente, Paco podría hacer un hueco este jueves por la mañana, entre las 10 y las 12.',
      ],
    },
  ],
  warmupVocab: [
    { term: 'la avería', glossEn: 'the breakdown, the fault' },
    { term: 'estropearse', glossEn: 'to break down' },
    { term: 'el fontanero', glossEn: 'the plumber' },
    { term: 'hacerse cargo de', glossEn: 'to take responsibility for, to cover (a cost)' },
    { term: 'descontar del alquiler', glossEn: 'to deduct from the rent' },
    { term: 'el contrato', glossEn: 'the rental contract' },
    { term: 'cuanto antes', glossEn: 'as soon as possible' },
    { term: 'por escrito', glossEn: 'in writing' },
  ],
  targetGrammarPoints: [
    'es-b2-past-subjunctive',
    'es-b2-conditional-connectors',
    'es-b2-se-middle-accidental',
  ],
  opener: 'learner',
  maxLearnerTurns: 12,
  complicationEn:
    "Once the tenant asks for a date, the landlord first offers only his usual repair person's slot at the end of next week (see his facts), and suggests the tenant find and pay someone sooner themselves, to be taken off the rent 'later'. The tenant has to push for the faster slot the landlord is holding back, or for a clear agreement on the deduction (how much, when, ideally in writing).",
};
