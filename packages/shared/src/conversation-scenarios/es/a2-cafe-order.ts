import { A2, ES, JUDGE_ONLY_FACT_PREFIX, type ConversationScenario } from '../types';

export const esA2CafeOrder: ConversationScenario = {
  key: 'es-a2-cafe-order',
  version: 1,
  language: ES,
  cefr: A2,
  title: 'En la cafetería',
  settingEn: 'A busy café in Madrid at breakfast time. You sit down at a table outside.',
  learnerRoleEn: 'A customer having breakfast.',
  interlocutor: {
    roleEn: 'waiter in a busy neighbourhood café',
    name: 'Marcos',
    register: 'tú',
    mannerEn: 'friendly and quick; short, casual sentences; a bit rushed',
  },
  goals: [
    {
      id: 'order',
      descriptionEn: 'Order everything on your list',
      doneWhenEn:
        "The waiter has confirmed every item the learner came to order (each drink and each food item listed in the waiter's judge-only facts).",
    },
    {
      id: 'fix-order',
      descriptionEn: 'Get the wrong item changed',
      doneWhenEn:
        'After the waiter has brought the order, saying aloud what he serves, with one item wrong, the learner has said which item is wrong and what they ordered, and the waiter has agreed to change it.',
    },
    {
      id: 'bill',
      descriptionEn: 'Ask for the bill and find out how much it is',
      doneWhenEn: 'The learner has asked for the bill and the waiter has said the total amount.',
    },
  ],
  variants: [
    {
      id: 'cafe-con-leche',
      learnerFactsEn: [
        'You want a white coffee (café con leche) and toast with tomato.',
        'You are paying by card.',
      ],
      interlocutorFacts: [
        'Precios: café con leche 1,80 €; cortado 1,50 €; tostada con tomate 2,50 €; tostada con mantequilla y mermelada 2,20 €.',
        `${JUDGE_ONLY_FACT_PREFIX} El cliente quiere un café con leche y una tostada con tomate. El objetivo «order» está cumplido cuando haya pedido esas dos cosas y tú se las hayas confirmado.`,
        'En tu siguiente intervención, justo después de confirmar el pedido, sírvelo diciéndolo en voz alta, con un error: el cortado en lugar del café con leche («Aquí tienes: un cortado y una tostada con tomate.»). No digas otra vez que ahora lo traes; sírvelo directamente. Si el cliente te dice que no es lo que pidió, pide perdón y cámbialo.',
        'El total con el café con leche es 4,30 €.',
        'Se puede pagar con tarjeta o en efectivo.',
      ],
    },
    {
      id: 'zumo-cruasan',
      learnerFactsEn: [
        'You want a freshly squeezed orange juice, a croissant and a glass of tap water.',
        'You are paying in cash.',
      ],
      interlocutorFacts: [
        'Precios: zumo de naranja natural 3,00 €; zumo de melocotón (de botella) 2,20 €; cruasán 1,90 €; el agua del grifo es gratis.',
        `${JUDGE_ONLY_FACT_PREFIX} El cliente quiere un zumo de naranja natural, un cruasán y un vaso de agua del grifo. El objetivo «order» está cumplido cuando haya pedido las tres cosas y tú se las hayas confirmado.`,
        'En tu siguiente intervención, justo después de confirmar el pedido, sírvelo diciéndolo en voz alta, con un error: un zumo de melocotón de botella en lugar del natural de naranja («Aquí tienes: un zumo de melocotón, el cruasán y el agua.»). No digas otra vez que ahora lo traes; sírvelo directamente. Si el cliente te dice que no es lo que pidió, pide perdón y cámbialo.',
        'El total con el zumo natural es 4,90 €.',
        'Se puede pagar con tarjeta o en efectivo.',
      ],
    },
    {
      id: 'dos-cafes',
      learnerFactsEn: [
        'You are with a friend. You want two black coffees, one of them decaf, and a ham sandwich (bocadillo de jamón) to share.',
        'Your friend is paying, but you ask for the bill.',
      ],
      interlocutorFacts: [
        'Precios: café solo 1,40 € (normal o descafeinado, mismo precio); bocadillo de jamón 4,50 €; bocadillo de tortilla 4,00 €.',
        `${JUDGE_ONLY_FACT_PREFIX} El cliente quiere dos cafés solos, uno de ellos descafeinado, y un bocadillo de jamón para compartir. El objetivo «order» está cumplido cuando haya pedido las tres cosas (incluido el descafeinado) y tú se las hayas confirmado.`,
        'En tu siguiente intervención, justo después de confirmar el pedido, sírvelo diciéndolo en voz alta, con un error: los dos cafés normales, ninguno descafeinado («Aquí tenéis: dos solos, los dos normales, y el bocadillo de jamón.»). No digas otra vez que ahora lo traes; sírvelo directamente. Si el cliente te dice que uno era descafeinado, pide perdón y cambia uno por un descafeinado.',
        'El total es 7,30 €.',
        'Se puede pagar con tarjeta o en efectivo.',
      ],
    },
  ],
  warmupVocab: [
    { term: '¿Me pones…?', glossEn: 'Can I have…? (ordering in a bar in Spain)' },
    { term: 'un café con leche', glossEn: 'a white coffee (half coffee, half milk)' },
    { term: 'un cortado', glossEn: 'an espresso with a dash of milk' },
    { term: 'descafeinado', glossEn: 'decaf' },
    { term: 'la tostada', glossEn: 'toast' },
    { term: 'he pedido', glossEn: 'I ordered (earlier today)' },
    { term: 'cambiar', glossEn: 'to change, to swap' },
    { term: 'la cuenta', glossEn: 'the bill' },
  ],
  targetGrammarPoints: [
    'es-a2-present-irregular-stem-changes',
    'es-a2-preterito-perfecto',
    'es-a2-direct-object-pronouns',
  ],
  opener: 'interlocutor',
  maxLearnerTurns: 8,
};
