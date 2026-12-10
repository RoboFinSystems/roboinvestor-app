'use client'
import { useUser } from '@robosystems/core'
import { Spinner } from '@robosystems/core/ui-components'
import { Suspense } from 'react'
import ComparisonContent from './content'

export default function ComparisonPage() {
  const { user, isLoading } = useUser()

  if (isLoading || !user) {
    return <Spinner size="xl" fullScreen />
  }

  // The page reads its pick from the address, which Next requires behind a
  // Suspense boundary.
  return (
    <Suspense fallback={<Spinner size="xl" fullScreen />}>
      <ComparisonContent />
    </Suspense>
  )
}
