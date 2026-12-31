import { insertText } from '../engine/helpers.js'
import * as icons from '../icons.js'
import type { Feature } from '../registry/feature.js'

export interface EmojiGroup {
  /** Group heading and tab, e.g. 'Smileys'. */
  label: string
  /** The emoji, e.g. ['😀', '👍']. */
  emoji: string[]
}

/** Built in, no external service: about 150 common emoji in 6 groups (space-separated). */
const g = (label: string, list: string): EmojiGroup => ({ label, emoji: list.split(' ') })
export const DEFAULT_EMOJI: EmojiGroup[] = [
  g('Smileys', '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤓 😎 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤯 😳 😱 😨 🤔 🤗 🤭 🤫 😐 😑 😶 🙄 😬 😴 🤒 🤕 🤢 🤧 😷'),
  g('Gestures', '👍 👎 👌 ✌️ 🤞 🤟 👏 🙌 👐 🤝 🙏 ✍️ 💪 👋 🤙 👉 👈 👆 👇 ✋ 🤚 🖐️ 👀 🧠'),
  g('Hearts & symbols', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💯 ✅ ❌ ❗ ❓ ⚠️ ⭐ 🌟 ✨ ⚡ 🔥 💥 🎉 🎊 🏆 🥇 🔔 💡'),
  g('Nature', '🌞 🌙 ⛅ 🌧️ ❄️ 🌈 🌊 🌱 🌳 🌸 🌻 🍀 🐶 🐱 🐭 🐰 🦊 🐻 🐼 🐨 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦋 🐝'),
  g('Food', '🍎 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🥑 🍅 🥕 🌽 🍞 🧀 🍕 🍔 🍟 🌮 🍣 🍜 🍰 🎂 🍪 🍫 ☕ 🍵 🍺 🍷'),
  g('Objects', '📌 📎 📝 📅 📊 📈 📉 📁 📂 📄 📚 📖 ✏️ 🖊️ 💼 💻 🖥️ 📱 ☎️ 📧 📦 🔒 🔑 🔍 ⏰ ⌛ 🚀 🚗 ✈️ 🏠'),
]

function settings(value: unknown): EmojiGroup[] {
  const groups = value === true ? DEFAULT_EMOJI : (value as { groups?: unknown })?.groups
  if (!Array.isArray(groups)) throw new RangeError("emoji must be true, false or { groups: [{ label: 'Team', emoji: ['👍', '🎉'] }] }")
  for (const group of groups) {
    const ok = typeof group?.label === 'string' && group.label && Array.isArray(group.emoji) && group.emoji.every((e: unknown) => typeof e === 'string' && e && e.length <= 16)
    if (!ok) throw new RangeError(`Invalid emoji group: ${JSON.stringify(group)}`)
  }
  return groups
}

/** Emoji ☺ dropdown: a built-in grid in groups with tabs; clicking one inserts it. Opt-in. */
export const emoji: Feature<EmojiGroup[]> = {
  name: 'emoji',
  defaultOn: false,
  settings,
  toolbar: (_schema, groups) => ({
    emoji: {
      type: 'dropdown',
      title: 'Emoji',
      icon: icons.emoji,
      // The label is the emoji itself: screen readers say its name ("thumbs up").
      options: groups.flatMap((group) => group.emoji.map((e) => ({ label: e, text: e, group: group.label, run: insertText(e), active: () => false }))),
    },
  }),
}
