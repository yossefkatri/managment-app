import { useState } from 'react'
import { Button, Input, XStack, YStack } from 'tamagui'
import { amountText, today } from '../format.js'
import { categoryNames } from '../categories.js'
import { CategoryPicker, TypeToggle } from './FormParts.jsx'

/**
 * New one-time transaction form, shown inside a Popup (which supplies the title).
 * Cyclic transactions are added on the cyclic page. `categories` feeds the category picker.
 */
export default function TransactionForm({ categories, onAdd }) {
  const [type, setType] = useState('expense')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState(categoryNames('expense', categories.list)[0])
  const [date, setDate] = useState(today())

  const value = Number(amount)
  const valid = value > 0 && date

  const switchType = (next) => {
    setType(next)
    setCategory(categoryNames(next, categories.list)[0])
  }

  const submit = () => {
    if (!valid) return
    onAdd({
      id: crypto.randomUUID(),
      type,
      amount: value,
      description: description.trim(),
      category,
      date,
    })
  }

  return (
    <YStack gap="$3">
      <TypeToggle type={type} onChange={switchType} />

      <XStack gap="$2" flexWrap="wrap">
        <Input
          flex={1}
          minWidth={120}
          placeholder="סכום ₪"
          inputMode="decimal"
          value={amount}
          onChangeText={(text) => setAmount(amountText(text))}
        />
        <Input flex={1} minWidth={140} type="date" value={date} onChangeText={setDate} />
      </XStack>

      <Input
        placeholder="תיאור (לא חובה)"
        value={description}
        onChangeText={setDescription}
        onSubmitEditing={submit}
      />

      <CategoryPicker type={type} category={category} onChange={setCategory} categories={categories} />

      <Button theme="accent" disabled={!valid} opacity={valid ? 1 : 0.5} onPress={submit}>
        הוסף
      </Button>
    </YStack>
  )
}
