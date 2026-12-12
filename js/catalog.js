// Padvinker - gangbare supermarktartikelen met afdeling en voorbeeldhoeveelheden.
// Opmaak: "[afdeling|standaard;hoeveelheden]" begint een afdeling;
// daarna per regel "artikel" of "artikel|eigen;hoeveelheden".
import { norm, rankMatches, capFirst } from './model.js';

const RAW = `
[groente en fruit|1 stuk;2 stuks;500 gram;1 kilo;zak]
aardappelen|1 kilo;2,5 kilo;5 kilo;kruimig;vastkokend
krieltjes|500 gram;1 kilo
zoete aardappel|1 stuk;2 stuks;500 gram
uien|1 kilo;3 stuks;net
rode uien|3 stuks;500 gram
sjalotten|zakje
knoflook|1 bol;2 bollen
prei|1 stuk;2 stuks
wortels|500 gram;1 kilo;bos
winterpeen|1 stuk
paprika|1 stuk;3 stuks;rood;geel;groen
tomaten|500 gram;6 stuks
cherrytomaten|bakje;250 gram
komkommer|1 stuk;2 stuks
courgette|1 stuk;2 stuks
aubergine|1 stuk
broccoli|1 stuk;2 stuks
bloemkool|1 stuk;halve
spruitjes|500 gram
sperziebonen|500 gram;250 gram
spinazie|zak;300 gram
andijvie|zak;1 krop
ijsbergsla|1 krop
sla|1 krop;zak
rucola|zak
veldsla|zak
champignons|250 gram;400 gram;bakje
kastanjechampignons|250 gram
witlof|500 gram;3 stuks
rode kool|1 stuk;halve
witte kool|1 stuk;halve
spitskool|1 stuk
zuurkool|500 gram
venkel|1 stuk
selderij|1 bos;stengels
bosui|1 bos
gember|1 stuk
peterselie|bosje
basilicum|plantje;bosje
koriander|bosje
bieslook|bosje
verse kruiden|bakje
avocado|1 stuk;2 stuks;eetrijp
mais|blik;kolven
pompoen|1 stuk;halve
radijs|bos
rode biet|voorgekookt;500 gram
appels|1 kilo;6 stuks;zak;Elstar;Jonagold
peren|1 kilo;4 stuks;Conference
bananen|tros;5 stuks;6 stuks
sinaasappels|net;1 kilo;handsinaasappels;persinaasappels
mandarijnen|net;1 kilo
citroenen|1 stuk;2 stuks;net
limoenen|1 stuk;2 stuks
druiven|bakje;500 gram;pitloos
aardbeien|bakje;500 gram
blauwe bessen|bakje
frambozen|bakje
kiwi|4 stuks;6 stuks
mango|1 stuk
ananas|1 stuk
meloen|1 stuk;halve
watermeloen|1 stuk;kwart
nectarines|4 stuks;500 gram
pruimen|500 gram
granaatappel|1 stuk
gesneden groente|zak;wokgroente;soepgroente
salade|bakje;zak
fruitsalade|bakje
[brood en bakkerij|1 stuk;2 stuks;heel;half;gesneden]
brood|heel;half;volkoren;wit;bruin;meergranen
volkorenbrood|heel;half
witbrood|heel;half
stokbrood|1 stuk;2 stuks;afbak
croissants|4 stuks;6 stuks;afbak
broodjes|4 stuks;6 stuks;afbak;zak
krentenbollen|6 stuks;zak
beschuit|1 rol;pak
knäckebröd|pak
crackers|pak
wraps|pak;6 stuks
pita|pak
tijgerbrood|heel;half
pistolets|6 stuks;afbak
[zuivel|1 stuk;1 liter;pak;fles]
melk|1 liter;1,5 liter;2 liter;halfvol;vol;mager
halfvolle melk|1 liter;1,5 liter;2 liter
volle melk|1 liter;1,5 liter
karnemelk|1 liter
chocolademelk|1 liter;pakjes
yoghurt|1 liter;500 gram;Griekse;volle
Griekse yoghurt|500 gram;1 kilo
kwark|500 gram;magere;volle
vla|1 liter;vanille;chocolade
toetjes|4-pack;bekers
slagroom|250 ml;500 ml;spuitbus
kookroom|250 ml
crème fraîche|125 ml;200 ml
zure room|125 ml
boter|250 gram;roomboter;ongezouten
roomboter|250 gram
margarine|kuipje;pakje
halvarine|kuipje
eieren|6 stuks;10 stuks;12 stuks;scharrel;vrije uitloop
plantaardige melk|1 liter;haver;soja;amandel
havermelk|1 liter
sojamelk|1 liter
drinkyoghurt|1 liter;flesjes
[kaas|stuk;plakken;geraspt;200 gram;500 gram]
kaas|plakken;stuk;jong;belegen;oud
jonge kaas|plakken;stuk
belegen kaas|plakken;stuk
oude kaas|plakken;stuk
geraspte kaas|zak;150 gram
smeerkaas|kuipje
roomkaas|kuipje;Philadelphia
mozzarella|1 bol;2 bollen;geraspt
feta|blok;blokjes
geitenkaas|rol;plakken
brie|stuk
camembert|stuk
parmezaanse kaas|stuk;geraspt
cheddar|plakken;geraspt
hüttenkäse|bakje
mascarpone|bakje
[vleeswaren|pak;100 gram;150 gram;plakken]
ham|plakken;pak;achterham;beenham
kipfilet beleg|pak
rookvlees|pak
salami|pak;plakken
cervelaat|pak
leverworst|stuk;plakken
filet americain|bakje
paté|stuk
boterhamworst|pak
kalkoenfilet beleg|pak
spek|reepjes;blokjes;plakken
spekjes|bakje;150 gram
chorizo|stuk;plakken
rookworst|1 stuk;2 stuks
knakworsten|blik;pak
[vlees|1 stuk;500 gram;1 kilo;pak]
gehakt|500 gram;1 kilo;rundergehakt;half-om-half
rundergehakt|500 gram
kipfilet|500 gram;1 kilo;2 stuks;reepjes
kippendijen|500 gram
kippenpoten|4 stuks;6 stuks
hele kip|1 stuk
kipgehakt|500 gram
shoarma|500 gram
biefstuk|2 stuks;4 stuks
runderlappen|500 gram
stoofvlees|500 gram;1 kilo
varkenshaas|1 stuk
karbonades|2 stuks;4 stuks
speklappen|4 stuks;500 gram
hamburgers|4 stuks;pak
slavinken|4 stuks
saucijzen|4 stuks
gehaktballen|4 stuks;pak
braadworst|4 stuks
schnitzels|2 stuks;4 stuks
vleesvervanger|pak;gehakt;burgers;stukjes
vegetarisch gehakt|pak
vegaburgers|pak
tofu|blok
tempeh|pak
[vis|1 stuk;2 stuks;pak;250 gram]
zalm|2 stuks;filet;gerookt
gerookte zalm|pak;100 gram
kabeljauw|2 stuks;filet
pangasius|2 stuks;filet
tonijn|blik;steak
garnalen|bakje;pak;gepeld
mosselen|1 kilo;2 kilo
haring|2 stuks;4 stuks;bakje
makreel|stuk;blik
kibbeling|bakje
vissticks|pak;doos
[diepvries|zak;doos;pak]
diepvriesgroente|zak;erwten;spinazie;sperziebonen
diepvriesspinazie|zak;blokjes
doperwten|zak;blik
diepvriesfruit|zak
patat|zak;1 kilo
friet|zak;1 kilo
kroketten|doos;4 stuks
frikandellen|doos
bitterballen|doos
pizza|1 stuk;2 stuks;margherita
ijs|bak;1 liter;vanille;raketjes
waterijsjes|doos
diepvriesmaaltijd|1 stuk;2 stuks
loempia's|doos
bladerdeeg|pak;rol
[pasta, rijst en wereldkeuken|pak;500 gram;1 kilo]
spaghetti|500 gram;1 kilo;volkoren
macaroni|500 gram
penne|500 gram
fusilli|500 gram
tagliatelle|500 gram
lasagnebladen|pak
verse pasta|pak
tortellini|pak
rijst|1 kilo;2 kilo;basmati;zilvervlies;pandan
basmatirijst|1 kilo
zilvervliesrijst|1 kilo
risottorijst|pak
couscous|pak;500 gram
bulgur|pak
quinoa|pak
noedels|pak;mie;rijstnoedels
mie|pak;250 gram
tortilla's|pak
taco's|pak
nasi kruiden|pakje
bami kruiden|pakje
kroepoek|zak
sambal|pot;oelek;badjak
sojasaus|fles;ketjap
ketjap|fles
kokosmelk|blik;400 ml
currypasta|pot;rood;groen
pindasaus|pot;pakje
woksaus|fles;zakje
taco kruiden|zakje
[conserven en soep|blik;pot;pak]
tomatenblokjes|blik;2 blikken
tomatenpuree|blikje;tube
passata|pak;fles
pastasaus|pot;2 potten
kidneybonen|blik
kikkererwten|blik;pot
witte bonen|blik;in tomatensaus
bruine bonen|blik;pot
linzen|blik;pot
maïs|blik;3-pack
olijven|pot;zwart;groen
augurken|pot
zilveruitjes|pot
appelmoes|pot;blik
soep|blik;pak;zak
bouillon|blokjes;pot;tomaat
bouillonblokjes|pak;kip;groente;rund
champignonsoep|blik
tomatensoep|blik;pak
[sauzen, olie en kruiden|fles;pot;pakje]
olijfolie|fles;1 liter;extra vierge
zonnebloemolie|fles;1 liter
bakboter|fles;pakje
azijn|fles
balsamicoazijn|fles
mayonaise|tube;pot
fritessaus|pot;fles
ketchup|fles;tomaat;curry
mosterd|pot;tube;grove
slasaus|fles
pesto|pot;groen;rood
zout|pak;zeezout
peper|molen;potje;zwart
paprikapoeder|potje
kerrie|potje
kaneel|potje
oregano|potje
italiaanse kruiden|potje
nootmuskaat|potje
chilivlokken|potje
jus|pakje;pot
[ontbijt en beleg|pot;pak;1 stuk]
pindakaas|pot;grof;fijn;600 gram
hagelslag|pak;melk;puur
chocoladepasta|pot
jam|pot;aardbei;abrikozen
honing|pot;knijpfles
appelstroop|pot
vlokken|pak
muesli|pak
cruesli|pak
cornflakes|pak
havermout|pak;500 gram
ontbijtkoek|1 stuk;gesneden
sandwichspread|pot
smeerworst|stuk
[koffie, thee en dranken|pak;fles;krat]
koffie|pak;bonen;gemalen;cups;pads
koffiebonen|1 kilo;500 gram
koffiepads|pak
koffiecups|doos
oploskoffie|pot
koffiemelk|pakje;fles;cupjes
thee|doos;groene;zwarte;kruiden
water|fles;6-pack;bruisend;plat
bruisend water|fles;6-pack
frisdrank|fles;1,5 liter;6-pack
cola|1,5 liter;6-pack;zero
sinaasappelsap|1 liter;1,5 liter;vers
appelsap|1 liter;1,5 liter
limonadesiroop|fles
ice tea|1,5 liter;6-pack
bier|krat;6-pack;blikken;flesjes
alcoholvrij bier|6-pack
wijn|1 fles;2 flessen;rood;wit;rosé
rode wijn|1 fles;2 flessen
witte wijn|1 fles;2 flessen
[koek, snoep en chips|zak;pak;1 stuk]
koekjes|pak;2 pakken
biscuit|pak
stroopwafels|pak
speculaas|pak
ontbijtkoekjes|pak
rijstwafels|pak
chocolade|reep;puur;melk;wit
snoep|zak
drop|zak;zout;zoet
pepermunt|rol;zak
kauwgom|pak
chips|zak;naturel;paprika;groot
tortillachips|zak
popcorn|zak;magnetron
nootjes|zak;borrelnoten
pinda's|zak;gezouten
cashewnoten|zak
amandelen|zak
walnoten|zak
rozijnen|doosje;zak
dadels|bakje
gedroogd fruit|zak
mueslirepen|pak
[bakken|pak;zakje]
bloem|1 kilo;pak
zelfrijzend bakmeel|pak
suiker|1 kilo;kristal;basterd
poedersuiker|pak
basterdsuiker|pak;wit;bruin
vanillesuiker|zakjes
bakpoeder|zakjes
gist|zakjes
cacaopoeder|pak
cakemix|pak
pannenkoekenmix|pak
maizena|pak
chocoladestukjes|zak
[baby en kind|pak]
luiers|pak;maat 3;maat 4;maat 5
billendoekjes|pak;3-pack
babyvoeding|potje;2 potjes
flesvoeding|blik
knijpfruit|zakje;4-pack
[huisdier|zak;blik;doos]
kattenvoer|zakjes;blik;doos;brokken
kattenbrokken|zak;2 kilo
kattenbakvulling|zak;10 liter
kattensnoepjes|zakje
hondenvoer|blik;zak;brokken
hondensnoepjes|zakje
[huishouden en schoonmaak|1 stuk;pak;fles]
wc-papier|pak;8 rollen;16 rollen
keukenpapier|pak;2 rollen;4 rollen
tissues|doos;pak
afwasmiddel|fles
vaatwastabletten|doos
vaatwaszout|pak
glansspoelmiddel|fles
wasmiddel|fles;doos;color;wit
wasverzachter|fles
allesreiniger|fles
wc-reiniger|fles
schoonmaakazijn|fles
ontkalker|fles
sponsjes|pak
vaatdoekjes|pak
vuilniszakken|rol;60 liter
afvalzakken|rol
boterhamzakjes|doos
diepvrieszakjes|doos
aluminiumfolie|rol
huishoudfolie|rol
bakpapier|rol
batterijen|pak;AA;AAA
lampjes|1 stuk
kaarsen|pak;waxinelichtjes
waxinelichtjes|pak
lucifers|doosje
[verzorging|1 stuk;fles;tube;pak]
tandpasta|tube;2 tubes
tandenborstel|1 stuk;2-pack
mondwater|fles
shampoo|fles
conditioner|fles
douchegel|fles;2 flessen
zeep|fles;navulling;stuk
handzeep|pompje;navulling
deodorant|spuitbus;roller
scheermesjes|pak
scheerschuim|bus
bodylotion|fles
zonnebrand|fles;factor 30;factor 50
watten|zak
wattenstaafjes|doos
maandverband|pak
tampons|doos
pleisters|doos
paracetamol|doosje
handcrème|tube
`;

function parse(raw) {
  const out = [];
  let dept = '', defaults = [];
  for (const line of raw.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith('[')) {
      const [d, q = ''] = line.slice(1, -1).split('|');
      dept = d;
      defaults = q.split(';').filter(Boolean);
      continue;
    }
    const [name, q = ''] = line.split('|');
    const own = q.split(';').filter(Boolean);
    out.push({ name: capFirst(name), dept, qty: [...own, ...defaults] });
  }
  return out;
}

export const CATALOG = parse(RAW);
const byName = new Map(CATALOG.map((c) => [norm(c.name), c]));

export const catalogItem = (name) => byName.get(norm(name)) || null;

// Gangbare artikelen die bij de zoekterm passen, zonder namen die je al hebt.
export function searchCatalog(query, excludeNames = new Set()) {
  if (!norm(query)) return [];
  return rankMatches(CATALOG.filter((c) => !excludeNames.has(norm(c.name))), query);
}

// Standaardhoeveelheden: van het gangbare artikel met dezelfde naam,
// anders van de afdeling.
export function defaultQty(product) {
  const c = product && catalogItem(product.name);
  if (c) return c.qty;
  const d = product?.dept && CATALOG.find((x) => norm(x.dept) === norm(product.dept));
  return d ? d.qty.slice(-5) : ['1 stuk', '2 stuks', 'pak'];
}
