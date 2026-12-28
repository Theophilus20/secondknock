import type { FixText } from "./fixes";
import type { Lang } from "./i18n";

type Words = [symptom: string, cause: string, steps: string, parts: string];

/** The sample repairs in the other languages, in the order they are listed in seed.ts. */
const SAID: Partial<Record<Lang, Words>>[] = [
  {
    es: ["La lámpara no carga con su panel, ni a pleno sol", "Las soldaduras del puerto de carga se han despegado de la placa", "Compruebe que hay de 5 a 6 V en el conector del panel. Cambie el puerto de carga, suelde de nuevo todos sus contactos y tire suavemente del conector para probarlo", "Puerto de carga"],
    fr: ["La lampe ne charge pas avec son panneau, même en plein soleil", "Les soudures du port de charge se sont décollées de la carte", "Vérifiez qu'il y a de 5 à 6 V à la prise du panneau. Remplacez le port de charge, ressoudez tous ses contacts et tirez doucement sur la prise pour tester", "Port de charge"],
    pt: ["A lâmpada não carrega com o painel, nem com sol forte", "As soldaduras da porta de carga descolaram-se da placa", "Verifique se há 5 a 6 V na ficha do painel. Troque a porta de carga, volte a soldar todos os contactos e puxe a ficha com cuidado para testar", "Porta de carga"],
    sw: ["Taa haichaji kwa paneli yake, hata kwenye jua kali", "Lehemu za tundu la chaji zimeachana na bodi", "Kagua kama kuna 5 hadi 6 V kwenye plagi ya paneli. Badilisha tundu la chaji, lehemu upya sehemu zake zote kisha vuta plagi taratibu kujaribu", "Tundu la chaji"],
    ar: ["المصباح لا يشحن من لوحه حتى في الشمس القوية", "انفصلت لحامات منفذ الشحن عن اللوحة الإلكترونية", "تأكد من وجود 5 إلى 6 V عند قابس اللوح. استبدل منفذ الشحن، وأعد لحام كل نقاطه، ثم اسحب القابس برفق للتجربة", "منفذ شحن"],
    hi: ["तेज़ धूप में भी लैंप अपने पैनल से चार्ज नहीं होता", "चार्जिंग पोर्ट के टाँके बोर्ड से उखड़ गए हैं", "देखें कि पैनल के प्लग पर 5 से 6 V आ रहा है। चार्जिंग पोर्ट बदलें, उसके सारे टाँके दोबारा लगाएँ और जाँचने के लिए प्लग को हल्के से खींचें", "चार्जिंग पोर्ट"],
  },
  {
    es: ["La lámpara no carga al sol", "Suciedad en el puerto de carga", "Limpie los contactos del puerto de carga con un cepillo seco", ""],
    fr: ["La lampe ne charge pas au soleil", "Saleté dans le port de charge", "Nettoyez les contacts du port de charge avec une brosse sèche", ""],
    pt: ["A lâmpada não carrega ao sol", "Sujidade na porta de carga", "Limpe os contactos da porta de carga com uma escova seca", ""],
    sw: ["Taa haichaji kwenye jua", "Uchafu kwenye tundu la chaji", "Safisha sehemu za ndani za tundu la chaji kwa brashi kavu", ""],
    ar: ["المصباح لا يشحن في الشمس", "أوساخ في منفذ الشحن", "نظّف نقاط التلامس في منفذ الشحن بفرشاة جافة", ""],
    hi: ["लैंप धूप में चार्ज नहीं होता", "चार्जिंग पोर्ट में गंदगी", "चार्जिंग पोर्ट के संपर्क सूखे ब्रश से साफ़ करें", ""],
  },
  {
    es: ["La lámpara se apaga después de una hora, aunque haya cargado todo el día", "Celda de litio gastada que baja de 3 V con la lámpara encendida", "Mida la celda con la lámpara encendida. Si baja de 3 V, ponga una celda nueva del mismo tipo y capacidad", "Celda de litio del mismo tipo y capacidad"],
    fr: ["La lampe s'éteint après une heure, même après une journée entière de charge", "Cellule au lithium usée qui passe sous 3 V quand la lampe est allumée", "Mesurez la cellule avec la lampe allumée. Si elle passe sous 3 V, mettez une cellule neuve du même type et de même capacité", "Cellule au lithium, même type et même capacité"],
    pt: ["A lâmpada apaga-se ao fim de uma hora, mesmo depois de um dia inteiro a carregar", "Célula de lítio gasta que desce abaixo de 3 V com a lâmpada acesa", "Meça a célula com a lâmpada acesa. Se descer abaixo de 3 V, ponha uma célula nova do mesmo tipo e capacidade", "Célula de lítio do mesmo tipo e capacidade"],
    sw: ["Taa inazima baada ya saa moja, hata ikichajiwa siku nzima", "Seli ya lithiamu iliyochoka inayoshuka chini ya 3 V taa ikiwaka", "Pima seli taa ikiwa imewashwa. Ikishuka chini ya 3 V, weka seli mpya ya aina na uwezo uleule", "Seli ya lithiamu ya aina na uwezo uleule"],
    ar: ["ينطفئ المصباح بعد ساعة، حتى بعد يوم كامل من الشحن", "خلية ليثيوم مستهلكة ينخفض جهدها عن 3 V والمصباح مضاء", "قس جهد الخلية والمصباح مضاء. إذا انخفض عن 3 V فركّب خلية جديدة من النوع والسعة نفسهما", "خلية ليثيوم من النوع والسعة نفسهما"],
    hi: ["पूरे दिन चार्ज करने पर भी लैंप एक घंटे बाद बंद हो जाता है", "लिथियम सेल कमज़ोर है और लैंप जलने पर 3 V से नीचे चला जाता है", "लैंप जलाकर सेल नापें। अगर 3 V से नीचे जाए, तो उसी प्रकार और क्षमता का नया सेल लगाएँ", "उसी प्रकार और क्षमता का लिथियम सेल"],
  },
  {
    es: ["La luz de la batería sigue roja después de un día de sol y las lámparas se apagan pronto", "Conector del cable del panel corroído", "Mida el voltaje en los dos extremos del cable del panel. Corte el extremo corroído y ponga un conector sellado", "Conector sellado"],
    fr: ["Le voyant de la batterie reste rouge après une journée de soleil et les lampes s'éteignent tôt", "Connecteur du câble du panneau corrodé", "Mesurez la tension aux deux bouts du câble du panneau. Coupez le bout corrodé et posez un connecteur étanche", "Connecteur étanche"],
    pt: ["A luz da bateria continua vermelha depois de um dia de sol e as lâmpadas apagam-se cedo", "Conector do cabo do painel corroído", "Meça a tensão nas duas pontas do cabo do painel. Corte a ponta corroída e ponha um conector vedado", "Conector vedado"],
    sw: ["Taa ya betri inabaki nyekundu baada ya siku ya jua, na taa zinazima mapema", "Kiunganishi cha kebo ya paneli kimeshika kutu", "Pima volti kwenye ncha zote mbili za kebo ya paneli. Kata ncha yenye kutu na uweke kiunganishi kilichozibwa", "Kiunganishi kilichozibwa"],
    ar: ["يبقى ضوء البطارية أحمر بعد يوم مشمس، وتنطفئ المصابيح مبكرًا", "وصلة كابل اللوح متآكلة", "قس الجهد عند طرفي كابل اللوح. اقطع الطرف المتآكل وركّب وصلة محكمة الإغلاق", "وصلة محكمة الإغلاق"],
    hi: ["धूप वाले दिन के बाद भी बैटरी की बत्ती लाल रहती है और लैंप जल्दी बंद हो जाते हैं", "पैनल की केबल के कनेक्टर में ज़ंग", "पैनल की केबल के दोनों सिरों पर वोल्टेज नापें। ज़ंग लगा सिरा काटकर सीलबंद कनेक्टर लगाएँ", "सीलबंद कनेक्टर"],
  },
  {
    es: ["El inversor pita y se apaga en cuanto arranca una nevera o un hervidor", "Bornes de la batería flojos y corroídos", "Limpie los dos bornes de la batería, ponga terminales de cable nuevos, apriételos y compruebe el voltaje con carga", "Dos terminales de cable"],
    fr: ["L'onduleur bipe et s'arrête dès qu'un frigo ou une bouilloire démarre", "Bornes de batterie desserrées et corrodées", "Nettoyez les deux bornes de la batterie, posez des cosses neuves, serrez-les et vérifiez la tension en charge", "Deux cosses de câble"],
    pt: ["O inversor apita e desliga-se assim que um frigorífico ou uma chaleira arranca", "Terminais da bateria soltos e corroídos", "Limpe os dois terminais da bateria, ponha terminais de cabo novos, aperte-os e verifique a tensão com carga", "Dois terminais de cabo"],
    sw: ["Inveta inalia na kuzima mara tu friji au birika linapoanza", "Vituo vya betri vimelegea na vina kutu", "Safisha vituo vyote viwili vya betri, weka vichwa vipya vya kebo, vikaze kisha pima volti ikiwa na mzigo", "Vichwa viwili vya kebo"],
    ar: ["العاكس يصفر وينطفئ فور تشغيل ثلاجة أو غلاية", "أقطاب البطارية مرتخية ومتآكلة", "نظّف قطبي البطارية، وركّب رؤوس كابلات جديدة، وشدّها، ثم افحص الجهد مع الحمل", "رأسا كابل"],
    hi: ["फ्रिज या केतली चलते ही इन्वर्टर बीप करके बंद हो जाता है", "बैटरी के टर्मिनल ढीले हैं और उनमें ज़ंग लगा है", "बैटरी के दोनों टर्मिनल साफ़ करें, नए केबल लग लगाएँ, उन्हें कसें और लोड के साथ वोल्टेज जाँचें", "दो केबल लग"],
  },
  {
    es: ["El teléfono solo carga si se sujeta el cable inclinado", "Pelusa apretada en el fondo del puerto de carga", "Apague el teléfono. Saque la pelusa con un palillo de madera y compruebe que el conector encaja", ""],
    fr: ["Le téléphone ne charge que si on tient le câble de travers", "Peluches tassées au fond du port de charge", "Éteignez le téléphone. Sortez les peluches avec un cure-dent en bois, puis vérifiez que la prise s'enclenche", ""],
    pt: ["O telefone só carrega se o cabo for segurado de lado", "Cotão apertado no fundo da porta de carga", "Desligue o telefone. Tire o cotão com um palito de madeira e verifique se a ficha encaixa", ""],
    sw: ["Simu inachaji tu kebo ikishikwa kwa pembe", "Vumbi la nguo limejaa ndani ya tundu la chaji", "Zima simu. Toa vumbi kwa kijiti cha mbao, kisha hakikisha plagi inaingia vizuri", ""],
    ar: ["لا يشحن الهاتف إلا إذا أُمسك الكابل مائلًا", "وبر متراكم في عمق منفذ الشحن", "أطفئ الهاتف. أخرج الوبر بعود خشبي، ثم تأكد من ثبات القابس في مكانه", ""],
    hi: ["फोन तभी चार्ज होता है जब केबल को टेढ़ा पकड़ा जाए", "चार्जिंग पोर्ट के अंदर रोएँ जमा हैं", "फोन बंद करें। लकड़ी की तीली से रोएँ निकालें, फिर देखें कि प्लग ठीक से बैठता है", ""],
  },
];

export const SAMPLE_WORDS: Partial<Record<Lang, FixText>>[] = SAID.map((by) =>
  Object.fromEntries(Object.entries(by).map(([lang, [symptom, cause, steps, parts]]) => [lang, { symptom, cause, steps, parts }])));
