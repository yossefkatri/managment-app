import { useMemo, useState } from 'react'
import { Button, Paragraph, Separator, SizableText, XStack, YStack } from 'tamagui'
import { money } from '../format.js'
import { resolveRows, upcomingOccurrences } from '../importDestinations.js'
import { findDuplicates, isRowComplete } from '../importTransactions.js'
import ImportRow from './ImportRow.jsx'

/** "תנועה אחת" / "12 תנועות" */
const countText = (count) => (count === 1 ? 'תנועה אחת' : `${count} תנועות`)

/**
 * The purchases of one import file, shown inside a Popup, for the user to fix, skip and approve.
 * `claudeImport` is the result of useClaudeImport, `rules` are the recurring rules, and `transactions` includes
 * their occurrences.
 * `onAccept` receives the approved rows, `onDismiss` hides the file without adding anything.
 */
export default function ImportReview({ claudeImport, transactions, rules, categories, onAccept, onDismiss }) {
  const { file, rows, error } = claudeImport.pending
  const [openKey, setOpenKey] = useState(null)
  const [confirmingDismiss, setConfirmingDismiss] = useState(false)
  const duplicates = useMemo(
    () => findDuplicates(rows, [...transactions, ...upcomingOccurrences(rows, file.id, categories.list)]),
    [rows, transactions, file.id, categories.list],
  )
  const resolved = resolveRows(rows, duplicates, rules)
  const selectedRows = rows.filter((row) => resolved.get(row.key).selected)
  // Rows assigned to a recurring transaction add nothing, so a total of what is added would be misleading
  const hasAssigned = selectedRows.some((row) => row.destination === 'cyclic')
  const total = selectedRows.reduce((sum, row) => sum + (row.type === 'expense' ? 1 : -1) * Number(row.amount), 0)
  const incompleteCount = rows.filter((row) => !isRowComplete(row)).length
  const skippedCount = rows.length - selectedRows.length

  // Renaming a category from a row's picker also applies to the other rows, which aren't transactions yet
  const rowCategories = {
    ...categories,
    rename: (type, from, to) => {
      categories.rename(type, from, to)
      claudeImport.renameRowCategory(type, from, to)
    },
  }

  return (
    <YStack gap="$3">
      <SizableText size="$2" color="$color-10">
        {file.name}
      </SizableText>
      {error ? (
        <Paragraph theme="red" color="$color-10">
          {error}
        </Paragraph>
      ) : (
        <>
          <Paragraph size="$3" color="$color-10">
            {`${countText(rows.length)} בקובץ. לחץ על שורה כדי לתקן אותה.`}
            {duplicates.size > 0 && ` ${duplicates.size} נראות כפולות: סמן ✓ רק אם זו רכישה נוספת.`}
            {incompleteCount > 0 && ` ב-${incompleteCount} חסרים פרטים.`}
          </Paragraph>
          <YStack>
            {rows.map((row, index) => (
              <YStack key={row.key}>
                {index > 0 && <Separator />}
                <ImportRow
                  row={row}
                  duplicate={duplicates.get(row.key)}
                  selected={resolved.get(row.key).selected}
                  problem={resolved.get(row.key).problem}
                  open={openKey === row.key}
                  onToggleOpen={() => setOpenKey(openKey === row.key ? null : row.key)}
                  onChange={(changes) => claudeImport.updateRow(row.key, changes)}
                  categories={rowCategories}
                  rules={rules}
                  transactions={transactions}
                />
              </YStack>
            ))}
          </YStack>
          <Button theme="accent" onPress={() => onAccept(file, selectedRows)}>
            {selectedRows.length === 0
              ? 'סיים בלי להוסיף תנועות'
              : hasAssigned
                ? `אשר ${countText(selectedRows.length)}`
                : `הוסף ${countText(selectedRows.length)} · ${money.format(total)}`}
          </Button>
          <Paragraph size="$2" color="$color-10">
            {skippedCount > 0 && `${countText(skippedCount)} בלי ✓ לא ייכללו. `}
            אחרי השמירה הקובץ יעבור לאשפה של Google Drive.
          </Paragraph>
        </>
      )}

      {confirmingDismiss ? (
        <YStack gap="$2">
          <Paragraph size="$2">לא להציג יותר את הקובץ הזה? שום תנועה לא תתווסף, והקובץ יישאר ב-Drive.</Paragraph>
          <XStack gap="$2">
            <Button size="sm" theme="red" onPress={() => onDismiss(file)}>
              אל תציג
            </Button>
            <Button size="sm" variant="outlined" onPress={() => setConfirmingDismiss(false)}>
              ביטול
            </Button>
          </XStack>
        </YStack>
      ) : (
        <Button size="sm" variant="outlined" alignSelf="flex-start" onPress={() => setConfirmingDismiss(true)}>
          התעלם מהקובץ
        </Button>
      )}
    </YStack>
  )
}
