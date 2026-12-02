import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import DreamForm from '../../components/DreamForm'
import { useDreamPosts } from '../../context/useDreamPosts'
import DreamImage from '../../components/DreamImage'
import DreamNote from '../../components/DreamNote'
import DreamTags from '../../components/DreamTags'
import { draftKey } from '../../lib/drafts'
import type { DreamPost } from '../../types/dream'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import DreamCardSkeleton from '../../components/DreamCardSkeleton'
import { FormError } from '../../components/TextField'
import { formatDreamDate } from '../../lib/dates'

export default function DreamDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { getDream, updateDream, deleteDream } = useDreamPosts()
  const navigate = useNavigate()

  const [dream, setDream] = useState<DreamPost | null>(null)
  // The id the shown dream was loaded for: still loading while it isn't the one in the address.
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const loading = loadedId !== id
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  useDocumentTitle(dream?.title ?? 'Dream')

  useEffect(() => {
    if (!id) return
    // Ignore the answer if the user has already moved on to another dream.
    let cancelled = false
    getDream(id).then(({ dream, error }) => {
      if (cancelled) return
      setDream(dream)
      setError(error)
      setLoadedId(id)
    })
    return () => {
      cancelled = true
    }
  }, [id, getDream])

  async function handleDelete() {
    if (!id) return
    if (!window.confirm('Delete this dream? This cannot be undone.')) return

    setDeleting(true)
    const { error } = await deleteDream(id)
    setDeleting(false)

    if (error) {
      setError(error)
      return
    }
    navigate('/journal')
  }

  if (loading) {
    return <DreamCardSkeleton count={1} label="Loading dream..." />
  }

  if (error && !dream) {
    return <FormError message={error} />
  }

  if (!dream) {
    return (
      <div className="space-y-4">
        <p className="text-moon-300">Dream not found.</p>
        <Link to="/journal" className="text-nebula-300 hover:underline">
          Back to Dream Journal
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Link to="/journal" className="text-sm text-moon-500 hover:text-nebula-300">
        &larr; Back to Dream Journal
      </Link>

      {editing ? (
        <DreamForm
          initialValues={{
            title: dream.title,
            body: dream.body,
            mood: dream.mood,
            symbols: dream.symbols,
            dreamtOn: dream.dreamtOn,
            imagePath: dream.imagePath,
          }}
          draftKey={draftKey(dream.id)}
          editsSavedDream
          submitLabel="Save changes"
          submittingLabel="Saving..."
          onSubmit={(values) => updateDream(dream.id, values)}
          onSuccess={() => {
            setEditing(false)
            getDream(dream.id).then(({ dream }) => setDream(dream))
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="rounded-xl border border-midnight-700 bg-midnight-900/60 p-6">
          <p className="mb-2 text-sm text-moon-500">{formatDreamDate(dream.dreamtOn)}</p>
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-2xl font-semibold text-moon-100">{dream.title}</h1>
            <div className="flex shrink-0 gap-2">
              <button
                onClick={() => setEditing(true)}
                className="rounded-full border border-midnight-700 px-3 py-1 text-xs text-moon-300 hover:text-moon-100"
              >
                Edit
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="rounded-full border border-rose-500/40 px-3 py-1 text-xs text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>

          <DreamTags dream={dream} large className="mt-3" />

          {dream.imagePath && <DreamImage path={dream.imagePath} title={dream.title} className="mt-4" />}

          <p className="mt-4 whitespace-pre-wrap text-moon-300">{dream.body}</p>
          <div className="mt-3">
            <FormError message={error} />
          </div>
        </div>
      )}

      {!editing && <DreamNote dreamId={dream.id} />}
    </div>
  )
}
