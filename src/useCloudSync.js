import { useCallback, useEffect, useRef, useState } from 'react'
import * as auth from './google/auth.js'
import * as drive from './google/drive.js'
import { cleanCategories, mergeCategories } from './categories.js'
import { mergeCyclic } from './cyclic.js'
import { mergeTransactions } from './mergeTransactions.js'
import { mergeThreeWay } from './threeWayMerge.js'

// localStorage flag: '1' means this device has changes that haven't reached Drive yet.
// Stored (not just kept in memory) so it survives a reload or closing the app while offline.
const DIRTY_KEY = 'budget-tracker:dirty'
// Wait this long after the last change before uploading, so fast edits become one upload.
const SAVE_DELAY_MS = 1500

/**
 * What gets saved: the transactions, the cyclic rules (never their generated occurrences), the categories and
 * which import files were already handled ([{ id, status: 'imported' | 'dismissed' }]).
 */
const savedPart = (data) => ({
  transactions: data.transactions,
  cyclic: data.cyclic,
  categories: data.categories,
  importedFiles: data.importedFiles,
})
/** JSON of the saved part only. Used to compare "what we have" with "what Drive has". */
const serialize = (data) => JSON.stringify(savedPart(data))
/** An account with no data, used after sign-out. */
const EMPTY_DATA = { transactions: [], cyclic: [], categories: cleanCategories(null), importedFiles: [] }

/**
 * Reads the Drive file's content. Files saved before cyclic rules existed (version 1) have no `cyclic`, and files
 * saved before categories became editable (version 2) have no `categories`: they get the built-in ones, plus any
 * `customCategories` an early version-3 file kept on their own.
 */
const fromPayload = (remote) => ({
  transactions: Array.isArray(remote?.transactions) ? remote.transactions : [],
  cyclic: Array.isArray(remote?.cyclic) ? remote.cyclic : [],
  categories: cleanCategories(remote?.categories, remote?.customCategories),
  importedFiles: Array.isArray(remote?.importedFiles) ? remote.importedFiles : [],
})

/** True when the device has unsaved changes. False if storage is unavailable. */
const isDirty = () => {
  try {
    return localStorage.getItem(DIRTY_KEY) === '1'
  } catch {
    return false
  }
}
/** Sets or clears the unsaved-changes flag. Never throws. */
const setDirty = (value) => {
  try {
    if (value) localStorage.setItem(DIRTY_KEY, '1')
    else localStorage.removeItem(DIRTY_KEY)
  } catch {
    // ignore
  }
}

/**
 * Builds the content of the Drive file: a format version, a save time, the transactions,
 * the cyclic rules, the categories and the handled import files.
 * Version 2 added `cyclic`, version 3 `categories`, version 4 `importedFiles`.
 */
const toPayload = (data) => ({
  version: 4,
  updatedAt: new Date().toISOString(),
  ...savedPart(data),
})

/**
 * Keeps `data` ({ transactions, cyclic, categories, importedFiles }) in sync with Budget Tracker/budget-data.json in the user's Google Drive.
 *
 * status: 'signed-out' | 'connecting' | 'synced' | 'saving' | 'offline' | 'needs-login' | 'error'
 */
export default function useCloudSync(data, setData) {
  // With a stored token we'll reconnect on mount (see the effect below), so start as 'connecting'.
  const [status, setStatus] = useState(auth.hasValidToken() ? 'connecting' : 'signed-out')
  const [user, setUser] = useState(null)
  const [error, setError] = useState(null)

  // Refs hold values the async functions need without re-creating them on every render.
  // Always the newest data, even inside an upload that started earlier
  const latest = useRef(data)
  // Drive id of budget-data.json; null while not connected (uploads are skipped)
  const fileId = useRef(null)
  // What Drive is known to contain (or, before the first sync, what was loaded from this device)
  const baseline = useRef(serialize(data))
  // Checksum of the Drive content that `baseline` describes; another value means another device saved since
  const checksum = useRef(null)
  // The running upload; the next one waits for it, so this device never collides with itself
  const queue = useRef(Promise.resolve())
  // Pending delayed upload (see SAVE_DELAY_MS)
  const timer = useRef(null)
  // Makes sure the automatic reconnect runs only once
  const autoConnectTried = useRef(false)

  latest.current = data

  /**
   * Turns an error into a status, sets it, and returns it:
   * sign-in needed → 'needs-login', no network → 'offline', anything else → 'error' with its message.
   */
  const fail = useCallback((err) => {
    let failedStatus
    if (err instanceof auth.NeedsLoginError) {
      failedStatus = 'needs-login'
    } else if (!navigator.onLine || err instanceof TypeError) {
      failedStatus = 'offline' // fetch throws TypeError on network failure
    } else {
      setError(err.message)
      failedStatus = 'error'
    }
    setStatus(failedStatus)
    return failedStatus
  }, [])

  /**
   * Uploads the current data to Drive if they differ from `baseline`. If another device saved in the meantime,
   * its changes are first merged into this device's data, so neither side is lost.
   * `pull` looks for the other device's changes even when there is nothing to upload.
   * Cancels any pending delayed upload first, and does nothing until connected.
   * If the token expired: with `interactive` (only from a click) it opens the sign-in popup,
   * otherwise the status becomes 'needs-login'.
   * `keepalive` lets the request finish while the page is being hidden or closed.
   * Returns the failure status ('offline' | 'needs-login' | 'error') if it failed, otherwise undefined.
   */
  const uploadNow = useCallback(
    async ({ keepalive = false, interactive = false, pull = false } = {}) => {
      clearTimeout(timer.current)
      if (!fileId.current) return
      let json = serialize(latest.current)
      if (json === baseline.current && !pull) {
        // Nothing new to save
        setDirty(false)
        setStatus('synced')
        return
      }
      if (json !== baseline.current) setStatus('saving')
      try {
        const token = await auth.getToken({ interactive })
        const file = await drive.getDataFile(token, fileId.current, { keepalive })
        if (!file) throw new Error('קובץ הנתונים לא נמצא ב-Drive')
        if (file.md5Checksum !== checksum.current) {
          const remote = fromPayload(await drive.readData(token, file.id))
          const base = JSON.parse(baseline.current)
          // Set right away, like in connect(): the upload below must already include the other device's changes
          latest.current = mergeThreeWay(base, latest.current, remote)
          baseline.current = serialize(remote)
          checksum.current = file.md5Checksum
          setData((prev) => mergeThreeWay(base, prev, remote))
        }
        json = serialize(latest.current)
        if (json !== baseline.current) {
          setStatus('saving')
          checksum.current = await drive.updateData(token, file.id, toPayload(latest.current), { keepalive })
          baseline.current = json
        }
        // Only report 'synced' if nothing changed during the upload;
        // otherwise the change effect has already scheduled the next upload.
        if (serialize(latest.current) === json) {
          setDirty(false)
          setStatus('synced')
        }
      } catch (err) {
        return fail(err)
      }
    },
    [fail, setData],
  )

  /** Runs `uploadNow` after any upload already in progress. Same options and result. */
  const upload = useCallback(
    (options) => {
      queue.current = queue.current.then(() => uploadNow(options))
      return queue.current
    },
    [uploadNow],
  )

  /**
   * Signs in (with a popup if `interactive`), finds or creates the Drive file,
   * and decides whose data wins - see the three cases below.
   * `selectAccount` shows Google's account chooser to switch accounts.
   * Returns the failure status if it failed, otherwise undefined.
   */
  const connect = useCallback(
    async ({ interactive, selectAccount = false }) => {
      setError(null)
      setStatus('connecting')
      try {
        // Read before getToken(), so we can tell if the user signed in with a different account
        const previousEmail = auth.lastEmail()
        const token = await auth.getToken({ interactive, selectAccount })
        const me = await drive.getUser(token)
        // Same account as the last session on this device (false on a new device or another account)
        const sameAccount = previousEmail === me.emailAddress
        // The token response has no email, so save the real one now
        auth.rememberEmail(me.emailAddress)
        setUser(me)

        const knownId = sameAccount ? auth.savedDataFileId() : null
        let file = knownId ? await drive.getDataFile(token, knownId) : null
        const folderId = file ? null : await drive.ensureFolder(token)
        file ??= await drive.findDataFile(token, folderId)

        if (!file) {
          // First time: create the Drive file from what this device has
          file = await drive.createData(token, folderId, toPayload(latest.current))
          fileId.current = file.id
          checksum.current = file.md5Checksum
          baseline.current = serialize(latest.current)
        } else if (sameAccount && isDirty()) {
          // The same account is back (e.g. its token expired while offline) with changes it made
          // on this device that never reached Drive: keep everything in the cloud and add only
          // the device's transactions, cyclic rules, categories and handled files the cloud doesn't have
          fileId.current = file.id
          checksum.current = file.md5Checksum
          const remote = fromPayload(await drive.readData(token, file.id))
          const tx = mergeTransactions(remote.transactions, latest.current.transactions)
          const rules = mergeCyclic(remote.cyclic, latest.current.cyclic)
          const categories = mergeCategories(remote.categories, latest.current.categories)
          // Handled files have an id like the rules, and merge the same way
          const files = mergeCyclic(remote.importedFiles, latest.current.importedFiles)
          const merged = {
            transactions: tx.merged,
            cyclic: rules.merged,
            categories: categories.merged,
            importedFiles: files.merged,
          }
          if (tx.addedCount + rules.addedCount + categories.addedCount + files.addedCount > 0) {
            checksum.current = await drive.updateData(token, file.id, toPayload(merged))
          }
          baseline.current = serialize(merged)
          // Update the ref right away (not only on the next render), so a signOut() that is
          // waiting on this connect sees the merged data as saved
          latest.current = merged
          setData(merged)
        } else {
          // New device or another account: the cloud data overrides this device's cache
          fileId.current = file.id
          checksum.current = file.md5Checksum
          const remote = fromPayload(await drive.readData(token, file.id))
          baseline.current = serialize(remote)
          latest.current = remote
          // Replace local data with Drive's
          setData(remote)
        }
        auth.rememberDataFileId(file.id)
        setDirty(false)
        setStatus('synced')
      } catch (err) {
        fileId.current = null
        // No usable token (and no popup allowed): just show the signed-out state, not an error
        if (err instanceof auth.NeedsLoginError) {
          setStatus('signed-out')
          return 'signed-out'
        }
        return fail(err)
      }
    },
    [fail, setData],
  )

  // Reconnect automatically when a still-valid token is stored (e.g. after a page reload)
  useEffect(() => {
    if (autoConnectTried.current) return
    autoConnectTried.current = true
    if (auth.hasValidToken()) connect({ interactive: false })
  }, [connect])

  // Every change: mark dirty and schedule an upload
  useEffect(() => {
    if (serialize(data) === baseline.current) return
    setDirty(true)
    if (!fileId.current) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => upload(), SAVE_DELAY_MS)
  }, [data, upload])

  // Flush when the app goes to the background, and retry when the network comes back
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') upload({ keepalive: true })
    }
    const onOnline = () => upload()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('online', onOnline)
    }
  }, [upload])

  /** Sign-in button handler: opens the Google popup (must run from a click). */
  const signIn = useCallback(() => connect({ interactive: true }), [connect])
  /** "Sign in with another account" handler: shows Google's account chooser. */
  const signInOtherAccount = useCallback(() => connect({ interactive: true, selectAccount: true }), [connect])

  /**
   * Uploads any unsaved changes, then signs out and clears this device's copy.
   * Called from a click, so it may open the sign-in popup when the token has expired.
   * Returns { ok: true } when signed out, or { ok: false, reason } when the changes could not be
   * uploaded (the user stays signed in, so nothing is lost). `reason` is 'offline' for a
   * connection failure, otherwise 'needs-login' or 'error'.
   */
  const signOut = useCallback(async () => {
    const hasUnsavedChanges = () => isDirty() || serialize(latest.current) !== baseline.current
    if (hasUnsavedChanges()) {
      const failedStatus = fileId.current
        ? await upload({ interactive: true })
        : // Not connected to the Drive file (e.g. the startup connect failed):
          // reconnecting as the same account uploads this device's unsaved changes
          await connect({ interactive: true })
      // Still unsaved → uploading failed; don't sign out and lose the changes
      if (hasUnsavedChanges()) {
        return { ok: false, reason: failedStatus ?? 'error' }
      }
    }
    clearTimeout(timer.current)
    await auth.signOut()
    fileId.current = null
    baseline.current = serialize(EMPTY_DATA) // so the emptied data isn't marked dirty
    setDirty(false)
    setUser(null)
    setData(EMPTY_DATA)
    setStatus('signed-out')
    return { ok: true }
  }, [upload, connect, setData])

  /** Brings in changes other devices saved, and uploads this device's. Returns like `upload`. */
  const refresh = useCallback(() => upload({ pull: true }), [upload])
  /** The newest data, including what a refresh() that just finished brought in. */
  const getLatest = useCallback(() => latest.current, [])
  /** The data known to be stored in Drive. */
  const getSaved = useCallback(() => JSON.parse(baseline.current), [])

  return { refresh, getLatest, getSaved, status, user, error, signIn, signInOtherAccount, signOut, lastEmail: auth.lastEmail(), hasClientId: auth.hasClientId }
}
