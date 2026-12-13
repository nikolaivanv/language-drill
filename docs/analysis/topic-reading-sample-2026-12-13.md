# Topic reading: sample run on real lists (2026-12-13)

25 texts written from approved prod vocabulary and phrase lists with
`pnpm sample:topic-reading`, covering ES, DE and TR at A1-B2 and all three lengths.
Two runs, $0.91 in total. The figures and passages below are from the second run.

| Measure | Target | Result |
| --- | --- | --- |
| Median items kept, as a share of the aim | at least 70% | 125% |
| Failures | 0 | 0 |
| Slowest text | under 24s | 22.3s |
| Wrong marks | at most 2 | 2 |
| Flagged "runs hard" | at most 10% | **10 of 25 - missed** |

## What the first run changed

- The model named items by number and slipped by one once: `ilegal` carried the
  meaning of `culpable`. It now names items by their words.
- Personal names and repeats of a marked item counted as hard words. They no
  longer do; second attempts fell from 12 to 7.

## Why "runs hard" still misses its target

The flag comes from the frequency check shared with free-prompt texts. At A1 it
calls everything past the 750 most frequent words of a subtitle corpus too hard,
which includes *Milch*, *Brot* and *ocho*. In prod, all 8 stored A1 free-prompt
texts carry the flag too. The check was left alone here because changing it
changes free-prompt texts. The cost: easy A1 texts may say they run hard, and
some wait for a second attempt.

## Wrong marks in the second run

- `cocina` (the kitchen) marked as *cocinar* (es-a1-vocab-food-drink)
- `özlüyorum` (the verb) marked as the noun *özlem* (tr-b1-vocab-emotions-relationships)

Also seen: one grammar slip by the model, "Bu zaman çok seviyorum" for "Bu zamanı
çok seviyorum" (tr-a1-vocab-time-calendar).

## Passages

Marked words are shown as `[words in the text|list item]`.

### de-a1-vocab-everyday-verbs (short)

8 items, aim 6, 1 attempt(s), 12.5s, flagged as hard

**Ein Tag mit Lena**

Lena steht früh auf. Sie [kocht|kochen] Frühstück und [trinkt|trinken] einen Kaffee. Dann geht sie [einkaufen|einkaufen]. Im Supermarkt kauft sie Brot, Milch und Gemüse. Sie [bezahlt|bezahlen] an der Kasse. Danach [arbeitet|arbeiten] sie zu Hause am Computer. Am Abend kocht sie Suppe und trinkt Tee. Sie [braucht|brauchen] viel Wasser, denn der Tag ist lang. Um zehn Uhr [schläft|schlafen] sie. Morgen [kommt|kommen] ihr Freund zu Besuch – das freut sie sehr!

### de-a1-vocab-home-objects (medium)

14 items, aim 9, 1 attempt(s), 13.3s, flagged as hard

**Meine neue Wohnung**

Ich habe eine neue [Wohnung|die Wohnung]. Sie ist nicht sehr groß, aber ich finde sie schön.

Das Wohnzimmer hat ein großes [Sofa|das Sofa] und einen runden [Tisch|der Tisch]. An der [Wand|die Wand] hängt ein buntes [Bild|das Bild]. Vor dem [Fenster|das Fenster] steht eine kleine Pflanze. Auf dem Boden liegt ein weicher [Teppich|der Teppich] – er ist rot und sehr gemütlich.

Das Schlafzimmer ist mein Lieblingszimmer. Dort habe ich einen großen [Schrank|der Schrank] für meine Kleidung. Neben dem Schrank steht mein [Schreibtisch|der Schreibtisch]. Ich lerne und arbeite oft am Schreibtisch.

Die [Küche|die Küche] ist klein, aber praktisch. Ich koche dort jeden Tag. Im [Regal|das Regal] stehen viele Tassen und Teller.

Das [Badezimmer|das Badezimmer] hat eine [Dusche|die Dusche]. Es gibt auch einen [Spiegel|der Spiegel] über dem Waschbecken. Ich putze mir jeden Morgen die Zähne und schaue in den Spiegel.

Ich bin sehr glücklich in meiner neuen Wohnung. Alles ist ordentlich und sauber. Ich lade bald meine Freunde ein!

### de-a2-vocab-health-body (long)

16 items, aim 12, 1 attempt(s), 15.2s

**Ein schlechter Tag für Lena**

Lena wacht am Morgen auf und fühlt sich nicht gut. Ihre [Nase|die Nase] läuft, und sie hat starken [Husten|der Husten]. Auch ihr [Hals|der Hals] tut weh – sprechen ist schwierig. Sie denkt: „Ich habe bestimmt einen [Schnupfen|der Schnupfen]."

Sie steht langsam auf, aber ihr Kopf dreht sich. Sie geht ins Bad und schaut in den Spiegel. Ihre [Augen|das Auge] sind rot und müde. Sie legt eine [Hand|die Hand] auf ihre Stirn – sie ist sehr warm. Vielleicht hat sie [Fieber|das Fieber].

Lena setzt sich auf ihr Bett. [Atmen|atmen] fällt ihr schwer, weil ihre Nase so verstopft ist. Ihr [Bauch|der Bauch] tut auch ein bisschen weh. Sie fühlt [Schmerzen|der Schmerz] im [Rücken|der Rücken] und in den [Armen|der Arm]. „Diese [Krankheit|die Krankheit] ist wirklich unangenehm", sagt sie leise.

Ihre Mutter kommt ins Zimmer. „Lena, du siehst nicht gut aus! Ich rufe den [Arzt|der Arzt] an." Der Arzt sagt am Telefon, dass Lena [Tabletten|die Tablette] nehmen soll – dreimal am Tag nach dem Essen. Er sagt auch, sie soll viel Wasser trinken und im Bett bleiben.

Nach zwei Tagen geht es Lena schon besser. Der Husten ist schwächer, und die Nase läuft nicht mehr so stark. Am dritten Tag steht sie auf und isst Suppe mit ihrer Mutter.

„Wie fühlst du dich?", fragt die Mutter.

„Viel besser!", antwortet Lena und lächelt. „Ich möchte wieder [gesund|gesund] sein."

„Du bist schon fast gesund", sagt die Mutter. „Aber bleib heute noch zu Hause."

Lena nickt. Sie ist froh, dass die schlimmste Zeit vorbei ist.

### de-a2-vocab-movement-change-verbs (short)

6 items, aim 6, 2 attempt(s), 13.8s

**Ein langer Reisetag**

Am Morgen [wacht|aufwachen] Lena früh [auf|aufwachen]. Sie [steigt|einsteigen] in den Zug [ein|einsteigen] und [setzt|sich setzen] [sich|sich setzen] ans Fenster. Der Zug fährt durch die Stadt. Lena ist müde. Sie [legt|sich hinlegen] [sich|sich hinlegen] ein bisschen [hin|sich hinlegen] und schläft. Nach zwei Stunden [kommt|ankommen] der Zug in Hamburg [an|ankommen]. Lena steigt aus und geht zum Hotel. Sie ist glücklich. Die Stadt ist schön, und alles ist neu für sie. Sie denkt: „Mein Leben kann [sich|sich verändern] [verändern|sich verändern]."

### de-b1-vocab-media-news (medium)

11 items, aim 9, 2 attempt(s), 21.5s

**Wie informierst du dich?**

Viele Menschen lesen morgens zuerst die [Zeitung|die Zeitung]. Sie schauen die [Überschriften|die Überschrift] an und entscheiden dann, welche [Artikel|der Artikel] sie ganz lesen möchten. Manchmal ist eine [Schlagzeile|die Schlagzeile] sehr dramatisch, aber der [Bericht|der Bericht] selbst ist kurz und wenig informativ.

Andere Menschen bevorzugen das [Fernsehen|das Fernsehen]. Sie schauen eine Nachrichtensendung und sehen die [Ereignisse|das Ereignis] direkt. Manchmal gibt es auch ein [Interview|das Interview] mit einem Politiker oder einem Experten. Das ist oft interessanter als ein langer Text.

Immer mehr Menschen hören aber auch [Podcasts|der Podcast]. Man kann einen Podcast beim Kochen oder im Bus hören. Das [Thema|das Thema] ist oft sehr spezifisch, zum Beispiel Politik, Wirtschaft oder Sport.

Natürlich gibt es auch das Internet. Auf einer [Webseite|die Webseite] findet man Nachrichten aus der ganzen Welt. Man kann Artikel aus verschiedenen Ländern lesen und unterschiedliche Meinungen vergleichen.

Jeder hat seine eigene Methode. Wichtig ist, dass man sich regelmäßig informiert und nicht nur eine einzige Quelle benutzt.

### de-b1-vocab-prepositional-verbs (long)

14 items, aim 12, 1 attempt(s), 17.5s

**Eine neue Stelle in München**

Lena sitzt am Küchentisch und liest eine E-Mail. Sie hat [sich|sich bewerben um] [um eine Stelle|sich bewerben um] als Grafikdesignerin in München [beworben|sich bewerben um], und jetzt [wartet|warten auf] sie [auf|warten auf] eine Antwort. Schon seit Wochen [beschäftigt sie sich|sich beschäftigen mit] [mit|sich beschäftigen mit] dem Thema: Sie hat ihr Portfolio überarbeitet, Referenzen gesammelt und sich sehr um einen guten Eindruck bemüht.

Heute Morgen ruft ihre Mutter an. „Hast du schon etwas gehört?", fragt sie. Lena [erzählt|erzählen von] ihr [von|erzählen von] dem langen Bewerbungsprozess und davon, wie nervös sie ist. „Ich [ärgere mich|sich ärgern über] ein bisschen [darüber|sich ärgern über], dass sie sich so lange Zeit lassen", sagt Lena. Ihre Mutter lacht. „[Rechne damit|rechnen mit], dass gute Firmen viele Bewerbungen bekommen. Das dauert einfach."

Am Nachmittag kommt endlich die E-Mail. Lena bekommt die Stelle! Sie [freut sich riesig darüber|sich freuen über] und ruft sofort ihre beste Freundin Maja an. „Ich kann es kaum glauben!", sagt sie. Maja [gratuliert|gratulieren zu] ihr herzlich [zu|gratulieren zu] dem neuen Job und [bittet|bitten um] sie, bald mehr zu erzählen.

Jetzt denkt Lena praktisch. Sie muss eine Wohnung in München finden und sich an das Leben in einer großen Stadt gewöhnen. Sie [erinnert sich daran|sich erinnern an], wie schwer der Umzug nach Hamburg damals war – aber sie hat es geschafft. Außerdem [freut sie sich|sich freuen auf] schon [auf|sich freuen auf] die neuen Kolleginnen und Kollegen.

Nächste Woche fährt sie nach München, um sich [von ihrer Familie zu verabschieden|sich verabschieden von] und die neue Wohnung anzuschauen. Ihr Vater hat angeboten, [für die Umzugskosten aufzukommen|aufkommen für]. „Das [gehört zur|gehören zu] Familie", sagt er lächelnd.

### de-b2-vocab-collocations-idioms (short)

8 items, aim 6, 1 attempt(s), 9.2s

**Eine schwierige Entscheidung**

Lena möchte eine neue Wohnung kaufen, doch sie [legt|Wert legen auf] [großen Wert|Wert legen auf] [darauf|Wert legen auf], keine voreiligen [Entscheidungen|eine Entscheidung treffen] [zu treffen|eine Entscheidung treffen]. Sie hat ihrer Freundin gesagt, dass sie [einen Kredit aufnehmen|einen Kredit aufnehmen] müsste – aber ob das wirklich [in Frage kommt|in Frage kommen], ist noch unklar. Lena ist im Moment nicht [in der Lage|in der Lage sein], die monatlichen Raten sicher zu tragen. Ihr Bruder hat ihr angeboten, einen finanziellen [Beitrag|einen Beitrag leisten] [zu leisten|einen Beitrag leisten], was sie sehr bewegt hat. Sie will ihm gegenüber [zum Ausdruck bringen|zum Ausdruck bringen], wie dankbar sie ist. Sobald sie mehr weiß, [sagt|Bescheid sagen] sie allen [Bescheid|Bescheid sagen].

### es-a1-vocab-everyday-verbs (medium)

14 items, aim 9, 2 attempt(s), 20.4s, flagged as hard

**Mi día normal**

Me llamo Sofía. Vivo en Madrid con mi familia.

Por la mañana, me [ducho|ducharse] y [como|comer] pan con leche. Después, [salgo|salir] de casa a las ocho. [Trabajo|trabajar] en una oficina pequeña. Allí [uso|usar] el ordenador todo el día.

A mediodía, como con mis compañeros. [Esperamos|esperar] juntos en la cafetería. La comida es buena y barata. [Pagamos|pagar] con tarjeta.

Por la tarde, [estudio|estudiar] español en casa. [Miro|mirar] videos en internet. Es muy útil.

Por la noche, [debo|deber] [dormir|dormir] ocho horas. No salgo mucho entre semana. Me [quedo|quedarse] en casa y descanso.

Los fines de semana son diferentes. [Paso|pasar] el tiempo con mis amigos. A veces [nadamos|nadar] en la piscina. Me gusta mucho nadar.

Mi vida es tranquila y feliz.

### es-a1-vocab-food-drink (long)

17 items, aim 12, 1 attempt(s), 12.7s, flagged as hard

**El desayuno y la cena de Sofía**

Sofía se levanta cada mañana a las siete. Lo primero que hace es ir a la [cocina|cocinar] para preparar su desayuno.

Primero, [bebe|beber] un vaso grande de [leche|la leche]. Después, come una [manzana|la manzana] o un [plátano|el plátano]. Le gusta mucho la [fruta|la fruta] porque es dulce y muy sana. A veces también bebe un [zumo|el zumo] de naranja. Sofía dice que el zumo le da energía para todo el día.

Luego, Sofía come [pan|el pan] con un poco de [aceite|el aceite]. El pan con aceite es su desayuno favorito. No le pone [sal|la sal] porque no le gusta la comida muy [salada|salado].

Por la tarde, Sofía cocina la cena para su familia. Hoy cocina [pollo|el pollo] con [patatas|la patata]. Primero, corta las patatas en trozos pequeños. Después, pone el pollo y las patatas en una sartén con un poco de aceite y sal. El pollo queda muy rico.

También prepara una [ensalada|la ensalada] con [tomate|el tomate] y lechuga. La ensalada es fresca y ligera. Su hijo pequeño no quiere comer la ensalada, pero Sofía le dice que el tomate es muy bueno para la salud.

Para beber, la familia toma [agua|el agua]. Sofía cree que es importante beber agua todos los días.

Al final de la cena, su hija come un [huevo|el huevo] cocido. Le encanta el huevo con un poco de sal. Sofía está contenta porque su familia come bien y come sano todos los días.

### es-a2-vocab-time-daily-routine (short)

8 items, aim 6, 1 attempt(s), 7.0s

**La rutina de Sofía**

Sofía trabaja mucho de lunes a viernes. Todos los días se levanta [temprano|temprano] y [desayuna|desayunar] rápido antes de salir. Los [miércoles|el miércoles] son los más difíciles porque tiene reuniones largas sin [descanso|el descanso]. Por eso, el miércoles por la noche intenta [acostarse|acostarse] antes de las diez. El [domingo|el domingo] es diferente: no [madrugar|madrugar] es su pequeño placer. Duerme hasta las nueve, desayuna con calma y descansa todo el [día|el día]. Para Sofía, ese día es el mejor de la semana.

### es-a2-vocab-travel-nature (medium)

10 items, aim 9, 1 attempt(s), 10.0s

**Una excursión a la isla**

El verano pasado, Lucía y su amigo Marco decidieron [viajar|viajar] a una [isla|la isla] pequeña en el sur. Primero fueron al [aeropuerto|el aeropuerto] con sus maletas y sus [pasaportes|el pasaporte]. El vuelo fue corto y, cuando llegaron, el cielo estaba azul y el sol brillaba mucho.

Al día siguiente, hicieron una [excursión|la excursión] por el interior de la isla. Caminaron por un bosque [salvaje|salvaje] y llegaron a un [río|el río] de agua clara y fría. Cerca del río había una [cascada|la cascada] preciosa. El sonido del agua era tranquilo y los dos amigos se sentaron un momento para descansar.

Por la tarde, el tiempo cambió. Empezó a [llover|llover] con fuerza y tuvieron que volver rápido al hotel. Lucía miró el cielo gris y dijo: —Mañana vamos a la [playa|la playa] si no llueve.

Al día siguiente, el sol volvió y pasaron toda la mañana en la playa. El agua estaba cálida y el paisaje era muy bonito. Fue un viaje perfecto.

### es-b1-phrases-opinions-discussion (long)

18 items, aim 12, 1 attempt(s), 16.6s

**¿Deberían los jóvenes estudiar en el extranjero?**

— [¿Cuál es tu opinión sobre|¿cuál es tu opinión sobre (algo)?] estudiar un año en el extranjero? He estado pensando en ello mucho últimamente.

— [En mi opinión|en mi opinión], es una de las mejores experiencias que puede tener un joven. [Sin duda|sin duda], aprendes otro idioma mucho más rápido cuando vives en el país. Además, conoces personas de culturas muy distintas.

— Creo que tienes razón en eso, pero también hay desventajas. Por ejemplo, el coste puede ser muy alto para muchas familias. [No me convence|no me convence (algo)] la idea de que sea accesible para todos.

— [Aunque entiendo tu punto de vista|aunque entiendo tu punto de vista], [creo que|creo que] existen becas y programas de ayuda económica. Muchos estudiantes no los conocen, pero están disponibles. [Lo que quiero decir es que|lo que quiero decir es que] el dinero no debería ser el único obstáculo.

— [Tienes razón en que|tienes razón en que] hay ayudas, y [te doy la razón|dar la razón (a alguien)] en ese punto. Sin embargo, [estoy en contra de|estar en contra de (algo)] obligar a los jóvenes a salir de su país si no quieren. [No creo que|no creo que (+ subjunctive)] sea justo imponer esa experiencia.

— Ahí sí [estoy en desacuerdo contigo|estar en desacuerdo (con alguien)]. Nadie habla de obligar a nadie. Yo [apoyo la idea de|apoyar la idea de (hacer algo)] ofrecer más oportunidades, no de forzar a nadie. Hay una gran diferencia.

— Tienes razón, [he estado equivocado|estar equivocado] al usar esa palabra. [Reconozco que|reconocer que] me he expresado mal. [Comparto tu opinión|compartir la opinión (de alguien)] de que más oportunidades siempre son positivas. [Me parece que|me parece que] el debate real es cómo financiarlas mejor.

— Exacto. Y para eso hay que [dar argumentos a favor de|dar argumentos a favor de (algo)] invertir más en educación internacional. Es el camino más justo para todos los estudiantes, independientemente de su situación económica.

### es-b1-phrases-restaurant-cafe (short)

7 items, aim 6, 2 attempt(s), 15.2s, flagged as hard

**Una cena con problemas**

Laura llamó al restaurante para [reservar una mesa para cuatro personas|reservar una mesa (para ... personas)]. Cuando llegaron, pidieron varios platos. Laura necesitaba algo [sin lactosa|sin lactosa], así que preguntó al camarero: «[¿Qué lleva la sopa?|¿qué lleva (el plato)?]». El camarero explicó los ingredientes y ella eligió otra cosa.

Después, el filete de Ana llegó [demasiado hecho|estar demasiado hecho/a]. Ana llamó al camarero y le preguntó: «[¿Me lo puede cambiar?|¿me lo puede cambiar?]». El camarero lo cambió sin problema.

Al final, pidieron la cuenta. «[¿Está incluido el servicio?|¿está incluido el servicio?]», preguntó Luis. El camarero dijo que sí. Los cuatro decidieron [pagar a escote|pagar a escote].

### es-b1-phrases-storytelling (medium)

13 items, aim 9, 2 attempt(s), 22.3s

**La noche del apagón**

[Érase una vez|érase una vez] una cena familiar en casa de mis abuelos. [Al principio|al principio] todo iba bien: la mesa estaba llena de comida y todos hablaban y reían. [Mientras tanto|mientras tanto], mi primo Carlos preparaba una tarta de chocolate en la cocina.

[De pronto|de pronto], todas las luces se apagaron. La casa quedó completamente a oscuras. [Lo curioso es que|lo curioso es que] nadie gritó ni se asustó. Mi abuela se [puso a|ponerse a (hacer algo)] buscar velas con una linterna pequeña. [Al cabo de|al cabo de (un tiempo)] unos minutos encontró tres velas y las encendió.

[Resulta que|resulta que] mi abuelo había olvidado pagar la factura de la luz. [Para colmo|para colmo], esa noche hacía mucho frío y la calefacción tampoco funcionaba. [Lo que no sabía era que|lo que no sabía era que] mis primos habían planeado todo como una broma.

[De buenas a primeras|de buenas a primeras], encendieron las luces, pusieron música y trajeron la tarta con velas encendidas. Todos nos [echamos a reír|echarse a reír] durante mucho tiempo.

[Y así fue como|y así fue como] la peor cena del año se convirtió en la mejor.

### es-b1-vocab-connectors (long)

15 items, aim 12, 1 attempt(s), 13.1s, flagged as hard

**Vivir en la ciudad o en el campo: una decisión difícil**

Muchas personas se preguntan si es mejor vivir en la ciudad o en el campo. [En primer lugar|en primer lugar], es importante reconocer que ambas opciones tienen ventajas e inconvenientes.

[Por una parte|por una parte], la ciudad ofrece muchas oportunidades laborales y una gran variedad de servicios: hospitales, universidades, transporte público y centros de ocio. [Además|además], la vida urbana permite acceder fácilmente a tiendas y restaurantes a cualquier hora del día. [Sin embargo|sin embargo], vivir en la ciudad también tiene sus desventajas. El ruido, la contaminación y el estrés son problemas cotidianos para muchos ciudadanos. [De hecho|de hecho], varios estudios muestran que las personas que viven en grandes ciudades duermen peor y se sienten más estresadas que las que viven en zonas rurales.

[Por otro lado|por otro lado], el campo ofrece tranquilidad, aire limpio y una conexión más directa con la naturaleza. [A pesar de|a pesar de] estas ventajas, muchas personas deciden no mudarse al campo, [es decir|es decir], prefieren quedarse en la ciudad [aunque|aunque] el ritmo de vida sea más agitado. Esto ocurre [debido a|debido a] la falta de empleo en las zonas rurales y a la menor disponibilidad de servicios esenciales.

[Por lo tanto|por lo tanto], la elección entre ciudad y campo no es sencilla, [sino|sino] que depende de las prioridades de cada persona. [Tanto|tanto... como] la vida urbana [como|tanto... como] la rural tienen aspectos positivos y negativos. Alguien que valora la tranquilidad y la naturaleza elegirá el campo; alguien que busca oportunidades profesionales preferirá la ciudad.

[En conclusión|en conclusión], lo más importante es reflexionar sobre qué necesitamos realmente en nuestra vida y tomar una decisión que nos haga felices, [por eso|por eso] vale la pena tomarse el tiempo necesario antes de elegir.

### es-b1-vocab-prepositional-verbs (short)

7 items, aim 6, 1 attempt(s), 7.1s

**Una nueva ciudad**

Cuando Laura se mudó a Barcelona, se [preocupaba|preocuparse por] mucho [por|preocuparse por] no conocer a nadie. [Carecía|carecer de] [de|carecer de] amigos en la ciudad y no sabía cómo empezar. Sin embargo, [trató|tratar de] [de|tratar de] salir todos los días y explorar su barrio. Pronto se [enamoró|enamorarse de] [de|enamorarse de] las calles y la gente del lugar. En el trabajo, se [encargó|encargarse de] [de|encargarse de] organizar un evento para sus compañeros y así los fue conociendo. [Quedaron|quedar en] [en|quedar en] verse los viernes por la tarde. Ahora Laura se [alegra|alegrarse de] [de|alegrarse de] haber tomado la decisión de mudarse.

### es-b2-vocab-formal-connectors (medium)

5 items, aim 5, 2 attempt(s), 19.5s, flagged as hard

**Fraude en la empresa Solaris**

La semana pasada, la empresa Solaris fue acusada de falsificar sus cuentas financieras. [Al parecer|al parecer], varios directivos conocían la situación desde hacía meses, aunque nadie habló públicamente hasta ahora.

[En efecto|en efecto], los documentos internos que han salido a la luz muestran irregularidades importantes en los balances del último año. [Cabe destacar|cabe destacar] que estas irregularidades afectan principalmente a los contratos firmados con proveedores extranjeros.

La directora general, Elena Vidal, ha negado cualquier responsabilidad. [Supuestamente|supuestamente], ella no tenía acceso a esos archivos y no sabía nada del asunto. [No obstante|no obstante], su firma aparece en varios de los documentos más comprometedores.

Las autoridades han abierto una investigación formal. Por el momento, la empresa sigue operando con normalidad, aunque muchos empleados están preocupados por su futuro. Los inversores, en cambio, han reaccionado con rapidez y ya han retirado una parte significativa de su capital.

El caso continúa abierto y se esperan novedades en los próximos días.

### es-b2-vocab-law-justice (long)

17 items, aim 12, 1 attempt(s), 15.7s, flagged as hard

**El caso Morales**

El pasado martes comenzó en Madrid uno de los [juicios|el juicio] más comentados del año. El [acusado|el acusado], Rodrigo Morales, empresario de 47 años, se enfrenta a cargos graves por un presunto [delito|el delito] de fraude financiero. La fiscalía afirma que Morales desvió fondos de manera [ilegal|ilegal] durante más de tres años, perjudicando a decenas de pequeños inversores.

Desde el inicio del proceso, la abogada defensora, Elena Fuentes, ha insistido en que su cliente es completamente [inocente|inocente] y ha prometido demostrarlo ante el tribunal. «Las pruebas que presenta la acusación son circunstanciales y no sostienen los cargos», declaró Fuentes a los medios de comunicación tras la primera sesión.

El [juez|el juez] Hernández presidió la sala con notable firmeza. Durante la jornada, el primer [testigo|el testigo], un exempleado de la empresa, subió al estrado para [declarar|declarar] sobre los movimientos contables que había observado. Su testimonio resultó clave para la acusación, que busca [condenar|condenar] a Morales a varios años de [prisión|la prisión].

Por su parte, la [víctima|la víctima] principal del fraude, una cooperativa agrícola de Extremadura, está representada por un [abogado|el abogado] especialista en derecho [penal|penal] que lleva [investigando|investigar] el caso desde hace dos años. La cooperativa perdió más de medio millón de euros y exige una [sentencia|la sentencia] ejemplar.

Morales permanece [en libertad bajo fianza|en libertad bajo fianza] desde que fue detenido el pasado mes de marzo. Su equipo legal ya ha anunciado que, en caso de ser condenado, tiene intención de [apelar|apelar] la resolución ante instancias superiores.

El juicio se prolongará previsiblemente durante dos semanas más. La ciudadanía sigue el caso con gran atención, pues pone de relieve los riesgos de la corrupción en el mundo empresarial.

### tr-a1-vocab-family-people (short)

6 items, aim 6, 1 attempt(s), 8.2s

**Ailem**

Benim ailem çok büyük. Annem ve babam evde yaşıyor. Bir [kardeşim|kardeş] var; adı Elif. [Büyükannem|büyükanne] de bizimle oturuyor. O çok iyi bir [insan|insan]. Bazen amcam bizi ziyaret ediyor. Amcam çok komik bir [kadınla|kadın] evli. Onlar bizim en yakın [akrabalarımız|akraba]. Hafta sonları [arkadaşlarım|arkadaş] da eve geliyor. Hep birlikte çay içiyoruz ve sohbet ediyoruz. Ailem benim için çok önemli.

### tr-a1-vocab-time-calendar (medium)

8 items, aim 8, 2 attempt(s), 21.3s, flagged as hard

**Benim Günüm**

Bugün [pazartesi|pazartesi]. [Sabah|sabah] erken kalkıyorum. Saat yedide kahvaltı yapıyorum. Kahvaltıda çay ve ekmek yiyorum.

Okul sabah sekizde [başlıyor|başlamak]. Okulda Türkçe, matematik ve resim var. Öğle yemeğini okulda yiyorum.

[Akşam|akşam] eve geliyorum. Saat beşte evdeyim. Annem yemek yapıyor. Birlikte yemek yiyoruz. Yemekten sonra ödevimi yapıyorum.

[Gece|gece] saat dokuzda uyuyorum. Bugün çok güzel bir gün.

Şimdi [ilkbahar|ilkbahar]. Hava çok güzel. Güneş parlıyor. Ağaçlar yeşil. Bu [zaman|zaman] çok seviyorum. Okuldan sonra parka gidiyorum. Parkta arkadaşlarımla oynuyorum. Oyun akşam beşte [bitiyor|bitmek]. Sonra eve dönüyorum.

### tr-a2-vocab-celebrations-traditions (long)

12 items, aim 12, 1 attempt(s), 18.3s, flagged as hard

**Bir Düğün Günü**

Geçen cumartesi, kuzenim Aylin'in düğünü vardı. Tüm aile bu [özel|özel] gün için çok heyecanlıydı. Sabahtan itibaren herkes hazırlanmaya başladı.

Düğün töreni küçük ve güzel bir salonda gerçekleşti. Salon [renkli|renkli] çiçekler ve ışıklarla süslenmişti. Davetliler şık kıyafetler giymişti. Aylin çok güzel bir gelinlik giymişti; herkes onu görünce "Maşallah!" dedi. [Gelin|gelin] gerçekten çok mutlu görünüyordu.

Törene yaklaşık yüz [misafir|misafir] katıldı. Herkes [neşeliydi|neşeli] ve birbirleriyle sohbet ediyordu. Sahneye çıkan [müzisyenler|müzisyen] harika müzik çaldı. İnsanlar müzik eşliğinde dans etti ve [eğlendi|eğlenmek]. Salon [coşkulu|coşkulu] bir atmosferle doluydu.

Düğüne gelenler Aylin ile eşi Murat'a çeşitli [hediyeler|hediye] getirdi. Akrabalar ve arkadaşlar onları [tebrik etti|tebrik etmek]. "Çok mutlu olun!" ve "Hayırlı olsun!" gibi güzel sözler söylendi.

Akşam yemeği çok lezzetliydi. Uzun masalarda pilav, et yemekleri ve tatlılar vardı. Herkes doyasıya yedi ve içti. Gece yarısına kadar müzik çalındı ve dans edildi.

Ben de bu güzel [kutlamadan|kutlama] çok mutlu ayrıldım. Aylin ve Murat'ın yeni hayatlarında çok mutlu olacaklarına eminim. Böyle neşeli bir [düğün|düğün] uzun süre aklımdan çıkmayacak.

### tr-a2-vocab-city-shopping (short)

7 items, aim 6, 1 attempt(s), 8.5s

**Şehirde Bir Gün**

Bugün Ayşe şehre çıktı. Önce [köşedeki|köşe] [kütüphaneye|kütüphane] gitti ve iki kitap aldı. Sonra [sağlık merkezine|sağlık merkezi] uğradı; doktor onu muayene etti. Öğleden sonra [alışveriş merkezine|alışveriş merkezi] gitti. Orada birçok [ürün|ürün] vardı ama [fiyatlar|fiyat] biraz yüksekti. Ayşe yalnızca bir çanta satın aldı. Eve dönerken [parkta|park] kısa bir yürüyüş yaptı. Güzel bir gündü.

### tr-b1-vocab-case-governed-verbs (medium)

12 items, aim 9, 1 attempt(s), 16.2s

**Yeni Şehre Alışmak**

Merve, altı ay önce İzmir'den İstanbul'a taşındı. İlk haftalarda her şeyden [şikayet ediyordu|şikayet etmek -den]: trafikten, kalabalıktan, gürültüden. Arkadaşlarına sürekli İzmir'den [bahsediyordu|bahsetmek -den] ve eski şehrine ne kadar [bağlı olduğunu|bağlı olmak -e] fark etti.

Zamanla işler değişmeye başladı. Merve, metro kullanmaya [alıştı|alışmak -e] ve artık toplu taşımadan [yararlanıyordu|yararlanmak -den]. İstanbul'un hızlı temposundan [korkmak|korkmak -den] yerine onu benimsemeye çalıştı. Başta yalnız olmaktan [nefret ediyordu|nefret etmek -den] ama yeni arkadaşlar edindi.

Bir gün iş yerinde Selin adında biriyle tanıştı. Selin, ona şehirde nasıl [dikkat etmesi|dikkat etmek -e] gerektiğini anlattı: güvenli mahalleleri, doğru ulaşım hatlarını. Merve, Selin'e hemen [güvendi|güvenmek] çünkü Selin dürüst ve yardımseverdi.

Birkaç ay sonra Merve, İstanbul hayatından [hoşlanmaya|hoşlanmak -den] başladı. Artık şehrin sunduğu fırsatlara [sahipti|sahip olmak -e] ve bu fırsatlardan en iyi şekilde yararlanmak istiyordu. Yeni bir şehirde hayat kurmak zor olabilir, ama [vazgeçmemek|vazgeçmek -den] her şeyi değiştirebilir.

### tr-b1-vocab-emotions-relationships (long)

13 items, aim 12, 1 attempt(s), 22.2s

**Yıllar Sonra Bir Mektup**

Sevgili Leyla,

Sana bu mektubu yazmak için uzun süre bekledim. Belki de yazmaktan korktum, ne diyeceğimi bilemedim. Ama artık içimde biriken her şeyi seninle paylaşmak istiyorum.

Aramızdaki [ayrılığın|ayrılık] üzerinden üç yıl geçti. O günleri düşününce hâlâ [üzüntü|üzüntü] duyuyorum. Seninle geçirdiğimiz zamanları, birlikte güldüğümüz anları, paylaştığımız [neşeyi|neşe] [özlüyorum|özlem]. Belki de o dönemde sana yeterince [empati|empati] gösteremedim. Kendi sorunlarıma o kadar dalmıştım ki senin hissettiklerini görmezden geldim. Bu bende büyük bir [hayal kırıklığı|hayal kırıklığı] yarattı — ama en çok sende yarattığını biliyorum.

O zamanlar aramızdaki [ilişkiyi|ilişki] korumak için yeterince çaba göstermedim. Sana karşı dürüst olmalıydım. [Güven|güven], her dostluğun temelidir ve ben o temeli sarstım. Bunun için çok [utanç|utanç] duydum.

Şimdi her şey daha net görünüyor. Senin benim hayatımdaki değerini anlıyorum. Yıllarca bana gösterdiğin [sevgi|sevgi] ve [saygı|saygı] için sonsuz [minnettarlık|minnettarlık] duyuyorum. Sen hep yanımda oldun; ben ise bazen seni ihmal ettim.

Geçen ay ortak arkadaşımız Mert'ten seni duydum. Yeni bir işe başlamışsın, çok heyecanlanmışsın. Bu haberi duyunca ben de heyecanlandım ve içimde bir [gurur|gurur] hissettim — sanki küçük kardeşimin başarısını kutlar gibi.

Umarım bir gün yüz yüze konuşabiliriz. Senden özür dilemek ve yeniden başlamak istiyorum. Eğer bana bir şans verirsen, bu kez gerçekten dinleyeceğim, gerçekten orada olacağım.

Sevgiyle,
Deniz

### tr-b2-vocab-economy-business (short)

8 items, aim 6, 1 attempt(s), 9.5s

**Küçük Bir Şirketin Büyük Kararı**

Ankara'da kurulan küçük bir teknoloji şirketi olan TeknoNova, son iki yılda hızla [büyüdü|büyümek]. Ancak yöneticiler, bazı ürün hatlarının [kârsız|kârsız] olduğunu fark etti ve bu alanlara [yatırım|yatırım yapmak] [yapmayı|yatırım yapmak] durdurdu. Şirket, [kâr|kâr] elde etmek için [sürdürülebilir|sürdürülebilir] bir iş modeli geliştirmeye odaklandı. Bunun yanı sıra yönetim kurulu, pazardaki [rekabete|rekabet] karşı daha güçlü durmak amacıyla rakip bir firma ile [birleşmeyi|birleşmek] görüştü. Uzmanlar, doğru bir yatırım stratejisiyle şirketin [finans|finans] sektöründe de söz sahibi olabileceğini belirtti.
