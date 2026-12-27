// Minimal Google Drive REST v3 client for one JSON file inside one app folder, and for the import files that a
// Claude project saves to the user's Drive.
import { IMPORT_FILE_PREFIX, ImportFileError } from '../importTransactions.js'
import { NeedsLoginError, dropToken } from './auth.js'

const DRIVE_API_URL = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder'
const MAX_IMPORT_FILE_BYTES = 1_000_000
// Browsers limit keepalive bodies to 64 KB; anything larger is sent as a normal request
const MAX_KEEPALIVE_BYTES = 60_000

export const FOLDER_NAME = 'Budget Tracker'
export const FILE_NAME = 'budget-data.json'

/**
 * Sends an authenticated request to the Drive API and returns the raw Response.
 * - Adds the `Authorization: Bearer <token>` header (caller headers are merged on top).
 * - On 401 (token expired or revoked): forgets the stored token and throws NeedsLoginError,
 *   so the UI can ask the user to sign in again.
 * - On any other non-2xx status: throws an Error with the status and the first 200 chars of the body.
 */
async function driveRequest(token, url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
  })
  if (response.status === 401) {
    dropToken()
    throw new NeedsLoginError()
  }
  if (!response.ok) {
    const errorBody = await response.text().catch(() => '')
    const error = new Error(`Drive ${response.status}: ${errorBody.slice(0, 200)}`)
    error.status = response.status
    throw error
  }
  return response
}

/** URL-encodes a Drive search query for use in the `q=` parameter. */
const encodeQuery = (searchQuery) => encodeURIComponent(searchQuery)

/**
 * Returns the signed-in Google account: `{ emailAddress, displayName }`.
 * Needed because the GIS token response does not include the user's email.
 */
export async function getUser(token) {
  const response = await driveRequest(token, `${DRIVE_API_URL}/about?fields=user(emailAddress,displayName)`)
  return (await response.json()).user
}

/**
 * Returns the id of the app folder (FOLDER_NAME), creating it if it doesn't exist.
 * With the `drive.file` scope the search only sees folders this app created,
 * so a user's own folder with the same name is never picked up. (With the full `drive` scope it sees every
 * folder, which is why useCloudSync looks for the known data file id first; shared folders are always ignored.)
 */
export async function ensureFolder(token) {
  const folderQuery = `name='${FOLDER_NAME}' and mimeType='${FOLDER_MIME_TYPE}' and 'me' in owners and trashed=false`
  const searchResponse = await driveRequest(
    token,
    `${DRIVE_API_URL}/files?q=${encodeQuery(folderQuery)}&fields=files(id)&spaces=drive`,
  )
  const { files: matchingFolders } = await searchResponse.json()
  if (matchingFolders.length) return matchingFolders[0].id

  const createResponse = await driveRequest(token, `${DRIVE_API_URL}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME_TYPE }),
  })
  return (await createResponse.json()).id
}

/**
 * Looks for the data file (FILE_NAME) inside the given folder.
 * Returns `{ id, md5Checksum }`, or null if it hasn't been created yet.
 * Files in the trash are ignored.
 */
export async function findDataFile(token, folderId) {
  const fileQuery = `name='${FILE_NAME}' and '${folderId}' in parents and trashed=false`
  const searchResponse = await driveRequest(
    token,
    `${DRIVE_API_URL}/files?q=${encodeQuery(fileQuery)}&fields=files(id,md5Checksum)&spaces=drive`,
  )
  const { files: matchingFiles } = await searchResponse.json()
  return matchingFiles[0] ?? null
}

/**
 * Returns `{ id, md5Checksum }` of the data file with this id, or null if it was deleted or moved to the trash.
 * The checksum changes with the content, so comparing it shows whether another device saved in the meantime.
 */
export async function getDataFile(token, fileId, { keepalive = false } = {}) {
  try {
    const response = await driveRequest(token, `${DRIVE_API_URL}/files/${fileId}?fields=id,md5Checksum,trashed`, {
      keepalive,
    })
    const { id, md5Checksum, trashed } = await response.json()
    return trashed ? null : { id, md5Checksum }
  } catch (err) {
    if (err.status === 404) return null
    throw err
  }
}

/** Downloads the file's content (`alt=media`) and parses it as JSON. */
export async function readData(token, fileId) {
  const response = await driveRequest(token, `${DRIVE_API_URL}/files/${fileId}?alt=media`)
  return response.json()
}

/**
 * Creates the data file in the folder with `data` as its content and returns its `{ id, md5Checksum }`.
 * Uses a multipart upload so the metadata (name, parent folder, type) and the content
 * are sent in one request. The parts are separated by a random `boundary` string.
 */
export async function createData(token, folderId, data) {
  const boundary = `budget-${crypto.randomUUID()}`
  const fileMetadata = { name: FILE_NAME, parents: [folderId], mimeType: 'application/json' }
  const multipartBody =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(fileMetadata) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
    JSON.stringify(data, null, 2) +
    `\r\n--${boundary}--`
  const response = await driveRequest(token, `${DRIVE_UPLOAD_URL}/files?uploadType=multipart&fields=id,md5Checksum`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipartBody,
  })
  return response.json()
}

/**
 * Replaces the content of an existing data file with `data` (metadata stays unchanged).
 * `keepalive: true` lets the request finish even if the page is closing,
 * e.g. when saving on tab close. It is ignored for a body too large for it.
 * Returns the new content's checksum.
 */
export async function updateData(token, fileId, data, { keepalive = false } = {}) {
  const body = JSON.stringify(data, null, 2)
  const response = await driveRequest(token, `${DRIVE_UPLOAD_URL}/files/${fileId}?uploadType=media&fields=md5Checksum`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: keepalive && new Blob([body]).size <= MAX_KEEPALIVE_BYTES,
  })
  return (await response.json()).md5Checksum
}

/** True for a file the import may touch: the right name, and owned by the user (not shared by someone else). */
const isImportFile = (file) => file.ownedByMe === true && file.name.startsWith(IMPORT_FILE_PREFIX)

/** Lists the import files outside the trash, oldest first: [{ id, name, mimeType, size }]. Needs the full scope. */
export async function listImportFiles(token) {
  const fileQuery = `name contains '${IMPORT_FILE_PREFIX}' and 'me' in owners and trashed=false`
  const response = await driveRequest(
    token,
    `${DRIVE_API_URL}/files?q=${encodeQuery(fileQuery)}&orderBy=createdTime&pageSize=100` +
      '&fields=files(id,name,mimeType,size,ownedByMe)&spaces=drive',
  )
  return (await response.json()).files.filter(isImportFile)
}

/** Downloads an import file's text. Throws ImportFileError when it isn't a plain file of a reasonable size. */
export async function readImportFile(token, file) {
  if (file.mimeType.startsWith('application/vnd.google-apps.')) {
    throw new ImportFileError('הקובץ נשמר כמסמך Google ולא כקובץ JSON. בקש מ-Claude לשמור אותו שוב כקובץ רגיל.')
  }
  if (Number(file.size) > MAX_IMPORT_FILE_BYTES) throw new ImportFileError('הקובץ גדול מדי.')
  const response = await driveRequest(token, `${DRIVE_API_URL}/files/${file.id}?alt=media`)
  return response.text()
}

/**
 * Moves one import file to the Drive trash (Google keeps it there for 30 days). The full scope would allow
 * trashing anything, so the file's name and owner are checked again here and any other file is refused.
 */
export async function trashImportFile(token, fileId) {
  const fileUrl = `${DRIVE_API_URL}/files/${encodeURIComponent(fileId)}`
  const response = await driveRequest(token, `${fileUrl}?fields=name,ownedByMe`)
  if (!isImportFile(await response.json())) throw new Error('Refusing to trash a file that is not an import file')
  await driveRequest(token, `${fileUrl}?fields=id`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  })
}
