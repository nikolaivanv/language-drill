import { B2, ES, JUDGE_ONLY_FACT_PREFIX, type ConversationScenario } from '../types';

// Role reversal: the learner is the local and holds the route; the
// interlocutor is the lost tourist who needs it. Goals measure whether the
// learner got the information across, not whether they extracted it.
export const esB2GiveDirections: ConversationScenario = {
  key: 'es-b2-give-directions',
  version: 1,
  language: ES,
  cefr: B2,
  title: 'Una turista perdida',
  settingEn: 'You live in this Spanish town. A tourist stops you in the street and asks for help.',
  learnerRoleEn: 'A local who knows the area and explains the way.',
  interlocutor: {
    roleEn: 'lost tourist who speaks decent but careful Spanish',
    name: 'Giulia',
    register: 'tú',
    mannerEn:
      'friendly and a little anxious; repeats directions back to check, asks again when something is vague, and sometimes mishears a street name',
  },
  goals: [
    {
      id: 'route',
      descriptionEn: 'Explain the route so they can follow it',
      doneWhenEn:
        "The tourist has repeated back or explicitly confirmed the main steps of a correct route (the quickest or the step-free route in the tourist's judge-only facts).",
    },
    {
      id: 'time-landmark',
      descriptionEn: 'Tell them how long it takes and what to look out for',
      doneWhenEn:
        'The learner has given a rough walking time and at least one landmark, and the tourist has acknowledged them.',
    },
    {
      id: 'adapt',
      descriptionEn: 'Adapt the route to what they need',
      doneWhenEn:
        "After the tourist mentions they cannot manage stairs, the learner has explained the step-free alternative (the one in the tourist's judge-only facts) and the tourist has confirmed it.",
    },
  ],
  variants: [
    {
      id: 'cathedral',
      learnerFactsEn: [
        'The tourist is looking for the cathedral. You are both at the bus stop on Calle Ancha.',
        'Quickest way (5 minutes): walk to the end of Calle Ancha, go up the steps, through the stone arch, and the cathedral is on the right.',
        'Step-free way (10 minutes): stay on Calle Ancha to the roundabout, turn left into Calle del Carmen, a gentle slope; the cathedral square opens up on the left.',
        'Landmark: a big fountain in front of the cathedral.',
      ],
      interlocutorFacts: [
        'Buscas la catedral: tienes una visita guiada a las 12 y son las 11:40.',
        `${JUDGE_ONLY_FACT_PREFIX} Tú no conoces el sitio: te tienes que enterar por lo que te expliquen. Camino más rápido: hasta el final de la calle Ancha, subir las escaleras, pasar por el arco de piedra y la catedral queda a la derecha. Camino sin escaleras: seguir por la calle Ancha hasta la rotonda, girar a la izquierda por la calle del Carmen, que es una cuesta suave, y la plaza de la catedral queda a la izquierda. Úsalo solo para juzgar si la explicación es correcta; si lo que te dicen no coincide, no lo corrijas: pregunta o repite lo que has entendido.`,
        'Vienes de la estación arrastrando una maleta grande y pesada; no puedes subir escaleras con ella. No lo digas al principio: menciónalo cuando ya te hayan explicado la ruta.',
        'La primera vez que oyes "calle del Carmen" entiendes "calle del Carmelo"; si te corrigen, lo repites bien.',
        'Repite los pasos en voz alta para comprobar que lo has entendido.',
      ],
    },
    {
      id: 'station',
      learnerFactsEn: [
        'The tourist is looking for the train station. You are both at the entrance to the covered market.',
        'Quickest way (8 minutes): go through the market, out of the back door, down the stairs into the underpass, and the station is on the other side.',
        'Step-free way (12 minutes): leave by the main door, cross Avenida de la Paz at the traffic lights, turn right and walk straight on.',
        'Landmark: the station has a big clock on the front.',
      ],
      interlocutorFacts: [
        'Buscas la estación de tren: tu tren sale a las 17:15 y son las 16:45.',
        `${JUDGE_ONLY_FACT_PREFIX} Tú no conoces el sitio: te tienes que enterar por lo que te expliquen. Camino más rápido: atravesar el mercado, salir por la puerta de atrás, bajar las escaleras al paso subterráneo y la estación está al otro lado. Camino sin escaleras: salir por la puerta principal, cruzar la avenida de la Paz en el semáforo, girar a la derecha y seguir todo recto. Úsalo solo para juzgar si la explicación es correcta; si lo que te dicen no coincide, no lo corrijas: pregunta o repite lo que has entendido.`,
        'Vas con tu bebé en un carrito; las escaleras son un problema. No lo digas al principio: menciónalo cuando ya te hayan explicado la ruta.',
        'No sabes si "el paso subterráneo" es una calle o un túnel; pregúntalo.',
        'Repite los pasos en voz alta para comprobar que lo has entendido.',
      ],
    },
    {
      id: 'ferry',
      learnerFactsEn: [
        'The tourist is looking for the ferry port. You are both at the viewpoint (el mirador) above the harbour.',
        'Quickest way (10 minutes): go down the steps from the viewpoint, then left along the seafront promenade to the port.',
        'Step-free way (15 minutes): go back along Calle Mayor, turn right at the church, and take the ramp down to the harbour road; follow it to the port.',
        'Landmark: the ticket office is a blue building next to the lighthouse.',
      ],
      interlocutorFacts: [
        'Buscas el puerto: el ferry a la isla sale a las 19:00 y tienes que comprar el billete antes.',
        `${JUDGE_ONLY_FACT_PREFIX} Tú no conoces el sitio: te tienes que enterar por lo que te expliquen. Camino más rápido: bajar las escaleras del mirador y seguir a la izquierda por el paseo marítimo hasta el puerto. Camino sin escaleras: volver por la calle Mayor, girar a la derecha en la iglesia, bajar por la rampa hasta la carretera del puerto y seguirla hasta el puerto. Úsalo solo para juzgar si la explicación es correcta; si lo que te dicen no coincide, no lo corrijas: pregunta o repite lo que has entendido.`,
        'Llevas una bicicleta de alquiler y no puedes bajarla por escaleras. No lo digas al principio: menciónalo cuando ya te hayan explicado la ruta.',
        'No sabes dónde se compran los billetes del ferry; pregúntalo.',
        'Repite los pasos en voz alta para comprobar que lo has entendido.',
      ],
    },
  ],
  warmupVocab: [
    { term: 'sigue recto', glossEn: 'keep going straight' },
    { term: 'gira a la izquierda', glossEn: 'turn left' },
    { term: 'sube / baja', glossEn: 'go up / go down' },
    { term: 'cruza en el semáforo', glossEn: 'cross at the traffic lights' },
    { term: 'cuando llegues a…', glossEn: 'when you get to…' },
    { term: 'hasta que veas…', glossEn: 'until you see…' },
    { term: 'la cuesta', glossEn: 'the slope, the hill' },
    { term: 'sin escaleras', glossEn: 'without stairs, step-free' },
  ],
  targetGrammarPoints: [
    'es-a2-imperative-affirmative',
    'es-b1-subjunctive-adverbial',
    'es-b2-subjunctive-temporal-concessive',
  ],
  opener: 'interlocutor',
  maxLearnerTurns: 12,
  complicationEn:
    "Once the learner has explained the quickest route, the tourist mentions something that rules out stairs (a heavy suitcase, a pushchair or a bike: see the tourist's facts). The learner has to switch to the step-free route from their facts and explain it clearly.",
};
