'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
    value?: number | null
    indicatorClassName?: string
}

function Progress({ className, indicatorClassName, value = 0, ...props }: ProgressProps) {
    const clamped = Math.min(100, Math.max(0, Number(value ?? 0)))

    return (
        <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clamped}
            data-slot="progress"
            className={cn(
                'bg-primary/20 relative h-2 w-full overflow-hidden rounded-full',
                className
            )}
            {...props}
        >
            <div
                data-slot="progress-indicator"
                className={cn('bg-primary h-full transition-all duration-300', indicatorClassName)}
                style={{ width: `${clamped}%` }}
            />
        </div>
    )
}

export { Progress }
