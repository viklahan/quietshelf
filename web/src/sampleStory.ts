// The Story Map sample: a short story written for Quiet Shelf and its finished
// map, so the board can be tried at once without an AI call. Every texture is
// quoted from the story (tests/test_web_sample_story.py holds it to that).
import type { StoryMapData } from './types';

export const SAMPLE_TITLE = 'The Last Ferry to Merrow';

export const SAMPLE_STORY = `Nora Vale came home on a Tuesday, eleven years late, with one suitcase and her mother's brass compass in her coat pocket. She had on the green velvet dress she had left in, and her hair was coming loose from its pins. All those years in the city she had looked up the Merrow tides every night, though she had no boat to catch. On the crossing she unfolded the letter that had called her back and read it again, the way she tried a door she knew was locked. Nobody met the boat.

Her father, Elias, was at the wheelhouse window with his face to the water. He had piloted the Merrow ferry for forty years, and he still wore the navy jersey with the darned elbows. His beard had gone grey and the wind had cut deep lines round his eyes. He counted the engine's beats under his breath and did not turn round. When Nora was small he used to read a chapter aloud after the last crossing. Now his book of sea stories lay shut on the chart shelf with dust on it. It took Nora a minute to understand that he could not see her.

"He made me promise to tell no one," said Maud Okafor, the island doctor, out on the quay. She had been Elias's friend since school. She wore her grey hair in a braided crown and a wine-red shawl over her good blouse, and she carried his eye drops in a tobacco tin. She walked up to the house at dusk to put them in, and then she went back to the surgery behind the chapel and wrote it all down by candlelight. She took off her round glasses before she said anything difficult. She took them off now. "I should have written to you anyway."

Nora's brother Tobias had known for a year. He was the one who had stayed. He had a week's beard and grease to the wrists, and he wore their grandfather's tweed jacket with a ring of keys at his belt. He was up at five to light the boiler, and he ran the engine, the accounts and the house. He went quiet whenever money came up. "You get to come back," he told her in the cold hall of the ferry house. "I never got to leave."

Pilar Soto put a hand on his arm. She had a black plait over one shoulder and a silver ring on nearly every finger, and she turned the rings when she was worried. She kept the café on the slip, smelled of oranges and burnt sugar, and baked before dawn so the first boat would have bread. She had already sewn her own wedding jacket, black flowers on black cloth. She was going to marry him in June, if there was still a ferry to pay for it.

There might not be. Silas Crane owned the hotel, the boatyard and now most of the quay. He had cropped grey hair and a long wool coat he wore in all weathers. He walked his boundaries every Sunday, out to the ruined tower and back, and he never raised his voice. What people owed him he wrote down in a black pocketbook. He wanted the ferry's berth for his pleasure steamers. He had lent Tobias money in the winter, and the debt fell due on Friday. Tobias had told no one but Pilar.

Silas's daughter Wren was seventeen, red-haired and freckled, in a scarf she had knitted too long. She kept a satchel of borrowed charts and spent every morning before school in the wheelhouse, where Elias was teaching her the channel by sound. She hummed the buoys to remember them. Afterwards she sat with her eyes shut at the end of the old pier and practised. She had become his eyes. Her father thought she was at her piano lesson.

The harbour office belonged to Ines Marlowe, who kept the tide tables in green ink. She pinned her dark hair flat and wore a blue coat with two rows of brass buttons. On the first of every month she crossed over and took the train to file the landing papers. Once, she had been going to marry Nora, and she still wore the silver brooch Nora had given her. She stamped the landing form without looking up. "Eleven years," she said. "You could have sent a postcard." Then she slid a folder across the desk. Silas needed her signature to take the berth, and she had not given it.

Jonah Reed had left the folder with her. He wrote for the mainland paper, in a flat cap and a jacket with ink on the cuffs, and he looked as if he had slept on the harbour wall, which he had. He carried a notebook held shut with a rubber band and always asked his hardest question last. He had been Nora's closest friend in the city, where they had eaten supper together every Thursday. It was his letter that had brought her home. The berth, said the old deed inside, belonged to the ferry for as long as a Vale could steer it.

The deed had two witnesses. One was dead. The other was Father Anselm, white-bearded and slow on the stairs, who rang the chapel bell himself and walked the shore road in a borrowed coat. He kept one finger in his prayer book while he talked, to hold the place. He was Silas's elder brother, and they had not spoken since their father's funeral. "I signed it," he told Nora. "I have been waiting for someone to ask."

On Friday the fog came down with the last boat still out. Nora took the wheel. Elias stood behind her and counted. Wren called the buoys. Tobias kept the engine slow and even. On the quay Ines lit every lamp she had, and Pilar held them up along the slip, and Maud stood ready with blankets. Jonah put his notebook away and took hold of a rope. Anselm rang the bell until his hands bled, and Silas stood in the rain beside his brother, listening for his daughter's voice.`;

export const SAMPLE_MAP: StoryMapData = {
  story_detected: true,
  fabricated: false,
  confidence: 'high',
  characters: [
    {
      id: 'nora',
      name: 'Nora Vale',
      role: 'protagonist',
      importance: 5,
      image: '/assets/cast/nora.webp',
      personality: 'Guarded, late to everything that matters, and steady once she takes hold of it.',
      arc: 'Comes home a stranger; takes the wheel in the fog.',
      texture: {
        appearance: 'her hair was coming loose from its pins',
        clothing: 'the green velvet dress she had left in',
        habits: 'tried a door she knew was locked',
        routines: 'looked up the Merrow tides every night',
        notable_objects: "her mother's brass compass",
        associated_places: 'the wheel',
      },
      relationships: [
        { with: 'elias', type: 'family', label: 'father', note: 'Finds out on her first day home that he can no longer see.' },
        { with: 'tobias', type: 'family', label: 'brother', note: 'She left. He stayed, and he hasn’t forgiven it.' },
        { with: 'ines', type: 'romance', label: 'once engaged', note: 'Eleven years without so much as a postcard.' },
        { with: 'jonah', type: 'friend', label: 'closest friend', note: 'His letter brought her home.' },
        { with: 'anselm', type: 'ally', label: 'her witness', note: 'He signed the deed and was waiting for someone to ask.' },
        { with: 'maud', type: 'friend', label: 'kept a secret', note: 'Learns from her what nobody had written to say.' },
      ],
    },
    {
      id: 'elias',
      name: 'Elias Vale',
      role: 'father',
      importance: 4,
      image: '/assets/cast/elias.webp',
      personality: 'Proud and quiet. Hides his blindness behind forty years of habit.',
      arc: 'Stops steering alone and lets two others be his eyes.',
      texture: {
        appearance: 'the wind had cut deep lines round his eyes',
        clothing: 'the navy jersey with the darned elbows',
        habits: "counted the engine's beats under his breath",
        routines: 'read a chapter aloud after the last crossing',
        notable_objects: 'his book of sea stories',
        associated_places: 'the wheelhouse window',
      },
      relationships: [
        { with: 'maud', type: 'friend', label: 'school friend', note: 'Made her promise to tell no one about his sight.' },
        { with: 'wren', type: 'mentor', label: 'his pupil', note: 'Teaches her the channel by sound; she has become his eyes.' },
        { with: 'tobias', type: 'family', label: 'son', note: 'Leans on him for the engine, the accounts and the house.' },
        { with: 'nora', type: 'family', label: 'daughter', note: 'Does not turn round when she comes in.' },
      ],
    },
    {
      id: 'tobias',
      name: 'Tobias Vale',
      role: 'brother',
      importance: 4,
      image: '/assets/cast/tobias.webp',
      personality: 'Tired, capable, and angrier than he lets on.',
      arc: 'Hides a debt that could cost the family the ferry.',
      texture: {
        appearance: "a week's beard and grease to the wrists",
        clothing: "their grandfather's tweed jacket",
        habits: 'went quiet whenever money came up',
        routines: 'up at five to light the boiler',
        notable_objects: 'a ring of keys at his belt',
        associated_places: 'the cold hall of the ferry house',
      },
      relationships: [
        { with: 'pilar', type: 'romance', label: 'engaged', note: 'To be married in June. The only one he has told about the debt.' },
        { with: 'silas', type: 'conflict', label: 'owes money', note: 'Borrowed in the winter. It falls due on Friday.' },
        { with: 'nora', type: 'family', label: 'sister', note: '“You get to come back. I never got to leave.”' },
        { with: 'elias', type: 'family', label: 'father', note: 'Has known about his sight for a year.' },
      ],
    },
    {
      id: 'silas',
      name: 'Silas Crane',
      role: 'antagonist',
      importance: 4,
      image: '/assets/cast/silas.webp',
      personality: 'Patient and acquisitive. Knows the price of everything on the quay.',
      arc: 'Sets out to take the berth; ends up listening for his daughter in the fog.',
      texture: {
        appearance: 'cropped grey hair',
        clothing: 'a long wool coat he wore in all weathers',
        habits: 'never raised his voice',
        routines: 'walked his boundaries every Sunday',
        notable_objects: 'a black pocketbook',
        associated_places: 'the hotel, the boatyard and now most of the quay',
      },
      relationships: [
        { with: 'wren', type: 'family', label: 'daughter', note: 'Thinks she is at her piano lesson.' },
        { with: 'anselm', type: 'family', label: 'estranged brother', note: 'Not a word since their father’s funeral.' },
        { with: 'ines', type: 'conflict', label: 'needs her signature', note: 'He can’t take the berth without it.' },
        { with: 'tobias', type: 'conflict', label: 'lent him money', note: 'Has the debt written down, and the day it falls due.' },
      ],
    },
    {
      id: 'ines',
      name: 'Ines Marlowe',
      role: 'harbour mistress',
      importance: 4,
      image: '/assets/cast/ines.webp',
      personality: 'Exact, dry, and still hurt.',
      arc: 'Withholds one signature, then lights every lamp she has.',
      texture: {
        appearance: 'pinned her dark hair flat',
        clothing: 'a blue coat with two rows of brass buttons',
        habits: 'kept the tide tables in green ink',
        routines: 'On the first of every month she crossed over and took the train',
        notable_objects: 'the silver brooch Nora had given her',
        associated_places: 'harbour office',
      },
      relationships: [
        { with: 'jonah', type: 'ally', label: 'left the folder', note: 'He trusted her with the old deed.' },
        { with: 'nora', type: 'romance', label: 'once engaged', note: 'Stamps her form without looking up. Still wears the brooch.' },
        { with: 'silas', type: 'conflict', label: 'wants her signature', note: 'She has not given it.' },
      ],
    },
    {
      id: 'wren',
      name: 'Wren Crane',
      role: 'apprentice',
      importance: 3,
      image: '/assets/cast/wren.webp',
      personality: 'Seventeen, stubborn, and happiest where she isn’t supposed to be.',
      arc: 'Goes from a secret pupil to the voice calling the buoys.',
      texture: {
        appearance: 'red-haired and freckled',
        clothing: 'a scarf she had knitted too long',
        habits: 'hummed the buoys to remember them',
        routines: 'every morning before school in the wheelhouse',
        notable_objects: 'a satchel of borrowed charts',
        associated_places: 'the end of the old pier',
      },
      relationships: [
        { with: 'elias', type: 'mentor', label: 'her teacher', note: 'Learns the channel from him by ear.' },
        { with: 'silas', type: 'family', label: 'father', note: 'Lets him believe in the piano lessons.' },
      ],
    },
    {
      id: 'maud',
      name: 'Maud Okafor',
      role: 'island doctor',
      importance: 2,
      image: '/assets/cast/maud.webp',
      personality: 'Loyal to a fault, and sorry for it.',
      arc: 'Breaks a promise a year too late, then waits on the quay with blankets.',
      texture: {
        appearance: 'her grey hair in a braided crown',
        clothing: 'a wine-red shawl over her good blouse',
        habits: 'took off her round glasses before she said anything difficult',
        routines: 'walked up to the house at dusk',
        notable_objects: 'his eye drops in a tobacco tin',
        associated_places: 'the surgery behind the chapel',
      },
      relationships: [
        { with: 'nora', type: 'friend', label: 'kept a secret', note: 'Knew about Elias and wishes she had written.' },
        { with: 'elias', type: 'friend', label: 'school friend', note: 'Puts in his eye drops and says nothing.' },
      ],
    },
    {
      id: 'pilar',
      name: 'Pilar Soto',
      role: 'café owner',
      importance: 2,
      image: '/assets/cast/pilar.webp',
      personality: 'Warm and practical; the one who puts a hand on his arm.',
      arc: 'Carries his secret with him, then carries the lamps.',
      texture: {
        appearance: 'a black plait over one shoulder',
        clothing: 'her own wedding jacket, black flowers on black cloth',
        habits: 'turned the rings when she was worried',
        routines: 'baked before dawn so the first boat would have bread',
        notable_objects: 'a silver ring on nearly every finger',
        associated_places: 'the café on the slip',
      },
      relationships: [
        { with: 'tobias', type: 'romance', label: 'engaged', note: 'Knows about the debt, and is marrying him anyway.' },
      ],
    },
    {
      id: 'jonah',
      name: 'Jonah Reed',
      role: 'reporter',
      importance: 3,
      image: '/assets/cast/jonah.webp',
      personality: 'Curious, and willing to meddle for a friend.',
      arc: 'Comes for the story, then puts the notebook away and takes hold of a rope.',
      texture: {
        appearance: 'looked as if he had slept on the harbour wall',
        clothing: 'a flat cap and a jacket with ink on the cuffs',
        habits: 'always asked his hardest question last',
        routines: 'supper together every Thursday',
        notable_objects: 'a notebook held shut with a rubber band',
        associated_places: 'the mainland paper',
      },
      relationships: [
        { with: 'nora', type: 'friend', label: 'closest friend', note: 'Wrote the letter that called her back.' },
        { with: 'ines', type: 'ally', label: 'trusts her', note: 'Left the old deed in her hands.' },
      ],
    },
    {
      id: 'anselm',
      name: 'Father Anselm',
      role: 'priest',
      importance: 3,
      image: '/assets/cast/anselm.webp',
      personality: 'Gentle, and good at waiting.',
      arc: 'Breaks a long silence by telling the truth about the deed.',
      texture: {
        appearance: 'white-bearded and slow on the stairs',
        clothing: 'a borrowed coat',
        habits: 'kept one finger in his prayer book while he talked',
        routines: 'rang the chapel bell himself',
        notable_objects: 'his prayer book',
        associated_places: 'the shore road',
      },
      relationships: [
        { with: 'nora', type: 'ally', label: 'signed the deed', note: 'Tells her what he witnessed, now that she has asked.' },
        { with: 'silas', type: 'family', label: 'estranged brother', note: 'Ends up beside him in the rain.' },
      ],
    },
  ],
  positions: {
    maud: { x: 40, y: 40 },
    elias: { x: 365, y: 30 },
    wren: { x: 690, y: 40 },
    silas: { x: 980, y: 140 },
    jonah: { x: 30, y: 290 },
    nora: { x: 390, y: 275 },
    tobias: { x: 680, y: 285 },
    ines: { x: 215, y: 525 },
    pilar: { x: 640, y: 530 },
    anselm: { x: 980, y: 520 },
  },
};
