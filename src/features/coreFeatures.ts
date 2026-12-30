import type { Feature } from './feature.js'
import { bold } from './bold.js'
import { italic } from './italic.js'
import { heading } from './heading.js'
import { lists } from './lists.js'
import { lineBreak } from './lineBreak.js'
import { history } from './history.js'
import { keepUnknown } from './keepUnknown.js'

/** The core features: on by default in every editor (each can be turned off with `false`). The only features /core ships. */
export const coreFeatures: Feature<any>[] = [bold, italic, heading, lists, lineBreak, history, keepUnknown]
