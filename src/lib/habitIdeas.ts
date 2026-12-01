import { EVERY_DAY } from './habits'
import type { HabitInput } from './habitsApi'

// Ready-made habits to add with one tap, grouped so the list is easy to scan.

const WEEKDAYS = [0, 1, 2, 3, 4]

const idea = (emoji: string, name: string, days = EVERY_DAY): HabitInput => ({ name, emoji, days })

export const HABIT_IDEAS: { group: string; ideas: HabitInput[] }[] = [
  {
    group: 'Body',
    ideas: [
      idea('🏃', 'Move for 30 min'),
      idea('🚶', 'Walk 8,000 steps'),
      idea('🤸', 'Stretch 10 min'),
      idea('💪', 'Strength workout', [0, 2, 4]),
      idea('💧', 'Drink 2 L of water'),
      idea('🥗', 'Eat a vegetable with every meal'),
      idea('🍬', 'No sweets'),
      idea('☀️', 'Get morning daylight'),
    ],
  },
  {
    group: 'Mind',
    ideas: [
      idea('🧘', 'Meditate 10 min'),
      idea('📖', 'Read 20 pages'),
      idea('🙏', 'Write 3 things I’m grateful for'),
      idea('🌬️', 'Breathing exercise 5 min'),
      idea('🗣️', 'Practise a language 15 min'),
      idea('🎵', 'Practise an instrument'),
    ],
  },
  {
    group: 'Sleep & dreams',
    ideas: [
      idea('👁', 'Reality check ×5'),
      idea('📵', 'No phone in bed'),
      idea('🛏️', 'In bed by 23:00'),
      idea('☕', 'No coffee after 14:00'),
      idea('🌙', 'Set a dream intention before sleep'),
    ],
  },
  {
    group: 'Life',
    ideas: [
      idea('📋', 'Plan tomorrow tonight'),
      idea('🧹', 'Tidy for 10 min'),
      idea('📞', 'Call or message someone I care about'),
      idea('💰', 'Track my spending'),
      idea('🌱', 'Water the plants', [0, 3]),
      idea('💻', 'Deep work 1 hour', WEEKDAYS),
    ],
  },
]
