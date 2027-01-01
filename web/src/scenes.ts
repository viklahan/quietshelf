/** Which of our painted scenes suits a feeling (web/public/assets/scenes, made by tools/paint_scenes.py). */
const SCENES: [string, RegExp][] = [
  ['rain', /sad|loss|grie|miss|regret|cry|heartbr|goodbye/],
  ['storm', /ang(?:er|ry)|afraid|fear|anxi|worr|hate|rage/],
  ['window', /lonel|alone|silen|night|sleep/],
  ['mist', /tired|trust|doubt|waiting|numb|empty/],
  ['warm', /joy|happ|grateful|gratitude|proud|laugh|love|home/],
  ['dawn', /hope|hoping|faith|reliev|begin|start|new|peace/],
];

/** The first feeling heard in the words, or the lit window: somebody awake, writing. */
export function sceneFor(words: string): string {
  const text = words.toLowerCase();
  return SCENES.find(([, heard]) => heard.test(text))?.[0] ?? 'window';
}
