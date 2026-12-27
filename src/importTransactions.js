// Importing card expenses that a Claude project saved to Google Drive as budget-import-*.json files:
//   { "version": 1, "transactions": [{ date, description, amount, category }] }
// The file is written by an AI from screenshots, so nothing in it is trusted: every field is checked, and the
// rows become transactions only after the user approves them.

import { FALLBACK_CATEGORY, categoryNames } from './categories.js'
import { monthOf } from './format.js'

/** Every import file's name starts with this. The app never touches files with another name. */
export const IMPORT_FILE_PREFIX = 'budget-import-'

const MAX_ROWS = 500
const MAX_DESCRIPTION_LENGTH = 200
const MAX_AMOUNT = 100_000_000
const DAY_MS = 24 * 60 * 60 * 1000

/** Instructions for the user's Claude project, with the current expense categories filled in. */
export function buildProjectInstructions(categories) {
  const names = categoryNames('expense', categories)
  const example = JSON.stringify({
    version: 1,
    transactions: [{ date: 'YYYY-MM-DD', description: 'merchant name', amount: 123.45, category: names[0] }],
  })
  return `You help me with my personal budget. You have two jobs: importing card expenses from screenshots, and analyzing my finances when I ask. Reply in the language I write in.

## Job 1: Import card expenses

When I upload screenshots of credit card charges, extract every purchase and save them as one new file in my Google Drive.

File:
- Name: ${IMPORT_FILE_PREFIX}<date-time>.json, for example ${IMPORT_FILE_PREFIX}2026-12-27-1830.json. If I give you a name, use mine.
- A plain JSON file. Do not convert it to a Google Doc.
- Exact structure:
${example}

Rules:
- One row per purchase. Skip totals and card numbers.
- "date" is the purchase date, not the billing date. If the year is missing, use the latest year that does not put the date in the future.
- "description" is the merchant name as shown. Do not translate it.
- "amount" is a number in shekels (ILS). Refunds are negative.
- For installments, use the full purchase price.
- Never guess. If a value is unreadable, or the shekel amount or full price is not shown, use null.
- "category" must be exactly one of these: ${names.join(', ')}. If unsure, use ${FALLBACK_CATEGORY}.
- Do not remove suspected duplicates. If the same purchase seems to appear in more than one screenshot, keep every row and tell me which ones look repeated. I decide in the app.

After saving, tell me the file name, how many purchases you saved, and which rows I should check. Do not add financial advice unless I ask.

## Job 2: Analyze my finances, only when I ask

Read the latest "budget-data.json" from the "Budget Tracker" folder in my Google Drive. Read it again for each new analysis. Never edit, move, or delete it. If you cannot read it, tell me and do not invent figures.

How to read it:
- "transactions" holds one-time items. "type" is "income" or "expense", and amounts are positive shekels.
- "cyclic" holds monthly recurring items, which are not repeated in "transactions". Count each one once per month from "startMonth" through "endMonth". If "endMonth" is null, it is still active.
- A recurring item starts at "amount". Each entry in "amountChanges" replaces that amount from its "fromMonth" onward.
- ${IMPORT_FILE_PREFIX} files are not part of my budget until I approve them in the app. Do not count them.

In the analysis:
- Before analyzing, look for possible double counting: similar items on the same or nearby dates, a one-time item that matches a recurring one, or a total card bill alongside individual card purchases. List them and ask me before excluding anything.
- Say which period you covered. Treat the current month as incomplete, and do not compare it directly with full months.
- Show total income, total expenses, the balance, and the largest expense categories. Calculate carefully and check that the totals add up.
- Point out meaningful changes between months, unusual expenses, and recurring costs worth reviewing.
- Give me up to 3 practical suggestions, most useful first, with the estimated monthly saving in shekels when my data supports one.
- Separate facts in my data from your assumptions. Ask about my goals, savings, or debts if they would change the advice.
- Be direct and do not judge my spending. For investments, loans, taxes, or pensions, explain the options and risks, and tell me when to consult a licensed professional.
`
}

/** Thrown when an import file can't be used. The message is in Hebrew, ready to show. */
export class ImportFileError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ImportFileError'
  }
}

/** True for a real calendar date written as 'YYYY-MM-DD'. */
export function isValidDate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
}

/** A file's amount as a number rounded to agorot, or null when it is missing or unusable. */
function readAmount(value) {
  const cleaned = typeof value === 'string' ? value.replace(/[,\s₪\u200e\u200f]/g, '') : value
  if (cleaned === null || cleaned === '' || !['number', 'string'].includes(typeof cleaned)) return null
  const amount = Math.round(Number(cleaned) * 100) / 100
  return Number.isFinite(amount) && amount !== 0 && Math.abs(amount) <= MAX_AMOUNT ? amount : null
}

/** A merchant name reduced to what identifies it: no case, punctuation or repeated spaces. */
export const merchantKey = (text) =>
  (text ?? '')
    .toLowerCase()
    .replace(/["'׳״`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/**
 * The category last used for this merchant, or null. 'אחר' is skipped: it usually means nobody chose a category,
 * so it shouldn't override Claude's suggestion.
 */
function rememberedCategory(type, description, transactions, names) {
  const key = merchantKey(description)
  if (!key) return null
  let latest = null
  for (const tx of transactions) {
    if (tx.type !== type || tx.category === FALLBACK_CATEGORY || !names.includes(tx.category)) continue
    if (merchantKey(tx.description) === key && (!latest || tx.date >= latest.date)) latest = tx
  }
  return latest?.category ?? null
}

/** Parses JSON, also when the AI wrapped it in a code block or added text around it. */
function parseJson(text) {
  const clean = text.replace(/^\uFEFF/, '').trim()
  const start = clean.search(/[[{]/)
  const end = Math.max(clean.lastIndexOf(']'), clean.lastIndexOf('}'))
  try {
    return JSON.parse(clean.slice(start, end + 1))
  } catch {
    throw new ImportFileError('הקובץ אינו JSON תקין. בקש מ-Claude לשמור אותו שוב.')
  }
}

/**
 * Reads an import file into rows for the review screen:
 *   { key, type, date, description, amount, category, selected, destination }
 * `amount` is the text of its input. A missing or invalid date or amount becomes '', for the user to fill in.
 * `selected` is null until the user ticks or unticks the row (see isRowSelected).
 * `destination` says what the row becomes; see importDestinations.js.
 * A refund (negative amount) becomes an income. Throws ImportFileError when there is no usable list.
 */
export function parseImportFile(text, categories, transactions) {
  const data = parseJson(text)
  const list = Array.isArray(data) ? data : data?.transactions
  if (!Array.isArray(list)) throw new ImportFileError('לא נמצאה בקובץ רשימת רכישות.')
  if (list.length === 0) throw new ImportFileError('אין בקובץ רכישות.')
  if (list.length > MAX_ROWS) throw new ImportFileError(`יש בקובץ יותר מ-${MAX_ROWS} שורות. בקש מ-Claude לפצל אותו.`)

  return list.map((entry, index) => {
    const amount = readAmount(entry?.amount)
    const type = amount !== null && amount < 0 ? 'income' : 'expense'
    const names = categoryNames(type, categories)
    const description =
      typeof entry?.description === 'string'
        ? entry.description.replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRIPTION_LENGTH)
        : ''
    const suggested = typeof entry?.category === 'string' ? entry.category.trim() : ''
    const fromFile = type === 'expense' && names.includes(suggested) ? suggested : FALLBACK_CATEGORY
    return {
      key: index,
      type,
      date: isValidDate(entry?.date) ? entry.date : '',
      description,
      amount: amount === null ? '' : String(Math.abs(amount)),
      category: rememberedCategory(type, description, transactions, names) ?? fromFile,
      selected: null,
      destination: 'transaction',
    }
  })
}

/** True when the row has a valid date and amount, so it can be added. */
export const isRowComplete = (row) => isValidDate(row.date) && Number(row.amount) > 0

/** Whether the row will be added: the user's choice, or by default every row that isn't a possible duplicate. */
export const isRowSelected = (row, duplicate) => isRowComplete(row) && (row.selected ?? !duplicate)

const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS

/** True when one merchant name contains the other, e.g. a rule called "חשמל" and the charge "חברת החשמל". */
function similarMerchant(a, b) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  return short.length >= 3 && long.includes(short)
}

// How a row can match an existing transaction, strongest first. All of them need the same type.
const MATCH_RULES = [
  (row, tx) => !tx.cyclicId && row.amount === tx.amount && row.date === tx.date && row.merchant === tx.merchant,
  (row, tx) => !tx.cyclicId && row.amount === tx.amount && daysApart(row.date, tx.date) <= 1,
  (row, tx) => tx.cyclicId && row.amount === tx.amount && monthOf(row.date) === monthOf(tx.date),
  // A recurring bill whose amount changes, such as electricity
  (row, tx) => tx.cyclicId && monthOf(row.date) === monthOf(tx.date) && similarMerchant(row.merchant, tx.merchant),
  // A later installment shows the same purchase date with another amount
  (row, tx) => !tx.cyclicId && row.date === tx.date && row.merchant !== '' && row.merchant === tx.merchant,
]

/**
 * Finds rows that may already be counted. Returns a Map from row key to { kind, tx }:
 * 'existing' (a one-time transaction), 'cyclic' (a recurring one) or 'repeated' (an earlier row of the file).
 * `transactions` includes the occurrences of the recurring rules. Each of them matches one row at most, so a
 * saved coffee doesn't also hide a second, real one.
 */
export function findDuplicates(rows, transactions) {
  const candidates = rows
    .filter(isRowComplete)
    .map((row) => ({ ...row, amount: Number(row.amount), merchant: merchantKey(row.description) }))
  const existing = transactions.map((tx) => ({ ...tx, merchant: merchantKey(tx.description), original: tx }))
  const duplicates = new Map()
  const used = new Set()

  for (const matches of MATCH_RULES) {
    for (const row of candidates) {
      if (duplicates.has(row.key)) continue
      const tx = existing.find((other) => other.type === row.type && !used.has(other.id) && matches(row, other))
      if (!tx) continue
      used.add(tx.id)
      duplicates.set(row.key, { kind: tx.cyclicId ? 'cyclic' : 'existing', tx: tx.original })
    }
  }

  const seen = new Map()
  for (const row of candidates) {
    const key = [row.type, row.date, row.amount, row.merchant].join('\u0000')
    if (!seen.has(key)) seen.set(key, row)
    else if (!duplicates.has(row.key)) duplicates.set(row.key, { kind: 'repeated', tx: seen.get(key) })
  }
  return duplicates
}

/**
 * Turns approved rows into transactions. The ids come from the file and the row, so when two devices import the
 * same file the sync sees the same transactions instead of adding them twice.
 */
export const rowsToTransactions = (rows, fileId, categories) =>
  rows.map((row) => ({
    id: `import-${fileId}-${row.key}`,
    type: row.type,
    amount: Number(row.amount),
    description: row.description.trim(),
    category: categoryNames(row.type, categories).includes(row.category) ? row.category : FALLBACK_CATEGORY,
    date: row.date,
  }))
