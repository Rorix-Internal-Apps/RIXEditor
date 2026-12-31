import type { Feature } from './feature.js'
import { bold } from '../features/bold.js'
import { italic } from '../features/italic.js'
import { heading } from '../features/heading.js'
import { lists } from '../features/lists.js'
import { lineBreak } from '../features/lineBreak.js'
import { history } from '../features/history.js'
import { keepUnknown } from '../features/keepUnknown.js'

/** The core features: on by default in every editor (each can be turned off with `false`). The only features /core ships. */
export const coreFeatures: Feature<any>[] = [bold, italic, heading, lists, lineBreak, history, keepUnknown]
