// The Story Map sample: a short story written for Quiet Shelf and its finished
// map, so the board can be tried at once without an AI call. Every texture is
// quoted from the story (tests/test_web_sample_story.py holds it to that).
import type { StoryMapData } from './types';

export const SAMPLE_TITLE = 'The Last Ferry to Merrow';

export const SAMPLE_STORY = `Nora Vale came home on a Tuesday, eleven years late, with one suitcase and her mother's brass compass in her coat pocket. Nobody met the boat.

Her father, Elias, was at the wheelhouse window with his face to the water. He had piloted the Merrow ferry for forty years, and he still wore the navy jersey with the darned elbows. He counted the engine's beats under his breath and did not turn round. It took Nora a minute to understand that he could not see her.

"He made me promise to tell no one," said Maud Okafor, the island doctor, out on the quay. She had been Elias's friend since school, and she carried his eye drops in a tobacco tin. "I should have written to you anyway."

Nora's brother Tobias had known for a year. He was the one who had stayed. He had grease to the wrists and a ring of keys at his belt, and he ran the engine, the accounts and the house. "You get to come back," he told her. "I never got to leave." Pilar Soto put a hand on his arm. She kept the café on the slip, smelled of oranges and burnt sugar, and was going to marry him in June, if there was still a ferry to pay for it.

There might not be. Silas Crane owned the hotel, the boatyard and now most of the quay. He wore a grey suit even in the rain, and he wanted the ferry's berth for his marina. He had lent Tobias money in the winter, and the debt fell due on Friday. Tobias had told no one but Pilar.

Silas's daughter Wren was sixteen and had cut her own hair with kitchen scissors. She spent every morning before school in the wheelhouse, where Elias was teaching her the channel by sound. She had become his eyes. Her father thought she was at swimming practice.

The harbour office belonged to Ines Marlowe, who kept the tide tables in green ink. Once, she had been going to marry Nora. She stamped the landing form without looking up. "Eleven years," she said. "You could have sent a postcard." Then she slid a folder across the desk. Silas needed her signature to take the berth, and she had not given it.

Jonah Reed had left the folder with her. He wrote for the mainland paper, he carried a notebook held shut with a rubber band, and he had been Nora's closest friend in the city. It was his letter that had brought her home. The berth, said the old deed inside, belonged to the ferry for as long as a Vale could steer it.

The deed had two witnesses. One was dead. The other was Father Anselm, who rang the chapel bell himself and walked the shore road in a borrowed coat. He was Silas's elder brother, and they had not spoken since their father's funeral. "I signed it," he told Nora. "I have been waiting for someone to ask."

On Friday the fog came down with the last boat still out. Nora took the wheel. Elias stood behind her and counted. Wren called the buoys. On the quay Ines lit every lamp she had, and Anselm rang the bell until his hands bled, and Silas stood in the rain beside his brother, listening for his daughter's voice.`;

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
      personality: 'Guarded, late to everything that matters, and steady once she takes hold of it.',
      arc: 'Comes home a stranger; takes the wheel in the fog.',
      texture: {
        notable_objects: "her mother's brass compass",
        associated_places: 'the wheel',
      },
      relationships: [
        { with: 'elias', type: 'family', label: 'father', note: 'Finds out on her first day home that he can no longer see.' },
        { with: 'tobias', type: 'family', label: 'brother', note: 'She left. He stayed, and he hasn’t forgiven it.' },
        { with: 'ines', type: 'romance', label: 'once engaged', note: 'Eleven years without so much as a postcard.' },
        { with: 'jonah', type: 'friend', label: 'closest friend', note: 'His letter brought her home.' },
        { with: 'anselm', type: 'ally', label: 'her witness', note: 'He signed the deed and was waiting for someone to ask.' },
      ],
    },
    {
      id: 'elias',
      name: 'Elias Vale',
      role: 'father',
      importance: 4,
      personality: 'Proud and quiet. Hides his blindness behind forty years of habit.',
      arc: 'Stops steering alone and lets two others be his eyes.',
      texture: {
        clothing: 'the navy jersey with the darned elbows',
        habits: "counted the engine's beats under his breath",
        associated_places: 'the wheelhouse window',
      },
      relationships: [
        { with: 'maud', type: 'friend', label: 'school friend', note: 'Made her promise to tell no one about his sight.' },
        { with: 'wren', type: 'mentor', label: 'his pupil', note: 'Teaches her the channel by sound; she has become his eyes.' },
        { with: 'tobias', type: 'family', label: 'son', note: 'Leans on him for the engine, the accounts and the house.' },
      ],
    },
    {
      id: 'tobias',
      name: 'Tobias Vale',
      role: 'brother',
      importance: 4,
      personality: 'Tired, capable, and angrier than he lets on.',
      arc: 'Hides a debt that could cost the family the ferry.',
      texture: {
        appearance: 'grease to the wrists',
        notable_objects: 'a ring of keys at his belt',
      },
      relationships: [
        { with: 'pilar', type: 'romance', label: 'engaged', note: 'To be married in June. The only one he has told about the debt.' },
        { with: 'silas', type: 'conflict', label: 'owes money', note: 'Borrowed in the winter. It falls due on Friday.' },
      ],
    },
    {
      id: 'silas',
      name: 'Silas Crane',
      role: 'antagonist',
      importance: 4,
      personality: 'Patient and acquisitive. Knows the price of everything on the quay.',
      arc: 'Sets out to take the berth; ends up listening for his daughter in the fog.',
      texture: {
        clothing: 'a grey suit even in the rain',
        associated_places: 'the hotel, the boatyard and now most of the quay',
      },
      relationships: [
        { with: 'wren', type: 'family', label: 'daughter', note: 'Thinks she is at swimming practice.' },
        { with: 'anselm', type: 'family', label: 'estranged brother', note: 'Not a word since their father’s funeral.' },
        { with: 'ines', type: 'conflict', label: 'needs her signature', note: 'He can’t take the berth without it, and she hasn’t given it.' },
      ],
    },
    {
      id: 'ines',
      name: 'Ines Marlowe',
      role: 'harbour mistress',
      importance: 4,
      personality: 'Exact, dry, and still hurt.',
      arc: 'Withholds one signature, then lights every lamp she has.',
      texture: {
        habits: 'kept the tide tables in green ink',
        associated_places: 'harbour office',
      },
      relationships: [
        { with: 'jonah', type: 'ally', label: 'left the folder', note: 'He trusted her with the old deed.' },
      ],
    },
    {
      id: 'wren',
      name: 'Wren Crane',
      role: 'apprentice',
      importance: 3,
      personality: 'Sixteen, stubborn, and happiest where she isn’t supposed to be.',
      arc: 'Goes from a secret pupil to the voice calling the buoys.',
      texture: {
        appearance: 'had cut her own hair with kitchen scissors',
        routines: 'every morning before school in the wheelhouse',
      },
      relationships: [],
    },
    {
      id: 'maud',
      name: 'Maud Okafor',
      role: 'island doctor',
      importance: 2,
      personality: 'Loyal to a fault, and sorry for it.',
      texture: { notable_objects: 'his eye drops in a tobacco tin' },
      relationships: [
        { with: 'nora', type: 'friend', label: 'kept a secret', note: 'Knew about Elias and wishes she had written.' },
      ],
    },
    {
      id: 'pilar',
      name: 'Pilar Soto',
      role: 'café owner',
      importance: 2,
      personality: 'Warm and practical; the one who puts a hand on his arm.',
      texture: {
        appearance: 'smelled of oranges and burnt sugar',
        associated_places: 'the café on the slip',
      },
      relationships: [],
    },
    {
      id: 'jonah',
      name: 'Jonah Reed',
      role: 'reporter',
      importance: 3,
      personality: 'Curious, and willing to meddle for a friend.',
      texture: {
        notable_objects: 'a notebook held shut with a rubber band',
        associated_places: 'the mainland paper',
      },
      relationships: [],
    },
    {
      id: 'anselm',
      name: 'Father Anselm',
      role: 'priest',
      importance: 3,
      personality: 'Gentle, and good at waiting.',
      arc: 'Breaks a long silence by telling the truth about the deed.',
      texture: {
        clothing: 'a borrowed coat',
        routines: 'rang the chapel bell himself',
        associated_places: 'the shore road',
      },
      relationships: [],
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
