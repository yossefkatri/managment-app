import { Button, Paragraph, SizableText, XStack, YStack } from 'tamagui'
import { amountIn } from '../cyclic.js'
import { money, monthName, monthOf } from '../format.js'
import { assignableRules, laterOneTimeCharges } from '../importDestinations.js'
import { isRowComplete } from '../importTransactions.js'

const DESTINATIONS = [
  { id: 'transaction', label: 'חד-פעמית' },
  { id: 'new-cyclic', label: '🔁 קבועה חדשה' },
  { id: 'cyclic', label: '🔁 קבועה קיימת' },
]

const ruleName = (rule) => rule.description || rule.category

function Hint({ children, warning = false }) {
  return (
    <Paragraph size="$2" theme={warning ? 'red' : undefined} color="$color-10">
      {children}
    </Paragraph>
  )
}

/** Whether to change the rule's amount from the row's month on. Shown only when the charge differs from it. */
function AmountUpdateChoice({ row, rule, onChange }) {
  const month = monthOf(row.date)
  const current = amountIn(rule, month)
  const amount = Number(row.amount)
  if (amount === current) return <Hint>הסכום זהה לתנועה הקבועה, ולכן שום דבר לא ישתנה בה.</Hint>

  const update = row.updateAmount !== false
  const nextChange = (rule.amountChanges ?? []).find((change) => change.fromMonth > month)
  return (
    <YStack gap="$2">
      <XStack gap="$2" alignItems="center">
        <Button
          size="sm"
          width={36}
          role="checkbox"
          aria-checked={update}
          aria-label="עדכן את סכום התנועה הקבועה"
          theme={update ? 'accent' : undefined}
          variant={update ? undefined : 'outlined'}
          onPress={() => onChange({ updateAmount: !update })}
        >
          {update ? '✓' : ' '}
        </Button>
        <SizableText size="$3" flex={1}>
          {`עדכן את הסכום מ-${money.format(current)} ל-${money.format(amount)}, מ${monthName(month)} ואילך`}
        </SizableText>
      </XStack>
      {update && nextChange && <Hint>{`עד העדכון שכבר נקבע ל${monthName(nextChange.fromMonth)}.`}</Hint>}
      {!update && <Hint>{`החודש ייספר לפי הסכום הקבוע, ${money.format(current)}.`}</Hint>}
    </YStack>
  )
}

/**
 * Chooses what an import row becomes: a one-time transaction, a new recurring one, or the month's charge of an
 * existing recurring one. `rules` are the recurring rules and `transactions` the existing transactions.
 */
export default function ImportDestination({ row, rules, transactions, problem, onChange }) {
  const available = assignableRules(row, rules)
  const rule = available.find((r) => r.id === row.cyclicId)
  const laterCount = row.destination === 'new-cyclic' ? laterOneTimeCharges(row, transactions).length : 0

  return (
    <YStack gap="$2">
      <SizableText size="$2" color="$color-10">
        להוסיף כתנועה
      </SizableText>
      <XStack gap="$2" flexWrap="wrap">
        {DESTINATIONS.map(({ id, label }) => (
          <Button
            key={id}
            size="sm"
            theme={row.destination === id ? 'accent' : undefined}
            variant={row.destination === id ? undefined : 'outlined'}
            aria-pressed={row.destination === id}
            onPress={() => row.destination !== id && onChange({ destination: id, selected: null })}
          >
            {label}
          </Button>
        ))}
      </XStack>

      {row.destination !== 'transaction' && !isRowComplete(row) && <Hint>קודם צריך להשלים תאריך וסכום.</Hint>}

      {row.destination === 'new-cyclic' && isRowComplete(row) && (
        <>
          <Hint>
            {`${money.format(Number(row.amount))} בכל ${Number(row.date.slice(8, 10))} לחודש, מ${monthName(monthOf(row.date))}. אפשר לשנות או להפסיק בעמוד התנועות הקבועות.`}
          </Hint>
          {laterCount > 0 && (
            <Hint warning>
              {`כבר קיימות תנועות חד-פעמיות של בית העסק הזה בחודשים הבאים (${laterCount}). הן ייספרו פעמיים אם לא תמחק אותן.`}
            </Hint>
          )}
        </>
      )}

      {row.destination === 'cyclic' && isRowComplete(row) && (
        <>
          {available.length === 0 ? (
            <Hint>{`אין תנועה קבועה מתאימה שפעילה ב${monthName(monthOf(row.date))}.`}</Hint>
          ) : (
            <XStack gap="$2" flexWrap="wrap">
              {available.map((r) => (
                <Button
                  key={r.id}
                  size="sm"
                  theme={r === rule ? 'accent' : undefined}
                  variant={r === rule ? undefined : 'outlined'}
                  aria-pressed={r === rule}
                  onPress={() => onChange({ cyclicId: r.id, selected: true })}
                >
                  {`${ruleName(r)} · ${money.format(amountIn(r, monthOf(row.date)))}`}
                </Button>
              ))}
            </XStack>
          )}
          {rule && problem === null && (
            <>
              <AmountUpdateChoice row={row} rule={rule} onChange={onChange} />
              <Hint>לא תתווסף תנועה נפרדת, כי התנועה הקבועה כבר נספרת בחודש הזה.</Hint>
            </>
          )}
        </>
      )}
    </YStack>
  )
}
