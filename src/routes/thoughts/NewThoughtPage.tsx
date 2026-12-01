import { Link, useNavigate } from 'react-router-dom'
import ThoughtForm from '../../components/ThoughtForm'
import { thoughtDraftKey } from '../../lib/drafts'
import { createThought } from '../../lib/thoughtsApi'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

// The diary lives in a tab on the Dusk (habits) page.
const DIARY = '/habits?tab=diary'

export default function NewThoughtPage() {
  useDocumentTitle('Write a thought')
  const navigate = useNavigate()

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link to={DIARY} className="text-sm text-moon-500 hover:text-nebula-300">
          &larr; Back to the diary
        </Link>
        <h1 className="mt-2 text-3xl font-semibold text-moon-100">Write a thought</h1>
      </div>

      <ThoughtForm
        draftKey={thoughtDraftKey(null)}
        submitLabel="Save"
        submittingLabel="Saving..."
        onSubmit={createThought}
        onSuccess={() => navigate(DIARY)}
      />
    </div>
  )
}
