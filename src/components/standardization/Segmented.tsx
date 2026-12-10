'use client'

interface SegmentedProps<T extends string> {
  label: string
  options: Array<{ value: T; label: string; disabled?: boolean }>
  value: T
  onChange: (value: T) => void
}

/** A small switch between a few views of the same page. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700"
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={`px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              active
                ? 'bg-primary-500 font-medium text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
