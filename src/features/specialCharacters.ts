import { insertText } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

export interface CharacterGroup {
  /** Group heading, e.g. 'Currency'. */
  label: string
  /** The characters: '€' or { char: '€', name: 'Euro' } (the name is the tooltip and what screen readers say). */
  characters: (string | {
    /** The character, e.g. '€'. */
    char: string
    /** Its name: the tooltip and what screen readers say, e.g. 'Euro'. */
    name: string
  })[]
}

/** "char name" pairs separated by "|". */
const group = (label: string, list: string): CharacterGroup => ({
  label,
  characters: list.split('|').map((pair) => ({ char: pair.slice(0, pair.indexOf(' ')), name: pair.slice(pair.indexOf(' ') + 1) })),
})

export const DEFAULT_CHARACTER_GROUPS: CharacterGroup[] = [
  group('Currency', '€ Euro|£ Pound|¥ Yen|₹ Rupee|¢ Cent|₩ Won|₽ Ruble|₺ Lira|₿ Bitcoin|$ Dollar'),
  group(
    'Text',
    '© Copyright|® Registered|™ Trademark|§ Section|¶ Paragraph|† Dagger|‡ Double dagger|• Bullet|… Ellipsis|– En dash|— Em dash|« Left guillemet|» Right guillemet|“ Left double quote|” Right double quote|‘ Left single quote|’ Right single quote|° Degree|′ Prime|″ Double prime|· Middle dot|¡ Inverted exclamation|¿ Inverted question',
  ),
  group(
    'Math',
    '± Plus-minus|× Multiply|÷ Divide|≠ Not equal|≈ Almost equal|≤ Less or equal|≥ Greater or equal|∞ Infinity|√ Square root|∑ Sum|∏ Product|∫ Integral|∂ Partial|∆ Increment|π Pi|µ Micro|‰ Per mille|¼ One quarter|½ One half|¾ Three quarters|¹ Superscript one|² Superscript two|³ Superscript three|∈ Element of|∩ Intersection|∪ Union|∀ For all|∃ There exists|¬ Not',
  ),
  group('Arrows', '← Left arrow|↑ Up arrow|→ Right arrow|↓ Down arrow|↔ Left-right arrow|↕ Up-down arrow|⇐ Left double arrow|⇒ Right double arrow|⇔ Left-right double arrow|↵ Return|↺ Anticlockwise|↻ Clockwise'),
  group('Greek', 'α Alpha|β Beta|γ Gamma|δ Delta|ε Epsilon|θ Theta|λ Lambda|μ Mu|σ Sigma|φ Phi|ω Omega|Δ Capital delta|Σ Capital sigma|Ω Capital omega'),
  group(
    'Latin',
    'à a grave|á a acute|â a circumflex|ä a umlaut|ã a tilde|å a ring|æ ae|ç c cedilla|è e grave|é e acute|ê e circumflex|ë e umlaut|í i acute|î i circumflex|ï i umlaut|ñ n tilde|ó o acute|ô o circumflex|ö o umlaut|õ o tilde|ø o stroke|œ oe|ß sharp s|ú u acute|û u circumflex|ü u umlaut|ý y acute',
  ),
]

/** Checks the config and gives every character a name. */
function settings(value: unknown): { label: string; char: string; name: string }[][] {
  const groups = value === true ? DEFAULT_CHARACTER_GROUPS : (value as { groups?: unknown })?.groups
  if (!Array.isArray(groups)) throw new RangeError("specialCharacters must be true, false or { groups: [{ label: 'Currency', characters: ['€', '£'] }] }")
  return groups.map((g) => {
    if (typeof g?.label !== 'string' || !g.label || !Array.isArray(g.characters)) throw new RangeError(`Invalid specialCharacters group: ${JSON.stringify(g)}`)
    return g.characters.map((c: unknown) => {
      const { char, name } = typeof c === 'string' ? { char: c, name: c } : (c as { char?: unknown; name?: unknown })
      if (typeof char !== 'string' || !char || char.length > 16 || typeof name !== 'string') throw new RangeError(`Invalid special character: ${JSON.stringify(c)}`)
      return { label: g.label, char, name }
    })
  })
}

/** "Special characters" Ω dropdown: a grid of characters in groups; clicking one inserts it. Opt-in. */
export const specialCharacters: Feature<ReturnType<typeof settings>> = {
  name: 'specialCharacters',
  defaultOn: false,
  settings,
  toolbar: (_schema, groups) => ({
    specialCharacters: {
      type: 'dropdown',
      title: 'Special characters',
      icon: icons.specialCharacters,
      options: groups.flat().map(({ label, char, name }) => ({ label: name, text: char, group: label, run: insertText(char), active: () => false })),
    },
  }),
}
