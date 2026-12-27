import { useCallback, useEffect, useRef, useState } from 'react'
import * as auth from './google/auth.js'
import * as drive from './google/drive.js'
import { ImportFileError, parseImportFile, rowsToTransactions } from './importTransactions.js'

const PERMISSION_DENIED = 'ההרשאה ל-Drive לא אושרה, ולכן הייבוא לא הופעל. כדי להפעיל אותו צריך לסמן את ההרשאה בחלון של Google.'
const OTHER_ACCOUNT = 'נבחר חשבון Google אחר. צריך לאשר את ההרשאה עם החשבון שמחובר לאפליקציה.'

/** Reads one import file for the review: { file, rows, error }. A file that can't be used has an error and no rows. */
async function loadImport(token, file, data) {
  try {
    const text = await drive.readImportFile(token, file)
    return { file, rows: parseImportFile(text, data.categories, data.transactions), error: null }
  } catch (err) {
    if (err instanceof ImportFileError) return { file, rows: [], error: err.message }
    throw err
  }
}

/**
 * Finds the expense files that the user's Claude project saved to Google Drive and holds the one under review.
 *
 * A handled file is recorded in `data.importedFiles` (synced, so no device offers it again). An imported file is
 * moved to the Drive trash only once Drive has the data that records it; if that fails, the next check retries.
 *
 * status: 'off' | 'idle' | 'checking' | 'needs-permission' | 'error'
 */
export default function useClaudeImport(sync, setData) {
  const { refresh, getLatest, getSaved } = sync
  const email = sync.user?.emailAddress ?? null
  // The account the import is on for, on this device
  const [enabledEmail, setEnabledEmail] = useState(auth.importEmail)
  const enabled = email !== null && enabledEmail === email
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [pending, setPending] = useState(null)
  const checking = useRef(false)
  // True when the next successful sync should be followed by a check (first load, or a file was just handled)
  const checkAfterSync = useRef(true)

  /** Looks for new import files, and moves the ones already imported to the trash. */
  const check = useCallback(async () => {
    if (checking.current) return
    checking.current = true
    checkAfterSync.current = false
    setStatus('checking')
    setError(null)
    try {
      // Another device may have handled a file since; a failure here is shown by the sync status
      if (await refresh()) return setStatus('idle')
      if (!auth.hasFullDriveToken()) return setStatus('needs-permission')
      const token = await auth.getToken()
      const files = await drive.listImportFiles(token)

      const saved = new Map(getSaved().importedFiles.map((entry) => [entry.id, entry.status]))
      for (const file of files) {
        if (saved.get(file.id) !== 'imported') continue
        // Not critical: the file stays hidden, and the next check tries again
        await drive.trashImportFile(token, file.id).catch(() => {})
      }

      const isHandled = (file) => getLatest().importedFiles.some((entry) => entry.id === file.id)
      const next = files.find((file) => !isHandled(file))
      const loaded = next ? await loadImport(token, next, getLatest()) : null
      // Keep the user's corrections when the same file is still under review
      if (!loaded || !isHandled(loaded.file)) {
        setPending((prev) => (loaded && prev?.file.id === loaded.file.id ? prev : loaded))
      }
      setStatus('idle')
    } catch (err) {
      if (err instanceof auth.NeedsLoginError) return setStatus('idle')
      setError(navigator.onLine && !(err instanceof TypeError) ? err.message : 'אין חיבור לאינטרנט')
      setStatus('error')
    } finally {
      checking.current = false
    }
  }, [refresh, getLatest, getSaved])

  // After connecting, and after the upload that records a handled file
  useEffect(() => {
    if (enabled && sync.status === 'synced' && checkAfterSync.current) check()
  }, [enabled, sync.status, check])

  // Coming back from the Claude app
  useEffect(() => {
    if (!enabled) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [enabled, check])

  /** Asks for the Drive permission and turns the import on. Must be called from a click. */
  const enable = useCallback(async () => {
    setError(null)
    try {
      const result = await auth.turnImportOn(async (token) => (await drive.getUser(token)).emailAddress)
      if (result !== 'ok') {
        setError(result === 'denied' ? PERMISSION_DENIED : OTHER_ACCOUNT)
        return setStatus('error')
      }
      setEnabledEmail(auth.importEmail())
      await check()
    } catch (err) {
      setError(err.message)
      setStatus('error')
    }
  }, [check])

  const disable = useCallback(() => {
    auth.turnImportOff()
    setEnabledEmail(null)
    setPending(null)
    setError(null)
    setStatus('idle')
    checkAfterSync.current = true
  }, [])

  /** Changes one row under review. */
  const updateRow = useCallback((key, changes) => {
    setPending(
      (prev) => prev && { ...prev, rows: prev.rows.map((row) => (row.key === key ? { ...row, ...changes } : row)) },
    )
  }, [])

  /** Moves the rows under review from one category name to another, after a rename. */
  const renameRowCategory = useCallback((type, from, to) => {
    setPending(
      (prev) =>
        prev && {
          ...prev,
          rows: prev.rows.map((row) => (row.type === type && row.category === from ? { ...row, category: to } : row)),
        },
    )
  }, [])

  /** Records the file as handled and adds the rows, in one change so they reach Drive together. */
  const finish = useCallback(
    (file, fileStatus, rows) => {
      checkAfterSync.current = true
      setPending(null)
      setData((prev) => {
        if (prev.importedFiles.some((entry) => entry.id === file.id)) return prev
        return {
          ...prev,
          transactions: [...prev.transactions, ...rowsToTransactions(rows, file.id, prev.categories)],
          importedFiles: [...prev.importedFiles, { id: file.id, status: fileStatus }],
        }
      })
    },
    [setData],
  )
  /** Adds the approved rows; the file then goes to the trash. */
  const accept = useCallback((file, rows) => finish(file, 'imported', rows), [finish])
  /** Hides the file without adding anything. It stays in Drive. */
  const dismiss = useCallback((file) => finish(file, 'dismissed', []), [finish])

  return {
    enabled,
    status: enabled || status === 'error' ? status : 'off',
    error,
    pending: enabled ? pending : null,
    check,
    enable,
    disable,
    updateRow,
    renameRowCategory,
    accept,
    dismiss,
  }
}
