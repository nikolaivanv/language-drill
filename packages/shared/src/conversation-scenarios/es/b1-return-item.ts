import { B1, ES, type ConversationScenario } from '../types';

export const esB1ReturnItem: ConversationScenario = {
  key: 'es-b1-return-item',
  version: 1,
  language: ES,
  cefr: B1,
  title: 'Devolver un producto',
  settingEn: 'The customer service desk of a department store. You bought something here recently and it is faulty.',
  learnerRoleEn: 'A customer returning a faulty item.',
  interlocutor: {
    roleEn: 'customer service assistant in a department store',
    name: 'Andrés',
    register: 'usted',
    mannerEn: 'polite but by-the-book; asks for the receipt and what exactly is wrong before offering anything',
  },
  goals: [
    {
      id: 'fault',
      descriptionEn: "Explain what's wrong with it",
      doneWhenEn:
        'The assistant has understood the specific fault (the learner has said when they bought it and what does not work) and acknowledged it.',
    },
    {
      id: 'solution',
      descriptionEn: 'Get a refund or an exchange',
      doneWhenEn:
        'The assistant has agreed to a specific solution (refund, exchange, voucher or repair) and the learner has accepted it.',
    },
    {
      id: 'when',
      descriptionEn: 'Find out when you will get your money or the new item',
      doneWhenEn: 'The assistant has said when the refund will arrive or when the replacement or repair will be ready.',
    },
  ],
  variants: [
    {
      id: 'kettle',
      learnerFactsEn: [
        'Five days ago you bought an electric kettle here. It switches off after a few seconds and never boils the water.',
        'You have the receipt. You paid by card.',
        'You want your money back, not another kettle.',
      ],
      interlocutorFacts: [
        'Se puede devolver cualquier producto en los 30 días siguientes a la compra, con el tique.',
        'Si pagó con tarjeta, el dinero se devuelve a la misma tarjeta y tarda de 3 a 5 días laborables en aparecer.',
        'Si prefiere cambiarlo, hay el mismo hervidor en el almacén.',
        'Sin tique solo podrías darle un vale para la tienda.',
      ],
    },
    {
      id: 'headphones',
      learnerFactsEn: [
        'Two weeks ago you bought wireless headphones here. The left earbud does not charge any more.',
        'You have lost the receipt, but the payment shows in your banking app on your phone.',
        'You would prefer the same headphones again.',
      ],
      interlocutorFacts: [
        'Sin tique, aceptas el pago que aparece en la app del banco del móvil, siempre que salgan la fecha, la tienda y el importe. Si el cliente te lo enseña, di en voz alta lo que compruebas («Sí, aquí pone la fecha, la tienda y el importe.») y acéptalo.',
        'Ese modelo está agotado. Puedes ofrecer otro modelo parecido que cuesta 5 € más (el cliente paga la diferencia) o un vale por el importe completo.',
        'También se pueden mandar a reparar con la garantía, pero tardan entre dos y tres semanas.',
        'El cambio por otro modelo o el vale se hacen en el momento.',
      ],
    },
    {
      id: 'shirt',
      learnerFactsEn: [
        'Three days ago you bought a cotton shirt here, size M. After the first wash a seam came apart at the shoulder.',
        'You have the receipt.',
        'You want the same shirt in the same size and colour.',
      ],
      interlocutorFacts: [
        'Para cambiar una prenda hace falta el tique. Si el cliente te lo da, dilo al comprobarlo («Sí, aquí está: camisa de algodón, talla M.»); si no lo tiene, puedes buscar la compra con la tarjeta con la que pagó y decir lo que encuentras.',
        'Quedan camisas del mismo modelo y color en talla M.',
        'El cambio se hace en el momento, en este mostrador.',
        'Si prefiere el dinero, se devuelve por el mismo medio de pago, en efectivo al momento o en la tarjeta en 3 a 5 días laborables.',
      ],
    },
  ],
  warmupVocab: [
    { term: 'devolver', glossEn: 'to return (an item); to give back' },
    { term: 'el tique', glossEn: 'the receipt' },
    { term: 'no funciona', glossEn: "it doesn't work" },
    { term: 'estar roto', glossEn: 'to be broken' },
    { term: 'cambiarlo por otro', glossEn: 'to exchange it for another one' },
    { term: 'la devolución del dinero', glossEn: 'the refund' },
    { term: 'la garantía', glossEn: 'the warranty' },
    { term: 'el vale', glossEn: 'the store voucher' },
  ],
  targetGrammarPoints: ['es-b1-past-narration', 'es-a2-hace-ago', 'es-b1-present-subjunctive'],
  opener: 'learner',
  maxLearnerTurns: 10,
};
