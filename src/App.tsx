import { lazy, Suspense } from 'react'
import { Navigate, Route, BrowserRouter, Routes } from 'react-router-dom'
import NavBar from './layout/NavBar'
import PageShell from './layout/PageShell'
import Home from './routes/Home'
import NotFound from './routes/NotFound'
import DreamJournalPage from './routes/journal/DreamJournalPage'
import { DreamPostProvider } from './context/DreamPostContext'
import { HabitsProvider } from './context/HabitsContext'

// Home and the journal are where people land, so they ship in the main bundle. Every other page
// is downloaded the first time it's opened, keeping the first load small on phones.
const DreamWeb = lazy(() => import('./routes/web/DreamWeb'))
const SettingsPage = lazy(() => import('./routes/settings/SettingsPage'))
const ProgressPage = lazy(() => import('./routes/progress/ProgressPage'))
const NewDreamPage = lazy(() => import('./routes/dreams/NewDreamPage'))
const DreamDetailPage = lazy(() => import('./routes/dreams/DreamDetailPage'))
const HabitsPage = lazy(() => import('./routes/habits/HabitsPage'))
const LucidGuidePage = lazy(() => import('./routes/guide/LucidGuidePage'))
const NewThoughtPage = lazy(() => import('./routes/thoughts/NewThoughtPage'))
const ThoughtDetailPage = lazy(() => import('./routes/thoughts/ThoughtDetailPage'))

function App() {
  return (
    <DreamPostProvider>
      <HabitsProvider>
        {/* BASE_URL is "/<repo-name>/" on GitHub Pages (see vite.config.ts) and "/" locally. */}
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <NavBar />
          <PageShell>
            {/* Shown only for the moment a lazily loaded page is downloading. */}
            <Suspense fallback={<p className="text-moon-400">Loading...</p>}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/journal" element={<DreamJournalPage />} />
                <Route path="/dreams/new" element={<NewDreamPage />} />
                <Route path="/dreams/:id" element={<DreamDetailPage />} />
                <Route path="/habits" element={<HabitsPage />} />
                {/* The diary moved into a tab on the Dusk page; old links still find it. */}
                <Route path="/thoughts" element={<Navigate to="/habits?tab=diary" replace />} />
                <Route path="/thoughts/new" element={<NewThoughtPage />} />
                <Route path="/thoughts/:id" element={<ThoughtDetailPage />} />
                <Route path="/progress" element={<ProgressPage />} />
                <Route path="/web" element={<DreamWeb />} />
                <Route path="/lucid" element={<LucidGuidePage />} />
                <Route path="/settings" element={<SettingsPage />} />
                {/* Pages from the online version, sent somewhere useful. */}
                <Route path="/profile" element={<Navigate to="/settings" replace />} />
                <Route path="/dreams" element={<Navigate to="/journal" replace />} />
                <Route path="/login" element={<Navigate to="/" replace />} />
                <Route path="/register" element={<Navigate to="/" replace />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </PageShell>
        </BrowserRouter>
      </HabitsProvider>
    </DreamPostProvider>
  )
}

export default App
