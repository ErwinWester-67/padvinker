// Padvinker - gangbare supermarktartikelen met categorie en voorbeeldhoeveelheden.
//
// Opmaak van RAW:
// - "[categorie-id|standaard;hoeveelheden]" begint een sectie. De id moet in
//   categories.js staan (anders gooit parse() een fout, zodat een tikfout meteen
//   opvalt in de tests). De standaardhoeveelheden gelden voor elk artikel in de sectie.
// - daarna per regel "artikel" of "artikel|eigen;hoeveelheden". Eigen hoeveelheden
//   komen in de suggesties vóór die van de sectie.
// - aliassen: "artikel=alias,alias|…": andere woorden of schrijfwijzes voor
//   hetzelfde artikel (patat/friet, Spa → water, sinasappel). Een alias vindt het
//   artikel bij zoeken (rankMatches, tussen woordbegin en meervoud) en geeft de
//   categorie en hoeveelheden (catalogMatch). Typt de gebruiker zelf een alias,
//   dan blijft zijn eigen woord de productnaam: alleen catalogItem() (de echte
//   naam) mag een naam rechtzetten. Een alias mag geen naam of andere alias zijn
//   (test in model2.test.js).
//
// Indeling: naar waar een artikel in een gangbare supermarkt meestal ligt, niet naar
// wat het "is". Voorbeelden: crackers en beschuit bij Ontbijt (niet bij Brood),
// wraps en ketjap bij Wereldkeuken, verse pasta bij Maaltijden (koeling).
// Secties staan in de volgorde van de standaardroute (zie categories.js).
import { norm, compact, fold, stem, rankMatches, capFirst, nameWords, wordVariants, STOP } from './model.js';
import { CATEGORIES, OTHER, categoryByText } from './categories.js';

const RAW = `
[groente-fruit|1 stuk;2 stuks;500 gram;1 kilo;zak]
aardappelen=aardappels,piepers|1 kilo;2,5 kilo;5 kilo;kruimig;vastkokend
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
spruitjes=spruiten|500 gram
sperziebonen=boontjes|500 gram;250 gram
spinazie|zak;300 gram
andijvie|zak;1 krop
ijsbergsla=ijsberg|1 krop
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
venkel=venkelknol|1 stuk
selderij|1 bos;stengels
bosui=lente-ui,lente-uitje,lente-uitjes|1 bos
gember|1 stuk
peterselie|bosje
basilicum|plantje;bosje
koriander|bosje
bieslook|bosje
verse kruiden|bakje
avocado|1 stuk;2 stuks;eetrijp
maïskolven|2 stuks;4 stuks
pompoen|1 stuk;halve
radijs|bos
rode biet|voorgekookt;500 gram
appels|1 kilo;6 stuks;zak;Elstar;Jonagold
peren|1 kilo;4 stuks;Conference
bananen|tros;5 stuks;6 stuks
sinaasappels=sinasappels,sinasappel|net;1 kilo;handsinaasappels;persinaasappels
mandarijnen=clementines|net;1 kilo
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
gesneden groente=groentemix|zak;wokgroente;soepgroente
slamix=gemengde sla|zak
ovengroente|zak;600 gram
salade|bakje;zak
fruitsalade|bakje
pastinaak
knolselderij
koolrabi
raapstelen
postelein
paksoi
chinese kool
savooiekool
boerenkool
rode paprika
gele paprika
groene paprika
puntpaprika
snoeptomaten
trostomaten
vleestomaten
romatomaten
snoepgroente
snijbonen
tuinbonen
peultjes
sugarsnaps
kapucijners vers
taugé
asperges|bos;500 gram;1 kilo
groene asperges|bos
artisjok
rabarber
butternut
flespompoen
kastanjes
paddenstoelen
oesterzwammen
shiitake
portobello
kruidenmix
dille
munt
tijm
rozemarijn
salie
dragon
citroengras
rode peper|1 stuk;2 stuks;zakje
chilipeper
jalapeño
groene kool
little gem
romaine sla
eikenbladsla
lollo rosso
babyspinazie
waterkers
tuinkers
alfalfa
spinaziemix
stamppotgroente
soepgroente
wokgroente
roerbakgroente
nasigroente
bamigroente
rauwkost
coleslaw
wortelsalade
komkommersalade
roseval
bildstar
frietaardappelen
aardappelschijfjes
aardappelpartjes
voorgekookte aardappelen
rode bieten gekookt
knoflookteentjes
elstar
jonagold
granny smith
pink lady
goudreinet
handperen
stoofperen
conference peren
doyenne peren
plantain=bakbanaan
grapefruit
pomelo
kumquat
passievrucht
papaja
lychees
kokosnoot
vijgen
dadels vers
abrikozen
perziken
kersen
bramen
rode bessen
cranberries=cranberry
kruisbessen
physalis
honingmeloen
galiameloen
cantaloupe
blauwe druiven
witte druiven
pitloze druiven
appelpartjes
ananasstukjes
mangostukjes
granaatappelpitjes
fruitbakje
smoothiefruit
avocado eetrijp
kurkuma vers
microgroenten
eetbare bloemen
kropsla
zwarte bessen=zwarte besjes
paddenstoelenmix

[brood|1 stuk;2 stuks;heel;half;gesneden]
brood|heel;half;volkoren;wit;bruin;meergranen
volkorenbrood=bruin brood|heel;half
witbrood|heel;half
stokbrood=baguette|1 stuk;2 stuks;afbak
croissants=croissant|4 stuks;6 stuks;afbak
broodjes|4 stuks;6 stuks;afbak;zak
krentenbollen=krentenbol|6 stuks;zak
pita|pak
tijgerbrood|heel;half
pistolets|6 stuks;afbak
meergranenbrood
speltbrood
roggebrood
zuurdesembrood
maisbrood
waldkorn
fijn volkoren
grof volkoren
tarwebrood
casinobrood
desembrood
glutenvrij brood
suikerbrood
krentenbrood
rozijnenbrood
paasbrood
kerststol
stol
zachte bollen
witte bollen
bruine bollen
kaiserbroodjes
harde broodjes
afbakbroodjes
afbakstokbrood
ciabatta
focaccia
bagels
pistoletjes
mini croissants
chocoladebroodjes
saucijzenbroodjes
worstenbroodjes
kaasbroodjes
appelflappen
gevulde koeken
roomboterkoekjes
appeltaart
vlaai
taart
tompoucen
moorkoppen
donuts
muffins
cake
plakcake
sneeuwballen
oliebollen
hamburgerbroodjes=broodjes voor hamburger,hamburgerbolletjes
hotdogbroodjes
tosti brood
naan
turks brood
pitabroodjes
pinsa
pizzabodem
broodmix
beschuitbollen
eierkoeken
bolletjes=bolletje
flatbread=platbrood

[vlees|1 stuk;500 gram;1 kilo;pak]
gehakt=half-om-half gehakt|500 gram;1 kilo;rundergehakt;half-om-half
rundergehakt|500 gram
kipfilet=kippenborst|500 gram;1 kilo;2 stuks;reepjes
kippendijen=kippendijfilet|500 gram
kippenpoten|4 stuks;6 stuks
hele kip|1 stuk
kipgehakt|500 gram
shoarma|500 gram
biefstuk=steak|2 stuks;4 stuks
runderlappen|500 gram
stoofvlees=runderpoulet|500 gram;1 kilo
varkenshaas|1 stuk
karbonades=koteletten|2 stuks;4 stuks
speklappen=buikspek|4 stuks;500 gram
hamburgers=burgers|4 stuks;pak
slavinken|4 stuks
saucijzen|4 stuks
gehaktballen|4 stuks;pak
braadworst|4 stuks
schnitzels|2 stuks;4 stuks
spek|reepjes;blokjes;plakken
spekjes=spekblokjes,spekreepjes|bakje;150 gram
rookworst|1 stuk;2 stuks
rundergehaktballen
kippenvleugels
kippenbouten
kipdrumsticks
kipshoarma
kippengyros
gyros
kipsaté
saté
babi pangang
kipreepjes
kipschnitzel
cordon bleu
kip cordon bleu
kalkoenfilet
eendenborst
lamsrack
lamskoteletten
lamsgehakt
lamsbout
runderriblappen
sukadelappen
riblappen
draadjesvlees
hachee vlees
rosbief
entrecote
ribeye
tournedos
ossenhaas
kogelbiefstuk
runderburgers
varkensfilet
varkenslapjes
varkensschnitzel
hamlappen
fricandeau
procureur
spareribs
varkensgehakt
fijne braadworst
grove braadworst
chipolataworstjes
merguez
bbq worstjes
bbq pakket
gourmetschotel=gourmetvlees
fonduevlees
steengrillvlees
blinde vinken
gehaktschijven
cevapcici
kipburgers
kipworst
kipnuggets
kippenlevertjes
ontbijtspek
bacon
pancetta
katenspek
gerookt spek
rundvlees
varkensvlees
lamsvlees
wild
konijn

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
zalmfilet
zalmmoten
verse tonijn
tilapia
koolvis
schelvis
heek
zeebaars
dorade
forel
gerookte forel
gerookte makreel
paling
gerookte paling
sardines vers
scholfilet
schol
tong
zeeduivel
lekkerbekjes
gebakken vis
visfilet
vispakket
kabeljauwhaas
noordzeekrab
krab
surimi
kreeft
gamba's|pak;250 gram
grote garnalen
hollandse garnalen
cocktailgarnalen
inktvis
calamares
octopus
sint-jakobsschelpen
oesters
kokkels
vongole
zure haring
rolmops
bokking
ansjovis
viskoekjes
fishcakes
zalmburgers

[vega|pak;bakje]
vleesvervanger|pak;gehakt;burgers;stukjes
vegetarisch gehakt=vegagehakt|pak
vegaburgers=vegetarische burgers,vegaburger|pak
tofu|blok
tempeh|pak
vegetarische kipstukjes
vegetarische schnitzel
vegetarische balletjes
vegetarische worstjes
vegetarische nuggets
vegetarische shoarma
vegetarische spekjes
vegetarische kipburger
vegan gehakt
seitan
falafel
groenteburgers
bonenburgers
quornstukjes
quorn
lupine
tofublokjes
gerookte tofu
zijden tofu
edamame
hummus|bakje;pot
vegan kaas
vegan beleg
plantaardige yoghurt
sojayoghurt

[maaltijden|bakje;pak]
verse pasta|pak
tortellini|pak
lasagne
macaroni maaltijd
nasi
bami
pasta maaltijd
pasta salade
huzarensalade
aardappelsalade
eiersalade
kipkerriesalade
tonijnsalade
zalmsalade
krabsalade
maaltijdsalade
couscoussalade
salade bowl
poke bowl
sushi
wraps belegd
belegde broodjes
sandwiches
verse soep
erwtensoep vers
stamppot
zuurkoolstamppot
hutspot
boerenkoolstamppot
ovenschotel
pizza vers
quiche
verse ravioli
gnocchi
verse lasagnebladen
verse tagliatelle
pastasaus vers
pesto vers
dips
tzatziki
guacamole
knoflooksaus
salsa
tapenade
tapas
antipasti
gevulde olijven
gegrilde groenten
roerbakpakket
maaltijdpakket
hamburgerpakket=burgerpakket,hamburger broodje pakket
bapao=broodje bapao,bapaos
kant-en-klaarmaaltijd
magnetronmaaltijd

[vleeswaren|pak;100 gram;150 gram;plakken]
ham|plakken;pak;achterham;beenham
kipfilet beleg|pak
rookvlees|pak
salami|pak;plakken
cervelaat|pak
leverworst|stuk;plakken
filet americain=americain|bakje
paté|stuk
boterhamworst|pak
kalkoenfilet beleg|pak
smeerworst|stuk
chorizo|stuk;plakken
knakworsten|blik;pak
achterham
beenham
gekookte ham
gerookte ham
rauwe ham
parmaham
serranoham
prosciutto
schouderham
pekelvlees
casselerrib
gebraden gehakt beleg
gebraden kipfilet
rosbief beleg
grillworst
snijworst
fricandeau beleg
leverkaas
pastrami
bresaola
coppa
fuet
droge worst
snackworstjes
cabanossi
bifi
kipsaté beleg
kip-kerrie beleg
vleessalade
ham-kaas
gerookte kip
kalkoenham
gehaktbal beleg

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
parmezaanse kaas=parmezaan,parmigiano|stuk;geraspt
cheddar|plakken;geraspt
hüttenkäse=cottage cheese|bakje
mascarpone|bakje
jong belegen kaas
extra belegen kaas
overjarige kaas
komijnekaas
nagelkaas
kruidenkaas
geitenkaas plakken
schapenkaas
goudse kaas
edammer
leerdammer
maasdammer
gruyère
emmentaler
gouda
kaasplakken
kaas blokjes
geraspte mozzarella
pizzakaas
buffelmozzarella
burrata
mini mozzarella
ricotta
halloumi
grillkaas
gorgonzola
roquefort
blauwe kaas
manchego
pecorino
grana padano
taleggio
raclettekaas
fondue kaas
kaasfondue
smeerkaas light
roomkaas naturel
roomkaas kruiden
boursin
zuivelspread
babybel
kaassnacks
30+ kaas
paturain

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
toetjes=toetje,dessert|4-pack;bekers
slagroom|250 ml;500 ml;spuitbus
kookroom|250 ml
crème fraîche|125 ml;200 ml
zure room|125 ml
boter|250 gram;roomboter;ongezouten
roomboter|250 gram
margarine|kuipje;pakje
halvarine|kuipje
plantaardige melk|1 liter;haver;soja;amandel
havermelk=haverdrink|1 liter
sojamelk=sojadrink|1 liter
drinkyoghurt|1 liter;flesjes
magere melk
lactosevrije melk
houdbare melk
amandelmelk
rijstmelk
kokosdrink
kwark naturel
magere kwark
volle kwark
skyr
kwarkdessert
volle yoghurt
magere yoghurt
halfvolle yoghurt
yoghurt naturel
vruchtenyoghurt
yoghurt met fruit
bulgaarse yoghurt
turkse yoghurt
kinderyoghurt
yoghurtdrank
vanillevla
chocoladevla
aardbeienvla
dikke vla
vlaflip
yoghurt toetje
pudding
chocoladepudding
griesmeelpudding
rijstepap
custard
chocolademousse
tiramisu
panna cotta
spuitbus slagroom
room
ongezouten roomboter
gezouten roomboter
kruidenboter
smeerbare boter
bakmargarine
plantaardige boter
ghee
eiwitshake
proteïne yoghurt
proteïne pudding
milkshake
koffiedrank
ijskoffie
koude koffie
yakult
actimel
kefir
ayran
lassi

[eieren|doos]
eieren=ei,eitjes,eidooier,eidooiers|6 stuks;10 stuks;12 stuks;scharrel;vrije uitloop
scharreleieren
vrije-uitloopeieren
biologische eieren
gekookte eieren
eiwit
kwarteleitjes

[pasta-rijst|pak;500 gram;1 kilo]
spaghetti=spagetti|500 gram;1 kilo;volkoren
macaroni=makaroni|500 gram
penne|500 gram
fusilli|500 gram
tagliatelle|500 gram
lasagnebladen|pak
rijst|1 kilo;2 kilo;basmati;zilvervlies;pandan
basmatirijst|1 kilo
zilvervliesrijst|1 kilo
risottorijst|pak
couscous|pak;500 gram
bulgur|pak
quinoa|pak
volkoren spaghetti
volkoren penne
volkoren macaroni
spaghettini
linguine
farfalle
rigatoni
conchiglie
orecchiette
pappardelle
ravioli
tortellini droog
cannelloni
glutenvrije pasta
eiernoedels
mienestjes
rijstnoedels
udon
soba
ramen
glasnoedels
pandanrijst
jasmijnrijst
wilde rijst
zilvervliesrijst snelkook
kookzakjes rijst
zoete rijst
sushirijst
paellarijst
parelcouscous
volkoren couscous
gierst
boekweit
orzo
polenta
griesmeel

[wereldkeuken|pak;pot;fles]
noedels=noodles|pak;mie;rijstnoedels
mie|pak;250 gram
wraps|pak;6 stuks
tortilla's|pak
taco's=tacoschelpen|pak
taco kruiden|zakje
nasi kruiden|pakje
bami kruiden|pakje
kroepoek|zak
sambal=sambal oelek|pot;oelek;badjak
sojasaus|fles;ketjap
ketjap=kecap|fles
kokosmelk|blik;400 ml
currypasta|pot;rood;groen
pindasaus=satesaus|pot;pakje
woksaus|fles;zakje
mihoen
nasi goreng kruiden
bami goreng kruiden
rendang kruiden
sajoer kruiden
boemboe
atjar
seroendeng
gebakken uitjes
kroepoek pinda
emping
sambal badjak
sriracha
chilisaus=chilli sauce,chili sauce
sweet chilisaus
zoetzure saus
oestersaus
vissaus
hoisinsaus
teriyakisaus
ketjap manis
miso
wasabi
sushi nori
nori
gember ingelegd
rijstazijn
sesamolie
kokosroom
groene currypasta
rode currypasta
gele currypasta
tikka masala saus
korma saus
butter chicken saus
curry saus
naanbrood
pappadums
mango chutney
tortillachips mexicaans
salsa saus
tacosaus
guacamole mix
fajita kruiden
burrito kit
taco kit
enchilada saus
jalapeños
refried beans
couscous kruiden
harissa
ras el hanout
tahin
tahini
falafelmix
griekse kruiden
pitakruiden
shoarmakruiden
gyroskruiden
kebabsaus
loempiavellen
rijstpapier
springrollvellen
dim sum

[conserven-soep|blik;pot;pak]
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
champignonsoep|blik
tomatensoep|blik;pak
tonijn in blik
tonijn in olie
tonijn op water
zalm in blik
sardines
makreel in tomatensaus
ansjovis in blik
knakworstjes in blik
corned beef
leverpastei
gehaktballen in saus
hachee in blik
goulash
chili con carne
ravioli in blik
bruine bonen in blik
witte bonen in tomatensaus
baked beans
doperwten in blik
doperwten en worteltjes
erwten en wortels
sperziebonen in pot
rode kool in pot
rode bieten in pot
kapucijners
groene linzen
rode linzen
zwarte bonen
borlottibonen
limabonen
gemengde bonen
champignons in blik
artisjokharten
zongedroogde tomaten
gegrilde paprika
cocktailtomaten in blik
kappertjes
piccalilly
pickles
amsterdamse uitjes
zuurkool in pot
ananas in blik
perziken in blik
mandarijnen in blik
fruitcocktail
kersen op sap
abrikozen in blik
erwtensoep
groentesoep
kippensoep
ossenstaartsoep
goulashsoep
tomaten-groentesoep
bospaddenstoelensoep
uiensoep
pompoensoep
linzensoep
mosterdsoep
aspergesoep
bouillon in pak
kippenbouillon
runderbouillon
groentebouillon
soep in zak
cup-a-soup
instant soep
noedelsoep
soepballetjes
soepstengels
croutons
smac
tomatenpulp=tomaten pulpa,pulpa
gepelde tomaten

[sauzen-olie|fles;pot]
olijfolie|fles;1 liter;extra vierge
zonnebloemolie|fles;1 liter
bakboter|fles;pakje
azijn|fles
balsamicoazijn=balsamico|fles
mayonaise=mayo|tube;pot
fritessaus|pot;fles
ketchup=tomatenketchup|fles;tomaat;curry
mosterd|pot;tube;grove
slasaus|fles
pesto|pot;groen;rood
jus|pakje;pot
frituurolie
frituurvet
arachideolie
koolzaadolie
kokosolie
sesamzaadolie
walnootolie
olijfolie extra vierge
olie in spray
bakspray
vloeibare bakboter
roomboter om te bakken
witte wijnazijn
rode wijnazijn
appelazijn
natuurazijn
sherryazijn
balsamico crème
mayonaise light
halfvolle mayonaise
knoflookmayonaise
truffelmayonaise
sriracha mayonaise
curry ketchup
curry
zoete mosterd
grove mosterd
dijonmosterd
honingmosterdsaus
barbecuesaus
bbq saus
cocktailsaus
whiskeysaus
joppiesaus
hamburgersaus
tartaarsaus
remouladesaus
yoghurtdressing
caesar dressing
honing-mosterddressing
french dressing
italiaanse dressing
saladedressing
groene pesto
rode pesto
jusblokjes
juspoeder
bearnaisesaus
hollandaisesaus
pepersaus
champignonsaus
kaassaus
witte saus
bechamelsaus
lasagnesaus
bolognesesaus
spaghettisaus
tomatensaus
arrabbiatasaus
carbonarasaus
roomsaus
tapenade pot
worcestershiresaus
tabasco
maggi
citroensap
limoensap

[kruiden|potje;pakje]
zout|pak;zeezout
peper=zwarte peper|molen;potje;zwart
paprikapoeder|potje
kerrie=kerriepoeder|potje
kaneel|potje
oregano|potje
italiaanse kruiden|potje
nootmuskaat|potje
chilivlokken|potje
bouillon|blokjes;pot;tomaat
bouillonblokjes=maggiblokjes|pak;kip;groente;rund
zeezout
grof zeezout
jodiumzout
kruidenzout
selderijzout
knoflookzout
knoflookpoeder
uienpoeder
witte peper
peper uit de molen
cayennepeper
gerookt paprikapoeder
paprikapoeder edelzoet
komijn
koriander gemalen
kurkuma
gemberpoeder
kardemom
kruidnagel
steranijs
laurier=laurierbladen,laurierblad
laurierblaadjes
tijm gedroogd
rozemarijn gedroogd
basilicum gedroogd
peterselie gedroogd
dille gedroogd
bieslook gedroogd
majoraan
dragon gedroogd
provençaalse kruiden
garam masala
currypoeder
vijfkruidenpoeder
speculaaskruiden
koekkruiden
vanillestokje
vanille-extract
gehaktkruiden
kipkruiden
vleeskruiden
viskruiden
aardappelkruiden
groentekruiden
spaghettikruiden
pizzakruiden
chili con carne kruiden
wokkruiden
barbecuekruiden
grillkruiden
mix voor gehakt
kruidenmix zakje
mix voor nasi
mix voor bami
mix voor macaroni
mix voor spaghetti
mix voor chili
mix voor lasagne
mix voor stamppot
mix voor ovenschotel=ovenmix,ovenschotelmix
mix voor bloemkool=bloemkoolmix
mix voor stroganoff=stroganoffmix
mix voor kip=kipmix
mix voor goulash=goulashmix
sesamzaad
maanzaad
lijnzaad
chiazaad
pompoenpitten
zonnebloempitten
chilipoeder
piment
komijnzaad

[bakken|pak;zakje]
bloem=tarwebloem|1 kilo;pak
zelfrijzend bakmeel|pak
suiker=kristalsuiker|1 kilo;kristal;basterd
poedersuiker|pak
basterdsuiker=bruine suiker|pak;wit;bruin
vanillesuiker|zakjes
bakpoeder|zakjes
gist|zakjes
cacaopoeder|pak
cakemix|pak
pannenkoekenmix=pannekoekmix,pannekoekenmix|pak
maizena=maiszetmeel|pak
chocoladestukjes|zak
fijne kristalsuiker
rietsuiker
kandijsuiker
geleisuiker
suikerklontjes
klontjes
zoetjes
zoetstof
stevia
volkorenmeel
speltmeel
roggemeel
broodmeel
amandelmeel
kokosmeel
glutenvrij meel
paneermeel
paneermix
beslag voor tempura
custardpoeder
puddingpoeder
gelatine
agar agar
brownie mix
muffin mix
taartbodem
taartdeeg
kruimeldeeg
filodeeg
pizzadeeg
broodmix wit
wafelmix
poffertjesmix
oliebollenmix
kwarktaartmix
cheesecakemix
bavaroisemix
moussemix
chocoladeblokjes
pure chocolade bakken
witte chocolade
smeltchocolade
cacao
sprinkles
spikkels
suikerversiering
marsepein
fondant
kleurstof
amandelschaafsel
gemalen amandelen
geschaafde amandelen
hazelnoten
pecannoten
kokosrasp
sukade
geconfijt fruit
krenten
vanillepudding
bakvormpjes
cupcakevormpjes
panko

[ontbijt|pak]
vlokken|pak
muesli|pak
cruesli|pak
cornflakes|pak
havermout=havervlokken|pak;500 gram
beschuit|1 rol;pak
knäckebröd|pak
crackers|pak
rijstwafels=rijstcrackers|pak
ontbijtkoek=peperkoek|1 stuk;gesneden
granola
krokante muesli
choco pops
chocoladecornflakes
rice krispies
special k
weetabix
brinta
bambix
ontbijtgranen
honey loops
cheerios
havermoutpap
pap
griesmeelpap
ontbijtdrank
ontbijtrepen
krentenbeschuit
volkoren beschuit
cracottes
knäckebröd volkoren
toast
melba toast
toastjes
ontbijtkoek naturel
ontbijtkoek met stukjes
evergreen
liga
sultana
yoghurt cruesli
matzes=matze

[beleg|pot;pak]
pindakaas|pot;grof;fijn;600 gram
hagelslag=hagel|pak;melk;puur
chocoladepasta=nutella|pot
jam|pot;aardbei;abrikozen
honing|pot;knijpfles
appelstroop=stroop|pot
sandwichspread|pot
pure hagelslag
melk hagelslag
witte hagelslag
vruchtenhagel
anijshagel
chocoladevlokken
vlokken pure chocolade
muisjes
roze muisjes
blauwe muisjes
gestampte muisjes
pindakaas met stukjes
pindakaas naturel
notenpasta
hazelnootpasta
amandelpasta
cashewpasta
speculoospasta
chocopasta
aardbeienjam
abrikozenjam
kersenjam
bosvruchtenjam
frambozenjam
sinaasappelmarmelade
marmelade
vruchtenspread
appeldiksap
schenkstroop
pannenkoekenstroop
vloeibare honing
creamy honing
leverpastei beleg
komkommersalade beleg
selderijsalade
smeerleverworst
kokosbrood
penotti

[koffie-thee|pak;doos]
koffie|pak;bonen;gemalen;cups;pads
koffiebonen|1 kilo;500 gram
koffiepads=senseo|pak
koffiecups=nespresso,capsules|doos
oploskoffie=instant koffie|pot
koffiemelk|pakje;fles;cupjes
thee=theezakjes|doos;groene;zwarte;kruiden
filterkoffie
snelfiltermaling
espressobonen
espresso
decafé
cafeïnevrije koffie
cappuccino
latte macchiato
koffiefilters
koffiecreamer
koffieroom
koffiesiroop
groene thee
zwarte thee
earl grey
rooibos
kamillethee
muntthee
gemberthee
vruchtenthee
kruidenthee
ijsthee zakjes
losse thee
chai
matcha
warme chocolademelk
cacaodrank
chocomel poeder
oploschocolade
nesquik=nesquick,chocolademelkpoeder

[koek-snoep|zak;pak;1 stuk]
koekjes=koek|pak;2 pakken
biscuit|pak
stroopwafels|pak
speculaas=speculaasjes,speculoos|pak
ontbijtkoekjes|pak
mueslirepen|pak
chocolade=chocola|reep;puur;melk;wit
snoep=snoepjes|zak
drop=dropjes|zak;zout;zoet
pepermunt|rol;zak
kauwgom=kauwgum|pak
bokkenpootjes
kletskoppen
spritsen
gevulde speculaas
kano's
lange vingers
bitterkoekjes
amandelkoekjes
chocoladekoekjes
cookies
chocolate chip cookies
mariakaakjes
café noir
fruitbiscuit
volkoren biscuit
liga milk
digestives
krakelingen
wafels=waffles
stroopkoeken
frangipane
appeltaartjes
cakejes
brownies
madeleines
chocoladereep
chocoladerepen
melkchocolade
pure chocolade
witte chocolade reep
bonbons
chocoladeletters
chocoladeeieren
paaseitjes
kruidnoten
pepernoten
taai-taai
schuimpjes
marshmallows
spekjes snoep
winegums
zuurtjes
lolly's
toffees
kauwgomballen
salmiak
zoute drop
zoete drop
engelse drop
dropveters
zure matten
zure snoep
fruittella
mentos
tic tac
pepermuntjes
keelpastilles
hoestbonbons
energierepen
proteïnerepen
granenrepen
noten repen
rijstwafel chocolade
maltesers=maltezers

[chips-noten|zak]
chips|zak;naturel;paprika;groot
tortillachips=nachos|zak
popcorn|zak;magnetron
nootjes=borrelnootjes|zak;borrelnoten
pinda's=apenootjes|zak;gezouten
cashewnoten=cashews|zak
amandelen|zak
walnoten|zak
rozijnen|doosje;zak
dadels|bakje
gedroogd fruit|zak
paprikachips
naturel chips
ribbelchips
kettle chips
bolognese chips
pringles
hamkaas chips
cheese onion chips
zoutjes
borrelzoutjes
zoute stengels
pretzels
kaaszoutjes
kaasknabbels
popcorn zout
popcorn zoet
magnetronpopcorn
cocktailnoten
gemengde noten
ongezouten noten
gezouten pinda's
japanse mix
wasabi noten
pistachenoten
paranoten
macadamianoten
walnoten ongebrand
studentenhaver
notenmix
gedroogde abrikozen
gedroogde vijgen
gedroogde pruimen
gedroogde mango
gedroogde cranberries
bananenchips
groentechips
linzenchips
popcorn chips
borrelhapjes
tuc
zoute sticks=zoutsticks
hamka's

[fris-water-sap|fles;1,5 liter;6-pack]
water=spa,mineraalwater,plat water|fles;6-pack;bruisend;plat
bruisend water=spuitwater,spa rood|fles;6-pack
frisdrank=fris,prik|fles;1,5 liter;6-pack
cola=coca-cola,pepsi|1,5 liter;6-pack;zero
sinaasappelsap=jus d'orange|1 liter;1,5 liter;vers
appelsap|1 liter;1,5 liter
limonadesiroop=siroop,ranja,diksap|fles
ice tea=ijsthee|1,5 liter;6-pack
cola zero
cola light
sinas
sinas zero
cassis
tonic
bitter lemon
ginger ale
ginger beer
seven up
sprite
fanta
cherry cola
lemon lime
energiedrank
sportdrank
red bull
appelsientje
multivruchtensap
tomatensap
grapefruitsap
druivensap
cranberrysap
ananassap
perensap
vers sinaasappelsap
smoothie
groentesap
kokoswater
vruchtenlimonade
aanmaaklimonade
appel-perensiroop
bosvruchtensiroop
frambozensiroop
citroensiroop
zero siroop
dubbeldrank
fristi
chocomel
water met smaak
bronwater
vitaminewater
kombucha
alcoholvrije wijn
alcoholvrij mixdrankje

[alcohol|fles;krat;6-pack]
bier=pils,pilsje|krat;6-pack;blikken;flesjes
alcoholvrij bier=bier 0.0|6-pack
wijn|1 fles;2 flessen;rood;wit;rosé
rode wijn|1 fles;2 flessen
witte wijn|1 fles;2 flessen
speciaalbier
witbier
ipa
blond bier
tripel
bokbier
radler
radler 0.0
krat bier
blikjes bier
rosé
mousserende wijn
cava
prosecco
champagne
port
sherry
vermout
glühwein
sangria
cider
likeur
advocaat
jenever
oude jenever
jonge jenever
whisky
wodka
rum
gin
cognac
brandy
tequila
limoncello
amaretto
baileys
mixdrankjes
breezers
hard seltzer
kookwijn

[diepvries|zak;doos;pak]
diepvriesgroente|zak;erwten;spinazie;sperziebonen
diepvriesspinazie|zak;blokjes
doperwten=erwtjes,erwten|zak;blik
diepvriesfruit|zak
patat|zak;1 kilo
friet=frites|zak;1 kilo
kroketten|doos;4 stuks
frikandellen|doos
bitterballen|doos
pizza=diepvriespizza|1 stuk;2 stuks;margherita
ijs=roomijs|bak;1 liter;vanille;raketjes
waterijsjes=ijsjes|doos
diepvriesmaaltijd|1 stuk;2 stuks
loempia's|doos
bladerdeeg|pak;rol
diepvries broccoli
diepvries bloemkool
diepvries sperziebonen
spinazie à la crème
diepvries boerenkool
diepvries rode kool
diepvries spruitjes
diepvries wokgroente
diepvries soepgroente
diepvries mais
diepvries edamame
diepvries kruiden
diepvries uien
diepvries knoflook
diepvries aardbeien
diepvries frambozen
diepvries mango
diepvries bosvruchten
smoothiemix
ovenfrites
krokante friet
steakfriet
rösti
aardappelkroketten
aardappelpuree diepvries
gebakken aardappelen
krieltjes diepvries
rundvleeskroketten
kalfsvleeskroketten
kaaskroketten
garnalenkroketten
groentekroketten
kipcorn
kipnuggets diepvries
mexicano
bamischijven
nasischijven
kaassoufflés
loempiaatjes
mini loempia's
bitterbal
vlammetjes
kaastengels
snackmix
pizza margherita
pizza salami
pizza hawaii
pizza tonno
pizzabroodjes
flammkuchen
lasagne diepvries
nasi diepvries
diepvries vis
diepvries zalm
diepvries kabeljauw
diepvries garnalen
diepvries mosselen
fish sticks
visburgers
vegaburgers diepvries
ijsblokjes
roomijs vanille
chocolade-ijs
aardbeienijs
ijstaart
ijsstokjes
magnums
hoorntjes
ijshoorntjes
sorbetijs
frozen yoghurt
diepvries croissants
diepvries broodjes
diepvries brood
diepvries taart
diepvries pannenkoeken
poffertjes
diepvries deeg
pizzadeeg diepvries

[baby|pak]
luiers=pampers|pak;maat 3;maat 4;maat 5
billendoekjes=babydoekjes|pak;3-pack
babyvoeding|potje;2 potjes
flesvoeding|blik
knijpfruit|zakje;4-pack
zwemluiers
luierbroekjes
oefenbroekjes
babyshampoo
babyolie
babycrème
billencrème
babyzeep
babypoeder
opvolgmelk
peutermelk
groeimelk
babypap
babyhapjes
fruithapjes
groentehapjes
babykoekjes
rijstwafels baby
babyfles
spenen
fopspeen
slabbetjes
babylotion
babybadschuim
borstvoedingskompressen

[verzorging|1 stuk;fles;tube;pak]
tandpasta|tube;2 tubes
tandenborstel|1 stuk;2-pack
mondwater|fles
shampoo|fles
conditioner=crèmespoeling|fles
douchegel=douchezeep|fles;2 flessen
zeep|fles;navulling;stuk
handzeep|pompje;navulling
deodorant=deo|spuitbus;roller
scheermesjes=scheermes|pak
scheerschuim|bus
bodylotion=lotion|fles
zonnebrand=zonnebrandcrème,zonnecrème|fles;factor 30;factor 50
watten|zak
wattenstaafjes|doos
maandverband|pak
tampons|doos
pleisters|doos
paracetamol=pijnstillers|doosje
handcrème|tube
tandzijde
flosdraad
ragers
tandenstokers
opzetborstels
kunstgebitreiniger
lipbalsem
dagcrème
nachtcrème
gezichtscrème
gezichtsreiniger
reinigingsmelk
make-up remover=make-up verwijderaar
make-updoekjes
micellair water
gezichtsmasker
mascara
foundation
lippenstift
nagellak
nagellakremover
nagelvijl
haarlak
haarmousse
haargel
haarwax
haarspray
droogshampoo
haarkleuring
haarelastiekjes
haarspeldjes
kam
haarborstel
scheergel
aftershave
scheerapparaat
wegwerpscheermesjes
ontharingscrème
wattenschijfjes
inlegkruisjes
incontinentieverband
condooms
glijmiddel
zwangerschapstest
ibuprofen
aspirine
keelsnoepjes
hoestdrank
neusspray
oogdruppels
vitaminen
vitamine d
vitamine c
multivitaminen
magnesium
ijzertabletten
visolie capsules
zinkzalf
wondspray
jodium
verband
pleisters waterproof
blarenpleisters
muggenspray
after sun
zelfbruiner
voetcrème
eeltverwijderaar
lenzenvloeistof
oordopjes
douchemuts
washandjes
badschuim
badzout
bodyscrub
parfum
eau de toilette
bodyspray
intiemwas
handgel
desinfecterende gel
mondkapjes
vaseline
strepsils

[huishouden|1 stuk;pak;fles]
wc-papier=toiletpapier,closetpapier|pak;8 rollen;16 rollen
keukenpapier=keukenrol|pak;2 rollen;4 rollen
tissues=zakdoekjes|doos;pak
afwasmiddel|fles
vaatwastabletten=vaatwasblokjes,vaatwascapsules|doos
vaatwaszout|pak
glansspoelmiddel|fles
wasmiddel=waspoeder|fles;doos;color;wit
wasverzachter|fles
allesreiniger|fles
wc-reiniger=wc-eend|fles
schoonmaakazijn|fles
ontkalker|fles
sponsjes=schuursponsjes|pak
vaatdoekjes|pak
vuilniszakken=containerzakken|rol;60 liter
afvalzakken|rol
boterhamzakjes|doos
diepvrieszakjes|doos
aluminiumfolie=alufolie,zilverpapier|rol
huishoudfolie=vershoudfolie,plasticfolie|rol
bakpapier|rol
vochtig toiletpapier
servetten
papieren servetten
papieren bordjes
plastic bekers
wegwerpbestek
rietjes
handdoekjes papier
afwasborstel
afwasteil
vaatwasmachinereiniger
wasmachinereiniger
vloeibaar wasmiddel
wascapsules
kleurwasmiddel
witwasmiddel
wolwasmiddel
fijnwasmiddel
zwartwasmiddel
vlekkenverwijderaar
vlekkenspray
bleek
bleekmiddel
chloor
ammoniak
soda
groene zeep
vloerreiniger
badkamerreiniger
keukenreiniger
glasreiniger
ovenreiniger
ontvetter
kalkreiniger
schuurmiddel
schuurcrème
meubelpoets
houtreiniger
tapijtreiniger
desinfectiemiddel
desinfecterende doekjes
schoonmaakdoekjes
microvezeldoekjes
stofdoeken
zeemlap
dweil
vloerwisser
stoffer en blik
bezem
emmer
schoonmaakhandschoenen
huishoudhandschoenen
wc-blokjes
wc-borstel
ontstopper
gootsteenontstopper
luchtverfrisser=luchtspray,wc-spray
geurstokjes
geurkaarsen
pedaalemmerzakken
gft-zakken
afvalbakzakken
wasknijpers
wasnet
strijkspray
ontkalker koffiezetapparaat
filterzakjes
stofzuigerzakken
diepvriesbakjes
vershoudbakjes
ziplockzakjes
muffinvormpjes
huishoudkaarsen
schoensmeer
insectenspray
mottenballen
muizenval
toiletblok=wc-blok,toiletblokjes
onthardingszout=vaatwasserzout
aluminium bakjes

[huisdier|zak;blik;doos]
kattenvoer|zakjes;blik;doos;brokken
kattenbrokken|zak;2 kilo
kattenbakvulling=kattengrit|zak;10 liter
kattensnoepjes|zakje
hondenvoer|blik;zak;brokken
hondensnoepjes|zakje
natvoer kat
droogvoer kat
kattenvoer zakjes
kattenmelk
kattenspeeltjes
kattenkruid
kattenbakzakken
krabpaal
natvoer hond
droogvoer hond
hondenbrokken
hondenkoekjes
kauwstaaf
kauwbotten
poepzakjes
hondenpoepzakjes
hondenspeeltjes
vlooienmiddel
ontwormingsmiddel
knaagdierenvoer
konijnenvoer
cavia voer
hooi
strooisel
vogelzaad
vogelvoer
vetbollen
pindasnoeren
visvoer
aquariumvoer
dierenshampoo
brokjes=kattenbrokjes,hondenbrokjes

[overig|pak;1 stuk]
batterijen|pak;AA;AAA
lampjes=lampen,ledlampen,gloeilamp|1 stuk
kaarsen|pak;waxinelichtjes
waxinelichtjes|pak
lucifers|doosje
aa batterijen
aaa batterijen
knoopcellen
oplaadbare batterijen
lampen e27
led lamp
zaklamp
aansteker
lucifers lang
verjaardagskaart
wenskaart
cadeaupapier
plakband
cadeaulint
ballonnen
slingers
feestartikelen
postzegels
enveloppen
pennen
potloden
gum
schriften
kladblok
printpapier
nietjes
paperclips
lijm
schaar
elastiekjes
tape
ducttape
kabelbinders
houtskool
briketten
aanmaakblokjes
barbecue aansteker
tuinzakken
bloemen
boeket
tulpen
rozen
plantjes
potgrond
kerstverlichting
kerstballen
waxinelichthouder
krant
tijdschrift
cadeaubon
telefoonkaart
beltegoed
fietslampjes
fietsbanden plakset
paraplu
tl-starter
`;

const CAT_IDS = new Set(CATEGORIES.map((c) => c.id));

// RAW omzetten naar [{ name, cat, qty }]. qty = eigen hoeveelheden, dan die van de sectie.
function parse(raw) {
  const out = [];
  let cat = '', defaults = [];
  for (const line of raw.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith('[')) {
      const [id, q = ''] = line.slice(1, -1).split('|');
      if (!CAT_IDS.has(id)) throw new Error(`catalog.js: onbekende categorie "${id}"`);
      cat = id;
      defaults = q.split(';').filter(Boolean);
      continue;
    }
    const [left, q = ''] = line.split('|');
    const [name, al = ''] = left.split('=');
    const own = q.split(';').filter(Boolean);
    const aliases = al.split(',').map((a) => a.trim()).filter(Boolean);
    out.push({ name: capFirst(name.trim()), cat, qty: [...own, ...defaults], aliases });
  }
  return out;
}

export const CATALOG = parse(RAW);
const byName = new Map(CATALOG.map((c) => [compact(c.name), c]));
const byAlias = new Map(CATALOG.flatMap((c) => c.aliases.map((a) => [compact(a), c])));

// Gangbaar artikel op naam; schrijfwijze maakt niet uit ("wcpapier" = "Wc-papier").
// Alleen de echte naam: hiermee wordt een getypte naam rechtgezet.
export const catalogItem = (name) => byName.get(compact(name)) || null;

// Gangbaar artikel op naam of alias ("patat" → Friet): voor categorie en hoeveelheden.
export const catalogMatch = (name) => catalogItem(name) || byAlias.get(compact(name)) || null;

// Categorie van een gangbaar artikel, of undefined. Dit is de opzoekfunctie die
// normalizeState() meekrijgt (model.js mag catalog.js niet zelf importeren).
export const catalogCat = (name) => catalogMatch(name)?.cat;

// Gangbare artikelen die bij de zoekterm passen (ook via een alias), zonder namen
// die je al hebt.
export function searchCatalog(query, excludeNames = new Set()) {
  if (!norm(query)) return [];
  return rankMatches(CATALOG.filter((c) => !excludeNames.has(norm(c.name))), query, (c) => c.name, (c) => c.aliases);
}

// De alias waarmee een artikel gevonden werd, als de naam zelf niet past:
// voor de hint "ook: patat" in de treffers. Anders null.
export function matchedAlias(item, query) {
  if (!item?.aliases?.length || rankMatches([item], query).length) return null;
  return item.aliases.find((a) => rankMatches([{ name: a }], query).length) || null;
}

// Standaardhoeveelheden: van het gangbare artikel met dezelfde naam,
// anders de laatste 5 van een artikel in dezelfde categorie (= de sectie-standaard).
export function defaultQty(product) {
  // Gidsproduct: van zijn gidsartikel (gid), ook als je het anders noemt.
  const c = product && ((product.gid && catalogMatch(product.gid)) || catalogMatch(product.name) || (product.like && catalogMatch(product.like)));
  if (c) return c.qty;
  const d = product?.cat && CATALOG.find((x) => x.cat === product.cat);
  return d ? d.qty.slice(-5) : ['1 stuk', '2 stuks', 'pak'];
}

// ---------- Categorie raden ----------
// Voor een naam die niet precies in de catalogus staat. Gebruikers schrijven
// meestal eerst het product en dan details: "Melk bio halfvol", "Augurken, zoet
// zuur, kesbeke", "Kattenvoer: blikjes Gourmet". Daarom zoeken we per woordgroep
// in de catalogus, en telt een woord vooraan zwaarder dan een woord achteraan.
//
// Stappen (punten per categorie; per categorie telt de hoogste, niet de som):
//   300  de hele naam staat zo in de catalogus (of als alias)
//   125  een merknaam (BRANDS), waar ook in de naam: "Lays BBQ ham" → Chips
//   100 + 10·n − 10·i   een groep van n woorden (1–3) vanaf woord i staat in de
//        catalogus. Langer wint, eerder wint: "Chips paprika" → Chips (110)
//        boven Groente (paprika, 100). Woorden worden vergeleken op hun stam
//        (stem, model.js), dus meervoud en "tomaatjes" = "tomaten".
//    70 + lengte − 10·i  een woord eindigt op een artikel uit de catalogus
//        ("rundrookvlees" → Rookvlees)
//    60 − 10·i  een woord is een zoekwoord van een categorie (categories.js);
//    50 − 10·i  een woord eindigt erop ("frietsaus" → saus)
//    40 − 10·i  één letter verschil met een artikel (tikfout, woorden ≥ 5 letters)
// Daarna bijsturen (zie onder in guessCats): diepvries, vega, blik/pot, salade, kruiden.
// Geeft categorie-id's, beste eerst, zonder 'anders'.

// Woorden van een naam (vulwoorden eruit) en verkleinwoorden: nameWords,
// wordVariants en STOP in model.js (ook gebruikt voor "lijkt op" bij de plek).
const guessWords = nameWords;
const variants = wordVariants;
// Verpakking die wél iets zegt (blik/pot = conserven), maar nooit alleen een artikel is.
const PACK = new Set(['blik', 'pot']);
// Zoekwoorden van een categorie die als los woord in een naam niets zeggen over
// de categorie: "Groente mix" is groente, geen maaltijdmix. Ze werken wel bij
// zoeken in het categorie-venster (searchCategories) en als hele tekst (categoryByText).
const VAGUE = new Set(['mix', 'mixen']);

// Merknamen → categorie. Kleine letters, zonder apostrof (fold haalt die weg).
// Alleen merken die vrijwel altijd in één categorie liggen.
const BRANDS = {
  lays: 'chips-noten', pringles: 'chips-noten', tuc: 'chips-noten', doritos: 'chips-noten',
  conimex: 'wereldkeuken', 'go-tan': 'wereldkeuken', gotan: 'wereldkeuken', wijko: 'wereldkeuken',
  hak: 'conserven-soep',
  kelloggs: 'ontbijt', kellogs: 'ontbijt', quaker: 'ontbijt', wasa: 'ontbijt', zonnatura: 'ontbijt',
  dreft: 'huishouden', cif: 'huishouden', glassex: 'huishouden', andy: 'huishouden', glade: 'huishouden',
  ajax: 'huishouden', vanish: 'huishouden', robijn: 'huishouden', finish: 'huishouden',
  // Geen merk, maar net zo sterk: "Vaatwasser onthardingszout" is geen keukenzout.
  vaatwasser: 'huishouden', wasmachine: 'huishouden',
  nivea: 'verzorging', elmex: 'verzorging', palmolive: 'verzorging', strepsils: 'verzorging',
  davitamon: 'verzorging', dove: 'verzorging', sensodyne: 'verzorging', zendium: 'verzorging',
  valess: 'vega', garden: 'vega', vivera: 'vega',
  oatly: 'zuivel', alpro: 'zuivel',
};

// Categorie van een getypte merknaam ("Kellogg's" → ontbijt), of null.
// Voor de Zoeken-pagina (search.js): een merk is geen product, maar wel een
// duidelijke categorie om te bekijken. Heel de tekst of één woord eruit.
export function brandCat(text) {
  const f = fold(text);
  if (!f) return null;
  return BRANDS[f] || BRANDS[f.replace(/ /g, '')] || BRANDS[f.replace(/ /g, '-')]
    || f.split(' ').map((w) => BRANDS[w]).find(Boolean) || null;
}

const keyOf = (words) => words.map(stem).join(' ');
const catalogWords = (s) => fold(s).split(/[^\p{L}-]+/u).filter((w) => w && !STOP.has(w));
// Eén keer opbouwen: stam-sleutel → artikel (namen en aliassen; de eerste wint).
let guessIndex = null;
function buildGuessIndex() {
  const byKey = new Map();
  for (const c of CATALOG) {
    for (const n of [c.name, ...c.aliases]) {
      const k = keyOf(catalogWords(n));
      if (k && !byKey.has(k)) byKey.set(k, c);
    }
  }
  // Losse woorden van 4+ letters: voor "eindigt op" en voor tikfouten.
  const singles = [...byKey].filter(([k]) => !k.includes(' ') && k.length >= 4);
  return { byKey, singles };
}
// Precies één letter verschil (erbij, eraf of anders)?
function oneEdit(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

export function guessCats(name, max = 3) {
  const words = guessWords(name);
  if (!words.length) return [];
  guessIndex ||= buildGuessIndex();
  const { byKey, singles } = guessIndex;
  const score = new Map();
  const add = (cat, s) => { if (cat && cat !== OTHER && s > (score.get(cat) || 0)) score.set(cat, s); };

  add(catalogMatch(name)?.cat, 300);
  add(categoryByText(name)?.id, 300);
  for (const w of words) add(BRANDS[w], 125);

  // Per woord de varianten (verkleinwoord); een groep probeert alle combinaties
  // van "woord zelf" en "grondwoord" (hooguit 2 × 2 × 2).
  const vs = words.map(variants);
  const combos = (i, n) => {
    let acc = [[]];
    for (let j = i; j < i + n; j++) acc = acc.flatMap((a) => vs[j].map((v) => [...a, v]));
    return acc;
  };
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      if (n === 1 && PACK.has(vs[i].at(-1))) continue;
      for (const ws of combos(i, n)) {
        // Los of aan elkaar: "paprika poeder" = Paprikapoeder, "boeren cake" = Boerencake.
        const hit = byKey.get(keyOf(ws)) || (n > 1 && byKey.get(stem(ws.join(''))));
        if (hit) add(hit.cat, 100 + 10 * n - 10 * i);
      }
    }
  }
  vs.forEach((forms, i) => {
    for (const w of forms) {
      const sw = stem(w);
      // Samenstelling: langste artikel waarop het woord eindigt.
      let best = null;
      for (const [k, c] of singles) if (sw !== k && sw.endsWith(k) && (!best || k.length > best[0].length)) best = [k, c];
      if (best) add(best[1].cat, 70 + best[0].length - 10 * i);
      for (const cat of CATEGORIES) {
        for (const cw of cat.words) {
          if (cw.includes(' ') || PACK.has(cw) || VAGUE.has(cw)) continue; // "pot" zegt niets over vaseline
          const sc = stem(cw);
          if (sc === sw) add(cat.id, 60 - 10 * i);
          else if ((sc.length >= 4 && sw.endsWith(sc)) || (cw.length >= 4 && w.endsWith(cw))) add(cat.id, 50 - 10 * i);
        }
      }
      // Alleen het eerste woord: "Toilett blokjes" ≠ Brokjes.
      if (i === 0 && sw.length >= 5 && !score.size) {
        const typo = singles.find(([k]) => oneEdit(sw, k));
        if (typo) add(typo[1].cat, 40 - 10 * i);
      }
    }
  });

  // Bijsturen. Volgorde doet ertoe: elke regel kijkt naar de stand tot dan toe.
  const has = (...ws) => vs.some((f) => f.some((w) => ws.includes(w)));
  const best = () => [...score].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (has('blik', 'pot') && best() === 'groente-fruit') add('conserven-soep', score.get('groente-fruit') + 5);
  // "Bloemkool Maggi oven mix": een zakje maaltijdmix (Kruiden), geen bloemkool.
  if (has('mix', 'mixen') && score.has('kruiden') && best() !== 'kruiden') add('kruiden', score.get(best()) + 5);
  if (words[0] === 'salade' && words.length > 1) add('maaltijden', 250);
  if (words.indexOf('kruiden') > 0) add('kruiden', 250);
  if (has('vega', 'vegan', 'vegetarisch', 'vegetarische') && !has('ijs') && best() !== 'zuivel') add('vega', 260);
  if (has('diepvries')) add('diepvries', 280);
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, max).map(([id]) => id);
}

// Categorie voor een nieuw product: uit de catalogus, anders de beste gok,
// anders 'anders' (nog niet ingedeeld). De gebruiker ziet het resultaat altijd
// (melding na toevoegen, chip in de rij) en past het met één tik aan.
export function autoCat(name) {
  return catalogMatch(name)?.cat || guessCats(name, 1)[0] || OTHER;
}

// Zoeken in het categorie-sheet: eerst categorieën waarvan de naam of een
// zoekwoord met de tekst begint (of hem bevat, vanaf 3 letters), daarna de
// categorieën van gangbare artikelen die passen ("kool" → Groente en fruit).
// Zonder tekst: alle categorieën op routevolgorde, 'anders' achteraan.
export function searchCategories(text) {
  const all = [...CATEGORIES].sort((a, b) => a.route - b.route);
  const q = norm(text);
  if (!q) return all;
  // Rang: 0 = naam begint ermee (ook een later woord), 1 = zoekwoord begint ermee,
  // 2 = naam of zoekwoord bevat het (vanaf 3 letters). Binnen een rang: routevolgorde.
  const starts = (s) => { const f = norm(s); return f.startsWith(q) || f.split(' ').some((w) => w.startsWith(q)); };
  const has = (s) => q.length >= 3 && norm(s).includes(q);
  const rank = (c) => (starts(c.name) ? 0 : c.words.some(starts) ? 1 : has(c.name) || c.words.some(has) ? 2 : -1);
  const direct = all.filter((c) => c.id !== OTHER).map((c) => [rank(c), c]).filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0]).map(([, c]) => c); // sort is stabiel: routevolgorde blijft binnen een rang
  const viaCatalog = [...new Set(searchCatalog(text).map((c) => c.cat))]
    .filter((id) => !direct.some((c) => c.id === id)).map((id) => all.find((c) => c.id === id));
  return [...direct, ...viaCatalog];
}
