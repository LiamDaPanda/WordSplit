/* The analogy bank, written by hand for this app.
 *
 * Each line is one way two words can be related, in the form a student is
 * taught to say out loud: build the sentence that joins the first pair, then
 * find the pair that fits the same sentence.
 *
 *   id | group | sentence | pairs
 *
 * Relations in the same group are too close to tell apart fairly, so a wrong
 * option is never drawn from the question's own group.
 */
window.WS_ANALOGIES = `
young|young|A {a} is a young {b}|puppy:dog kitten:cat calf:cow foal:horse cub:bear lamb:sheep fawn:deer duckling:duck gosling:goose tadpole:frog cygnet:swan joey:kangaroo piglet:pig caterpillar:butterfly eaglet:eagle
home|place|A {a} lives in a {b}|bee:hive bird:nest bear:den spider:web lion:lair rabbit:burrow horse:stable beaver:lodge monk:monastery nun:convent king:palace pig:sty dog:kennel ant:anthill
group|whole|A {b} is a group of many {a}s|wolf:pack sailor:crew actor:cast soldier:army bird:flock cow:herd lion:pride singer:choir musician:orchestra student:class whale:pod player:team bee:swarm juror:jury
part|whole|A {a} is one part of a {b}|petal:flower chapter:book spoke:wheel page:novel finger:hand key:piano stanza:poem scene:play branch:tree step:staircase link:chain verse:song room:house letter:alphabet island:archipelago star:constellation act:drama
tool|worker|A {a} works with a {b}|carpenter:hammer painter:brush surgeon:scalpel farmer:plow astronomer:telescope tailor:needle sculptor:chisel lumberjack:axe photographer:camera gardener:trowel conductor:baton writer:pen biologist:microscope fisherman:net archer:bow
workplace|place|A {a} works in a {b}|teacher:school chef:kitchen judge:courtroom doctor:hospital librarian:library scientist:laboratory pilot:cockpit actor:theater banker:bank miner:mine curator:museum astronomer:observatory baker:bakery
makes|worker|A {a} creates a {b}|poet:sonnet architect:blueprint composer:symphony sculptor:statue author:novel baker:bread cobbler:shoe playwright:drama choreographer:dance tailor:suit potter:vase cartographer:map brewer:beer
studies|studies|{A} is the study of {b}|botany:plants zoology:animals astronomy:stars geology:rocks meteorology:weather linguistics:language entomology:insects psychology:mind paleontology:fossils ornithology:birds etymology:words genealogy:ancestry seismology:earthquakes
measure|tool|A {a} measures {b}|thermometer:temperature scale:weight clock:time odometer:distance speedometer:speed barometer:pressure ruler:length compass:direction seismograph:earthquakes altimeter:altitude
use|tool|A {a} is used to {b}|scissors:cut shovel:dig pen:write oven:bake broom:sweep telescope:observe needle:sew anchor:moor key:unlock lever:lift bandage:protect sponge:absorb whetstone:sharpen
degree|degree|{B} is far stronger than {a}|warm:scorching cool:frigid big:enormous small:minuscule happy:ecstatic sad:despondent tired:exhausted hungry:famished afraid:terrified angry:furious surprised:astonished pretty:gorgeous smart:brilliant breeze:gale drizzle:downpour dislike:loathe like:adore ask:implore chuckle:guffaw tap:pound jog:sprint damp:drenched interested:engrossed annoy:infuriate respect:revere
cause|cause|{A} brings about {b}|virus:illness joke:laughter exercise:fitness drought:famine practice:improvement insult:offense fire:smoke injury:pain study:knowledge friction:heat negligence:accident rain:flood spark:fire triumph:elation betrayal:resentment tragedy:grief
lack|lack|To be {a} is to be without {b}|ignorant:knowledge poor:money hungry:food silent:sound dark:light bald:hair blind:sight fearless:fear lethargic:energy destitute:money indifferent:interest arid:moisture innocent:guilt anonymous:name chaotic:order apathetic:emotion naive:experience thirsty:water vacant:occupants
trait|trait|A {a} is known for {b}|hero:courage miser:stinginess sage:wisdom coward:fear genius:intelligence philanthropist:generosity tyrant:cruelty liar:dishonesty diplomat:tact glutton:gluttony clown:humor saint:virtue braggart:boasting recluse:solitude perfectionist:precision zealot:fervor pessimist:gloom skeptic:doubt novice:inexperience virtuoso:skill
avoids|avoids|A {a} would not show {b}|miser:generosity coward:courage optimist:despair pacifist:aggression introvert:sociability cynic:trust hermit:companionship rebel:obedience traitor:loyalty fool:wisdom
kind|kind|{A} is a kind of {b}|sonnet:poem oak:tree salmon:fish violin:instrument sparrow:bird emerald:gem waltz:dance hammer:tool copper:metal novel:book sedan:car cobra:snake beetle:insect tulip:flower granite:rock mansion:house football:sport carrot:vegetable cello:instrument
material|material|{B} is made from {a}|clay:brick wool:sweater flour:bread grapes:wine milk:cheese wood:table glass:window leather:saddle cotton:shirt silk:scarf steel:girder marble:statue paper:book rubber:tire wax:candle ink:tattoo
sequence|sequence|{A} comes before {b}|spring:summer breakfast:lunch dawn:noon childhood:adulthood engagement:marriage planting:harvest introduction:conclusion prologue:epilogue sunrise:sunset seed:blossom question:answer infancy:adolescence draft:publication trial:verdict appetizer:dessert
covers|covers|A {b} is covered with {a}|feathers:bird fur:bear scales:fish bark:tree skin:human shell:turtle peel:banana wool:sheep quills:porcupine rind:melon husk:corn crust:bread icing:cake
sound|sound|A {b} is the sound of a {a}|lion:roar snake:hiss duck:quack dog:bark cow:moo sheep:bleat owl:hoot bell:chime wolf:howl horse:neigh bee:buzz frog:croak elephant:trumpet pig:grunt
symbol|symbol|A {a} stands for {b}|dove:peace heart:love skull:death crown:royalty scale:justice laurel:victory lion:courage owl:wisdom snail:slowness fox:cunning anchor:hope olive:peace
remedy|remedy|{A} is what relieves {b}|water:thirst food:hunger sleep:fatigue medicine:illness education:ignorance consolation:grief antidote:poison rest:exhaustion explanation:confusion apology:offense evidence:doubt entertainment:boredom
action|action|To {b} is what a {a} does|teacher:instruct thief:steal judge:decide liar:deceive orator:speak nomad:wander critic:evaluate comedian:amuse advocate:defend mediator:reconcile glutton:devour sentry:guard mentor:guide rebel:defy tutor:teach arsonist:burn
opposite|opposite|{A} is the opposite of {b}|ancient:modern generous:stingy humble:arrogant scarce:abundant expand:contract victory:defeat praise:criticize timid:bold transparent:opaque temporary:permanent hostile:friendly barren:fertile verbose:concise lenient:strict conceal:reveal frugal:wasteful novice:expert fragile:sturdy ascend:descend chaos:order cautious:reckless reluctant:eager
same|same|{A} means nearly the same as {b}|brave:courageous begin:commence quick:rapid shy:timid calm:tranquil honest:truthful brief:concise strange:bizarre abandon:forsake imitate:mimic wealthy:affluent stubborn:obstinate gather:assemble weary:fatigued empty:vacant silent:mute enemy:foe obvious:evident prohibit:forbid praise:commend confuse:perplex hinder:impede
`;
