import { InputRule, inputRules, undoInputRule, emDash, ellipsis, smartQuotes } from 'prosemirror-inputrules'
import type { Feature } from '../registry/feature.js'

// Never in code blocks (inputrules' default) nor in inline code.
const options = { inCodeMark: false }

/**
 * Smart typing: `--` → —, `...` → …, curly quotes “ ” ‘ ’ (and it’s), `->` → →, `<-` → ←, `(c)` ©, `(r)` ®, `(tm)` ™.
 * Never inside code. Backspace right after a replacement puts the typed text back. Opt-in.
 */
export const smartTyping: Feature = {
  name: 'smartTyping',
  defaultOn: false,
  keys: () => ({ Backspace: undoInputRule }),
  plugins: () => [
    inputRules({
      rules: [
        emDash,
        ellipsis,
        ...smartQuotes,
        new InputRule(/->$/, '→', options),
        new InputRule(/<-$/, '←', options),
        new InputRule(/\(c\)$/i, '©', options),
        new InputRule(/\(r\)$/i, '®', options),
        new InputRule(/\(tm\)$/i, '™', options),
      ],
    }),
  ],
}
