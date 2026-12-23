import type { Feature } from '../features/feature.js'
import { essentials } from './essentials.js'
import { textColor, highlight } from '../features/colors.js'
import { alignment } from '../features/alignment.js'
import { checklist } from '../features/checklist.js'
import { codeBlock } from '../features/codeBlock.js'
import { table } from '../features/table.js'
import { specialCharacters } from '../features/specialCharacters.js'
import { findReplace } from '../features/findReplace.js'
import { wordCount } from '../features/wordCount.js'

// See essentials.ts.

/** Articles and documents: `essentials` + text colour, highlight, alignment, checklist, code block, table, symbols, find & replace, word count. */
export const standard: readonly Feature<any>[] = /*#__PURE__*/ Object.freeze([
  ...essentials, textColor, highlight, alignment, checklist, codeBlock, table, specialCharacters, findReplace, wordCount,
])
