import type { Feature } from '../registry/feature.js'
import { featureList } from '../registry/featureList.js'

// See essentials.ts. The one preset that imports every feature (that is what it is for): only an app that imports
// `allFeatures` downloads them.

/**
 * Every opt-in feature: `use: [allFeatures]`, then `features: { emoji: false }` for the few you don't want (their code
 * is still downloaded). Features that need your data do nothing until you give it: image and file upload by address
 * only, mentions shows no suggestions, templates and styles have no list (`features: { image: { upload } }`).
 */
export const allFeatures: readonly Feature<any>[] = /*#__PURE__*/ Object.freeze(/*#__PURE__*/ featureList.filter((f) => !f.defaultOn))
