import { COLORS } from '../format.js';
// Invented people and conversations, for the preview only.
const c = (when, zone, title, people, folders, color, notes, lines) => ({ when, zone, title, people, folders, color, notes, lines });
const NY = 'America/New_York', LA = 'America/Los_Angeles', LON = 'Europe/London', TOK = 'Asia/Tokyo';
const GOLD = COLORS.Gold, CORAL = COLORS.Copper, VIOLET = COLORS.Lavender, SKY = COLORS.Blue, TEAL = COLORS.Sage, MOSS = COLORS.Pink;
export const samples = [
  c('2026-12-22T15:20', NY, 'Q1 budget review', 'Priya Raman, Tom Lindqvist', ['2027 budget', 'Priya Raman'], GOLD, 'Send Priya the revised headcount by Monday.', [
    [0, 'We closed the year four percent under plan on operating costs, mostly travel.'],
    [11, 'Good. Does that carry into the first quarter?'],
    [19, 'Only if we hold hiring until March. I would not commit to it before then.', CORAL],
    [31, 'Agreed. Tom, where does that leave the warehouse lease?'],
    [74, 'The landlord wants a deposit of sixty thousand by January 15.', GOLD],
    [80, 'Counter at forty, and ask for the option on the second floor.'],
    [95, 'I will have their answer before Friday.']]),
  c('2026-12-18T09:05', NY, 'Vendor negotiation, logistics', 'Marcus Bell', ['Bellwater Logistics'], TEAL, 'Get a second quote before signing.', [
    [0, 'We can hold the current rate for eighteen months if you commit to volume.'],
    [14, 'What volume are you assuming?'],
    [18, 'Nine hundred pallets a month. Below that, the rate goes up six percent.', SKY],
    [40, 'We averaged eight fifty last year. I need some room there.'],
    [45, 'Eight hundred, then, with a review every quarter.']]),
  c('2026-12-16T10:00', LON, 'Leadership interview: Imogen Hale', 'Imogen Hale', ['Leadership hiring'], VIOLET, 'Strong on operations. Check references with her former chair.', [
    [0, 'You took over a division that had lost money for three years. Where did you start?'],
    [9, 'With the customers who had left. I called forty of them in the first month.', VIOLET],
    [28, 'And what did they tell you?'],
    [33, 'That we answered the phone too slowly. It was not the price at all.'],
    [52, 'How long before the numbers turned?'],
    [55, 'Five quarters. I told the board six.']]),
  c('2026-12-09T14:45', NY, 'Outside counsel on the supply contract', 'Dana Osei', ['Mori Components', 'Dana Osei'], CORAL, 'Signature needed before January 10.', [
    [0, 'The liability cap is the only clause I would push back on.'],
    [12, 'What would you ask for?'],
    [16, 'Twice the annual fees. They will settle at one and a half.', CORAL],
    [38, 'And the exclusivity term?'],
    [41, 'Strike it. You gain nothing from it, and it blocks the Ohio deal.']]),
  c('2026-11-27T13:30', LA, 'Succession planning with the founder', 'Walt Brenner, June Castellan', ['Succession plan'], MOSS, '', [
    [0, 'Walt, when do you want to step back from the day to day?'],
    [4, 'Next autumn. I would stay on as chair for two years.', MOSS],
    [17, 'Would you support an outside candidate?'],
    [20, 'If they have run a plant. I will not hand this to someone who has not.'],
    [36, 'Then let us start the search in February.'],
    [38, 'Fine. Keep the list short.']]),
  c('2026-11-12T11:15', TOK, 'Supplier call, Osaka', 'Haruka Mori', ['Mori Components'], SKY, '', [
    [0, 'The first units are ready, but the second batch will ship in February.'],
    [13, 'Can you hold twelve thousand for us at this price?'],
    [18, 'Yes. I will need the deposit by the end of the month.', GOLD],
    [30, 'Is the tolerance the same as the pilot run?'],
    [34, 'Tighter. I will send the inspection report tonight.']]),
  c('2026-10-30T16:10', NY, 'Office lease renewal', 'Claire Whitlock', ['Office move'], '', '', [
    [0, 'The owner is offering five years at the same rent, or ten with a full refit.'],
    [12, 'Would the refit be finished before summer?'],
    [16, 'They would start in March. I can put that in writing.']]),
  c('2026-12-22T11:00', NY, 'Forecast call with sales', 'Priya Raman', ['2027 budget', 'Priya Raman'], TEAL, '', [
    [0, 'The pipeline covers the target twice over, but half of it closes in March.'],
    [10, 'Then plan on March, and tell the board so.']]),
  c('2026-12-18T15:30', NY, 'Site visit debrief', 'Tom Lindqvist', ['Bellwater Logistics'], CORAL, '', [
    [0, 'The loading dock is the bottleneck. Everything else had room to spare.'],
    [9, 'Get me a price for a second dock.']]),
  // A full conference day: fourteen recordings.
  ...[
    ['08:00', 'Breakfast with the sponsors', 'Claire Whitlock', GOLD, 'We would like a larger booth next year, near the main hall.', 'Send me the floor plan and the price.'],
    ['08:45', 'Opening keynote', 'Renata Voss', VIOLET, 'Half of the firms in this room will change owners within ten years.', ''],
    ['09:40', 'Freight rates panel', 'Marcus Bell', TEAL, 'Rates will settle by summer, but nobody should plan on last year’s prices.', ''],
    ['10:20', 'Hallway talk with Marcus', 'Marcus Bell', TEAL, 'Off the panel, I can tell you we have room to move on volume.', 'Put that in an email and we can talk Monday.'],
    ['10:45', 'Hiring roundtable', 'Imogen Hale', VIOLET, 'The best plant managers are not answering job ads.', 'So where do you find them?'],
    ['11:30', 'Demo, warehouse robots', 'Haruka Mori', SKY, 'One unit covers about four hundred square meters per shift.', 'What happens when it breaks down?'],
    ['12:15', 'Lunch with June', 'June Castellan', MOSS, 'Walt is more ready to step back than he admits.', 'Then we should start the search early.'],
    ['13:10', 'Contract law session', 'Dana Osei', CORAL, 'Read the termination clause first. Everything else follows from it.', ''],
    ['13:55', 'Investor meeting', 'Paul Adeyemi', GOLD, 'We would look at a minority stake, not a full purchase.', 'A minority stake is where I would start too.'],
    ['14:30', 'Supplier introductions', 'Haruka Mori', SKY, 'There are three mills here who can meet your tolerance.', 'Introduce me to all three.'],
    ['15:05', 'Succession panel', 'Walt Brenner', MOSS, 'I waited five years too long to have the conversation.', ''],
    ['15:50', 'Coffee with Tom', 'Tom Lindqvist', CORAL, 'The robots would pay for themselves in the second warehouse.', 'Show me the numbers on Monday.'],
    ['16:30', 'Closing keynote', 'Renata Voss', VIOLET, 'Pick one thing you heard today and do it this week.', ''],
    ['17:15', 'Notes to self', '', '', '', 'Call the mills, price the booth, and follow up with Paul.'],
  ].map(([at, title, who, color, said, reply]) => ({ ...c('2026-12-10T' + at, NY, title, who, ['Winter Logistics Summit', who === 'June Castellan' && 'Succession plan'].filter(Boolean), color, '', [said && [0, said], reply && [9, reply]].filter(Boolean)), who: [said && who, reply && 'Alex'].filter(Boolean) })),
];
export const folders = { Events: ['Winter Logistics Summit'], People: ['Priya Raman', 'Dana Osei'], Companies: ['Bellwater Logistics', 'Mori Components'], Projects: ['2027 budget', 'Leadership hiring', 'Succession plan', 'Office move'] };
export const favourites = ['Q1 budget review', 'Investor meeting', 'Succession planning with the founder'];
export const meetings = [
  { title: 'Lease counteroffer', people: 'Tom Lindqvist', when: '2026-12-29T10:00', zone: NY, length: 45, color: CORAL, notes: 'Open at forty thousand.' },
  { title: 'Headcount sign-off', people: 'Priya Raman', when: '2026-12-29T14:00', zone: NY, length: 30, color: GOLD, notes: '' },
  { title: 'Board search kickoff', people: 'June Castellan', when: '2027-01-05T09:30', zone: NY, length: 60, color: MOSS, notes: '' },
  { title: 'Contract signing', people: 'Dana Osei', when: '2027-01-08T13:00', zone: NY, length: 30, color: '', notes: '' },
];

// Who says each line. "?1" is someone the app has heard but nobody has named yet.
const SPEAKERS = {
  "Forecast": ["Priya Raman", "Alex"],
  "Site": ["Tom Lindqvist", "Alex"],
  "Q1": [
    "Priya Raman",
    "Alex",
    "Priya Raman",
    "Alex",
    "Tom Lindqvist",
    "Alex",
    "Tom Lindqvist"
  ],
  "Vendor": [
    "?1",
    "Alex",
    "?1",
    "Alex",
    "?1"
  ],
  "Leadership": [
    "Alex",
    "Imogen Hale",
    "Alex",
    "Imogen Hale",
    "Alex",
    "Imogen Hale"
  ],
  "Outside": [
    "Dana Osei",
    "Alex",
    "Dana Osei",
    "Alex",
    "Dana Osei"
  ],
  "Succession": [
    "June Castellan",
    "Walt Brenner",
    "June Castellan",
    "Walt Brenner",
    "Alex",
    "Walt Brenner"
  ],
  "Supplier": [
    "Haruka Mori",
    "Alex",
    "Haruka Mori",
    "Alex",
    "Haruka Mori"
  ],
  "Office": [
    "Claire Whitlock",
    "Alex",
    "Claire Whitlock"
  ]
};
for (const s of samples) s.who ||= SPEAKERS[s.title.split(/[ ,:]/)[0]];

// Invented voiceprints: each person gets a fixed random direction, each line a slightly different version of it.
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
const base = {};
export const print = (name) => (base[name] ||= Array.from({ length: 256 }, rnd)).map((x) => x + rnd() * 0.7);
