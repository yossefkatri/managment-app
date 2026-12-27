import { useMemo, useState } from 'react'
import { Button, Paragraph, Separator, SizableText, XStack, YStack } from 'tamagui'
import { money } from '../format.js'
import { findDuplicates, isRowComplete, isRowSelected } from '../importTransactions.js'
import ImportRow from './ImportRow.jsx'

/** "תנועה אחת" / "12 תנועות" */
const countText = (count) => (count === 1 ? 'תנועה אחת' : `${count} תנועות`)

/**
 * The purchases of one import file, shown inside a Popup, for the user to fix, skip and approve.
 * `claudeImport` is the result of useClaudeImport, and `transactions` includes the recurring occurrences.
 * `onAccept` receives the approved rows, `onDismiss` hides the file without adding anything.
 */
export default function ImportReview({ claudeImport, transactions, categories, onAccept, onDismiss }) {
  const { file, rows, error } = claudeImport.pending
  const [openKey, setOpenKey] = useState(null)
  const [confirmingDismiss, setConfirmingDismiss] = useState(false)
  const duplicates = useMemo(() => findDuplicates(rows, transactions), [rows, transactions])
  const selectedRows = rows.filter((row) => isRowSelected(row, duplicates.get(row.key)))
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
                  selected={isRowSelected(row, duplicates.get(row.key))}
                  open={openKey === row.key}
                  onToggleOpen={() => setOpenKey(openKey === row.key ? null : row.key)}
                  onChange={(changes) => claudeImport.updateRow(row.key, changes)}
                  categories={rowCategories}
                />
              </YStack>
            ))}
          </YStack>
          <Button theme="accent" onPress={() => onAccept(file, selectedRows)}>
            {selectedRows.length > 0
              ? `הוסף ${countText(selectedRows.length)} · ${money.format(total)}`
              : 'סיים בלי להוסיף תנועות'}
          </Button>
          <Paragraph size="$2" color="$color-10">
            {skippedCount > 0 && `${countText(skippedCount)} בלי ✓ לא יתווספו. `}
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
