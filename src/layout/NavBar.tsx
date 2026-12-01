import { useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import LogoMark from '../components/Logo'
import { useHabits } from '../context/useHabits'
import { todayLocal } from '../lib/dates'
import { ESSENCE_PERFECT_DAY, essenceFromHabits } from '../lib/essence'
import { currentTheme, setTheme, type Theme } from '../lib/theme'

// Dream Web and Progress are hidden for now; their pages still work by URL.
// Home has no link of its own: the logo goes there.
// Dusk is the evening side (habits and the diary), Dawn the morning side (the dream journal).
const links = [
  { to: '/habits', label: 'Dusk' },
  { to: '/journal', label: 'Dawn' },
]

const linkColors = (isActive: boolean) =>
  isActive ? 'bg-nebula-500/20 text-nebula-300' : 'text-moon-300 hover:text-moon-100'

// Wide screens: the links sit together in one pill; the current page is a raised pill inside it.
const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block rounded-full px-4 py-1.5 text-sm transition-all ${
    isActive
      ? 'bg-gradient-to-b from-midnight-600 to-midnight-700 text-moon-100 shadow-[0_2px_12px_-2px_rgba(124,92,255,0.45)]'
      : 'text-moon-400 hover:text-moon-100'
  }`

// Bigger rows in the phone menu, so each one is an easy thumb target.
const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-12 items-center rounded-2xl px-4 text-base transition-colors ${linkColors(isActive)}`

export default function NavBar() {
  const { habits, checks } = useHabits()
  const location = useLocation()
  // Remember which page the menu was opened on: following any link, including ones in the page
  // itself rather than in the menu, lands somewhere else and so closes it.
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null)
  const menuOpen = menuOpenOn === location.pathname
  const closeMenu = () => setMenuOpenOn(null)
  // index.html has already applied the saved theme; this keeps the header in step with it.
  const [theme, setThemeState] = useState<Theme>(currentTheme)

  function toggleTheme() {
    const next = theme === 'dusk' ? 'dawn' : 'dusk'
    setTheme(next)
    setThemeState(next)
  }

  // The word for the current theme is lit, the other one rests.
  const word = (name: Theme) => (theme === name ? 'text-moon-100' : 'text-moon-500')

  const essence = (
    <span
      title={`Dream Essence: ${ESSENCE_PERFECT_DAY} for every day you complete all your habits`}
      className="inline-flex items-center gap-1.5 rounded-full border border-aurora-400/30 bg-aurora-400/10 px-3 py-1.5 text-xs font-medium text-aurora-300"
    >
      <span aria-hidden="true">✦</span>
      {/* Don't flash 0 while the habits are still loading. */}
      {habits === null ? '…' : essenceFromHabits(habits, checks, todayLocal())}
      <span className="sr-only">Dream Essence</span>
    </span>
  )

  const settings = (
    <NavLink
      to="/settings"
      onClick={closeMenu}
      className={({ isActive }) =>
        `inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm transition-colors ${
          isActive ? 'bg-nebula-500/20 text-nebula-300' : 'text-moon-400 hover:text-moon-100'
        }`
      }
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
      </svg>
      Settings
    </NavLink>
  )

  return (
    // The bottom edge is a hairline that glows from dawn to dusk, like the logo.
    <header className="sticky top-0 z-20 bg-midnight-950/75 pt-[env(safe-area-inset-top)] backdrop-blur-xl after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-nebula-400/40 after:to-transparent">
      <nav className="mx-auto max-w-5xl px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {/* The mark goes home and turns its dawn half to the top in the Dawn theme. */}
            <NavLink to="/" onClick={closeMenu} aria-label="Dusk & Dawn, home">
              <LogoMark
                className={`size-9 drop-shadow-[0_0_10px_rgba(155,127,255,0.45)] transition-transform duration-700 ${
                  theme === 'dawn' ? 'rotate-180' : ''
                }`}
              />
            </NavLink>
            {/* The name switches between the Dusk (dark) and Dawn (light) themes. */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dusk' ? 'Switch to the Dawn (light) theme' : 'Switch to the Dusk (dark) theme'}
              title={theme === 'dusk' ? 'Switch to Dawn' : 'Switch to Dusk'}
              className="rounded-full font-serif text-xl tracking-wide"
            >
              <span className={`transition-colors duration-500 ${word('dusk')}`}>Dusk</span>{' '}
              <span className="bg-gradient-to-r from-amber-200 to-nebula-300 bg-clip-text text-transparent italic">&amp;</span>{' '}
              <span className={`transition-colors duration-500 ${word('dawn')}`}>Dawn</span>
            </button>
          </div>

          {/* Wide screens: everything in one row. */}
          <div className="hidden items-center gap-3 md:flex">
            <ul className="flex items-center gap-1 rounded-full border border-midnight-700/70 bg-midnight-900/60 p-1">
              {links.map((link) => (
                <li key={link.to}>
                  <NavLink to={link.to} className={linkClass}>
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            {essence}
            {settings}
          </div>

          {/* Mobile: collapse into a menu. */}
          <button
            type="button"
            onClick={() => setMenuOpenOn(menuOpen ? null : location.pathname)}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-midnight-700 text-moon-300 hover:text-moon-100 md:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>

        {menuOpen && (
          <div id="mobile-menu" className="rise-in mt-3 space-y-4 pb-2 md:hidden">
            <ul className="space-y-1">
              {links.map((link) => (
                <li key={link.to}>
                  <NavLink to={link.to} onClick={closeMenu} className={mobileLinkClass}>
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3 border-t border-midnight-700/60 pt-4">
              {essence}
              {settings}
            </div>
          </div>
        )}
      </nav>
    </header>
  )
}
