import { useState } from 'react'
import { Button, Card, Input, Paragraph, SizableText, XStack, YStack } from 'tamagui'
import { FALLBACK_CATEGORY, categoryNameError, categoryNames, isCustomCategory } from '../categories.js'

/** Expense / income switch. */
export function TypeToggle({ type, onChange }) {
  return (
    <XStack gap="$2">
      <Button
        flex={1}
        theme={type === 'expense' ? 'red' : undefined}
        variant={type === 'expense' ? undefined : 'outlined'}
        onPress={() => onChange('expense')}
      >
        הוצאה
      </Button>
      <Button
        flex={1}
        theme={type === 'income' ? 'green' : undefined}
        variant={type === 'income' ? undefined : 'outlined'}
        onPress={() => onChange('income')}
      >
        הכנסה
      </Button>
    </XStack>
  )
}

/** "3 תנועות" / "תנועה אחת", counting transactions and cyclic rules together. */
const usageText = (count) => (count === 1 ? 'תנועה אחת' : `${count} תנועות`)

/**
 * Adds a new category or renames an existing custom one (`currentName`). Validates the name as it is typed
 * (no empty names, no duplicates within the type). In rename mode it also offers deleting the category.
 */
function CategoryNameForm({ type, categories, currentName, onDone, onAskDelete }) {
  const [name, setName] = useState(currentName ?? '')
  const [tried, setTried] = useState(false)
  const error = categoryNameError(type, name, categories.custom, currentName)
  // An empty name is only flagged after a save attempt, so the empty field doesn't start out red
  const visibleError = error && (tried || name.trim() !== '') ? error : null
  const usage = currentName ? categories.usage(type, currentName) : 0

  const save = () => {
    setTried(true)
    if (error) return
    const trimmed = name.trim()
    if (currentName && trimmed !== currentName) categories.rename(type, currentName, trimmed)
    if (!currentName) categories.add(type, trimmed)
    onDone(trimmed)
  }

  return (
    <Card padding="$3" gap="$2" borderWidth={1} borderColor="$border-color">
      <SizableText size="$3" fontWeight="600">
        {currentName ? `עריכת הקטגוריה "${currentName}"` : `קטגוריה חדשה ל${type === 'income' ? 'הכנסות' : 'הוצאות'}`}
      </SizableText>
      <Input
        placeholder="שם הקטגוריה"
        value={name}
        onChangeText={setName}
        onSubmitEditing={save}
        autoFocus
        aria-label="שם הקטגוריה"
        aria-invalid={Boolean(visibleError)}
      />
      {visibleError ? (
        <Paragraph size="$2" theme="red" color="$color-10">
          {visibleError}
        </Paragraph>
      ) : currentName && usage > 0 ? (
        <Paragraph size="$2" color="$color-10">
          {`השם החדש יחול גם על ${usageText(usage)} ${usage === 1 ? 'קיימת' : 'קיימות'} בקטגוריה הזו.`}
        </Paragraph>
      ) : null}
      <XStack gap="$2" flexWrap="wrap">
        <Button size="sm" theme="accent" disabled={Boolean(error)} opacity={error ? 0.5 : 1} onPress={save}>
          {currentName ? 'שמור שם' : 'הוסף קטגוריה'}
        </Button>
        <Button size="sm" variant="outlined" onPress={() => onDone(null)}>
          ביטול
        </Button>
        {currentName && (
          <Button size="sm" variant="outlined" theme="red" onPress={onAskDelete}>
            🗑 מחק קטגוריה
          </Button>
        )}
      </XStack>
    </Card>
  )
}

/** Asks before deleting a custom category; its transactions and cyclic rules move to 'אחר'. */
function DeleteCategoryConfirm({ type, name, categories, onDeleted, onCancel }) {
  const usage = categories.usage(type, name)
  return (
    <Card theme="red" padding="$3" gap="$2" borderWidth={1} borderColor="$border-color">
      <Paragraph size="$2">
        {`למחוק את הקטגוריה "${name}"?`}{' '}
        {usage > 0
          ? `${usageText(usage)} בקטגוריה הזו (כולל תנועות קבועות) ${usage === 1 ? 'תעבור' : 'יעברו'} לקטגוריה "${FALLBACK_CATEGORY}".`
          : 'אין תנועות בקטגוריה הזו.'}
      </Paragraph>
      <XStack gap="$2">
        <Button
          size="sm"
          theme="red"
          onPress={() => {
            categories.remove(type, name)
            onDeleted()
          }}
        >
          מחק
        </Button>
        <Button size="sm" variant="outlined" onPress={onCancel}>
          ביטול
        </Button>
      </XStack>
    </Card>
  )
}

/**
 * One button per category of the given type: the built-in ones and the user's custom ones.
 * "+ קטגוריה חדשה" adds a custom category to this type (and selects it). Custom categories have a ✎ button to
 * rename or delete them; built-in categories can't be changed.
 * `categories` is { custom, usage(type, name), add(type, name), rename(type, from, to), remove(type, name) }.
 */
export function CategoryPicker({ type, category, onChange, categories }) {
  // The open editor: null | { kind: 'add' | 'edit' | 'delete', type, name? }.
  // It belongs to a type, so switching the form between income and expense hides it.
  const [editor, setEditor] = useState(null)
  const open = editor?.type === type ? editor : null
  const close = () => setEditor(null)

  return (
    <YStack gap="$2">
      <XStack gap="$2" flexWrap="wrap" alignItems="center">
        {categoryNames(type, categories.custom).map((name) => {
          const selected = name === category
          const chip = (
            <Button
              key={name}
              size="sm"
              theme={selected ? 'accent' : undefined}
              variant={selected ? undefined : 'outlined'}
              onPress={() => onChange(name)}
            >
              {name}
            </Button>
          )
          if (!isCustomCategory(type, name, categories.custom)) return chip
          return (
            <XStack key={name} gap="$1" alignItems="center">
              {chip}
              <Button
                size="sm"
                variant="outlined"
                onPress={() => setEditor({ kind: 'edit', type, name })}
                aria-label={`ערוך את הקטגוריה ${name}`}
              >
                ✎
              </Button>
            </XStack>
          )
        })}
        {!open && (
          <Button size="sm" variant="outlined" borderStyle="dashed" onPress={() => setEditor({ kind: 'add', type })}>
            + קטגוריה חדשה
          </Button>
        )}
      </XStack>

      {open?.kind === 'add' && (
        <CategoryNameForm
          type={type}
          categories={categories}
          onDone={(name) => {
            if (name) onChange(name)
            close()
          }}
        />
      )}
      {open?.kind === 'edit' && (
        <CategoryNameForm
          key={open.name}
          type={type}
          categories={categories}
          currentName={open.name}
          onDone={(name) => {
            // Keep the form's selection on the renamed category
            if (name && category === open.name) onChange(name)
            close()
          }}
          onAskDelete={() => setEditor({ ...open, kind: 'delete' })}
        />
      )}
      {open?.kind === 'delete' && (
        <DeleteCategoryConfirm
          type={type}
          name={open.name}
          categories={categories}
          onDeleted={() => {
            // The form's selection follows its transactions to 'אחר'
            if (category === open.name) onChange(FALLBACK_CATEGORY)
            close()
          }}
          onCancel={close}
        />
      )}
    </YStack>
  )
}
