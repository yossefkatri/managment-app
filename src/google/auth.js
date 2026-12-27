// Google sign-in in the browser using Google Identity Services (token model).
// Scope `drive.file` only lets the app see files it created itself - never the rest of the Drive.
// The import from Claude reads (and then trashes) files another app created, which only the full `drive` scope
// allows. It is requested only when the user turns the import on.

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID
const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const FULL_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'
// localStorage key holding the session: { token, expiresAt, email, scopes, dataFileId }
const SESSION_KEY = 'budget-tracker:session'
// localStorage key holding the email of the account that turned the import from Claude on (on this device)
const IMPORT_EMAIL_KEY = 'budget-tracker:claude-import'
// A token this close to expiring is treated as expired, so it can't run out mid-request.
const TOKEN_EXPIRY_MARGIN_MS = 60_000

/**
 * Thrown when there is no usable token and the user has to sign in (via a click).
 * Callers catch it to show a "Sign in" button instead of an error.
 */
export class NeedsLoginError extends Error {
  constructor() {
    super('Google sign-in required')
    this.name = 'NeedsLoginError'
  }
}

/** True when VITE_GOOGLE_CLIENT_ID is configured, i.e. Google sync can be offered at all. */
export const hasClientId = Boolean(CLIENT_ID)

let gisLoadPromise
/**
 * Loads the Google Identity Services script once and resolves when it's ready.
 * Later calls reuse the same promise. If loading fails, the promise is cleared
 * so the next call can try again.
 */
function loadGis() {
  gisLoadPromise ??= new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve()
    const gisScript = document.createElement('script')
    gisScript.src = GIS_SCRIPT_URL
    gisScript.async = true
    gisScript.onload = () => resolve()
    gisScript.onerror = () => {
      gisLoadPromise = undefined
      reject(new Error('Failed to load Google sign-in'))
    }
    document.head.appendChild(gisScript)
  })
  return gisLoadPromise
}

/** Reads the stored session from localStorage. Returns null if missing, unreadable or storage is blocked. */
function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY)) ?? null
  } catch {
    return null
  }
}

/** Saves the session to localStorage, or removes it when `session` is null. Never throws. */
function writeSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    // storage unavailable - the session just won't survive a reload
  }
}

/** Email of the last signed-in account (used as a login hint), even if the token expired. */
export const lastEmail = () => readSession()?.email ?? null

/** True when a non-expired access token is stored, so we can reconnect without a popup. */
export function hasValidToken() {
  const session = readSession()
  return Boolean(session?.token && session.expiresAt - Date.now() > TOKEN_EXPIRY_MARGIN_MS)
}

/**
 * Stores the account's email in the current session.
 * Call it after sign-in (e.g. with drive.getUser()), since Google's token response has no email.
 * Does nothing if there is no session.
 */
export function rememberEmail(email) {
  const session = readSession()
  if (session) writeSession({ ...session, email })
}

/**
 * The Drive id of the data file this device last connected to, or null. With the full Drive scope a search by
 * name could also find another file with the same name, so the known id is used first.
 */
export const savedDataFileId = () => readSession()?.dataFileId ?? null

/** Remembers the data file's id in the current session. Does nothing if there is no session. */
export function rememberDataFileId(dataFileId) {
  const session = readSession()
  if (session) writeSession({ ...session, dataFileId })
}

/** Email of the account that turned the import from Claude on, or null when it is off. */
export function importEmail() {
  try {
    return localStorage.getItem(IMPORT_EMAIL_KEY)
  } catch {
    return null
  }
}

/** Turns the import off: from the next sign-in the app asks only for its own files again. */
export function turnImportOff() {
  try {
    localStorage.removeItem(IMPORT_EMAIL_KEY)
  } catch {
    // storage unavailable - the import was never on
  }
}

const includesFullDrive = (scopes) => (scopes ?? '').split(' ').includes(FULL_DRIVE_SCOPE)

/** True when the stored token is valid and may read and trash the import files. */
export const hasFullDriveToken = () => hasValidToken() && includesFullDrive(readSession().scopes)

/**
 * Opens the Google popup and resolves with { token, expiresAt, scopes } without saving it.
 * Without `fullDrive` it asks only for the app's own files, even if more was granted in the past.
 */
async function requestToken({ fullDrive, loginHint, prompt }) {
  if (!CLIENT_ID) throw new Error('VITE_GOOGLE_CLIENT_ID is not set')
  await loadGis()
  return new Promise((resolve, reject) => {
    // Builds the client with our settings; no popup or network request yet.
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: fullDrive ? `${DRIVE_FILE_SCOPE} ${FULL_DRIVE_SCOPE}` : DRIVE_FILE_SCOPE,
      include_granted_scopes: false,
      login_hint: loginHint,
      // Called with Google's response: a token, or an OAuth error such as access_denied.
      callback: (tokenResponse) => {
        if (tokenResponse.error) {
          return reject(new Error(tokenResponse.error_description || tokenResponse.error))
        }
        resolve({
          token: tokenResponse.access_token,
          expiresAt: Date.now() + Number(tokenResponse.expires_in) * 1000,
          scopes: tokenResponse.scope ?? '',
        })
      },
      // Called when the flow fails before Google answers (popup blocked or closed).
      error_callback: (popupError) =>
        reject(new Error(popupError?.message || popupError?.type || 'Sign-in cancelled')),
    })
    // Opens the popup. The result arrives in `callback` / `error_callback` above.
    tokenClient.requestAccessToken({ prompt })
  })
}

/**
 * Returns an access token.
 * - interactive=false: only returns a stored, non-expired token; otherwise throws NeedsLoginError.
 * - interactive=true: opens the Google popup. Must be called from a click/tap.
 * - selectAccount=true: ignores the stored token and the saved email, and shows Google's
 *   account chooser so the user can switch to another account.
 * On success the new token and its expiry time are saved to localStorage.
 */
export async function getToken({ interactive = false, selectAccount = false } = {}) {
  if (hasValidToken() && !selectAccount) return readSession().token
  if (!interactive) throw new NeedsLoginError()

  const previousSession = readSession()
  const previousEmail = previousSession?.email ?? null
  const granted = await requestToken({
    // Another account gets the basic permission; it can turn the import on for itself
    fullDrive: !selectAccount && previousEmail !== null && previousEmail === importEmail(),
    // Pre-selects the last account, unless the user asked to pick another one.
    loginHint: selectAccount ? undefined : (previousEmail ?? undefined),
    // Account chooser to switch accounts; no prompt for a returning user; full consent the first time.
    prompt: selectAccount ? 'select_account' : previousEmail ? '' : 'consent',
  })
  writeSession({ ...granted, email: previousEmail, dataFileId: previousSession?.dataFileId })
  return granted.token
}

/**
 * Asks the signed-in user for the full Drive permission. Must be called from a click/tap.
 * `getEmail(token)` returns the email of the account that approved. Returns 'ok', 'denied' (the permission was
 * left unticked) or 'other-account'; only 'ok' replaces the stored token and turns the import on.
 */
export async function turnImportOn(getEmail) {
  const email = lastEmail()
  const granted = await requestToken({ fullDrive: true, loginHint: email ?? undefined, prompt: '' })
  if (!includesFullDrive(granted.scopes)) return 'denied'
  if (!email || (await getEmail(granted.token)) !== email) return 'other-account'
  localStorage.setItem(IMPORT_EMAIL_KEY, email)
  writeSession({ ...readSession(), ...granted, email })
  return 'ok'
}

/** Forget the stored token (call on 401 so the next attempt asks for a new one). */
export function dropToken() {
  const session = readSession()
  if (session) writeSession({ email: session.email, dataFileId: session.dataFileId })
}

/**
 * Signs out: deletes the whole session (token and email) and revokes the token with Google,
 * so it can't be used anymore even if it was copied somewhere.
 */
export async function signOut() {
  const session = readSession()
  writeSession(null)
  turnImportOff()
  if (session?.token && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(session.token, () => {})
  }
}
