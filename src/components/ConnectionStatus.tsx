'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'

export function ConnectionStatus() {
    const [status, setStatus] = useState<'loading' | 'connected' | 'error'>('loading')

    useEffect(() => {
        const checkConnection = async () => {
            try {
                const supabase = createClient()
                const { error } = await (supabase.from('sucursales') as any).select('count').single()

                if (error) {
                    console.error('Supabase Connection Error:', error)
                    setStatus('error')
                } else {
                    setStatus('connected')
                }
            } catch (err) {
                console.error('Connection Exception:', err)
                setStatus('error')
            }
        }

        checkConnection()
    }, [])

    if (status === 'loading') return (
        <div className="fixed bottom-4 left-4 z-[9999] p-1.5 bg-muted/80 backdrop-blur-md rounded-full border border-border animate-pulse">
            <div className="w-2 h-2 rounded-full bg-slate-500" />
        </div>
    )

    return (
        <div className={`
            fixed bottom-4 left-4 z-[9999] px-3 py-2 rounded-full shadow-2xl border backdrop-blur-xl transition-all duration-500 flex items-center gap-2 group hover:px-4
            ${status === 'connected' ? 'bg-emerald-500/5 border-emerald-500/20 hover:bg-emerald-500/10' : ''}
            ${status === 'error' ? 'bg-red-500/5 border-red-500/20 hover:bg-red-500/10' : ''}
        `}>
            <span className="relative flex h-2 w-2">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75
                    ${status === 'connected' ? 'bg-emerald-400' : 'bg-red-400'}
                `}></span>
                <span className={`relative inline-flex rounded-full h-2 w-2
                    ${status === 'connected' ? 'bg-emerald-500' : 'bg-red-500'}
                `}></span>
            </span>

            <span className={`text-[10px] font-black uppercase tracking-widest hidden group-hover:block transition-all
                ${status === 'connected' ? 'text-emerald-400/70' : 'text-red-400/70'}
            `}>
                {status === 'connected' ? 'En línea' : 'Error'}
            </span>

            <span className="text-[8px] font-bold text-muted-foreground/40 uppercase tracking-tighter group-hover:hidden">
                {status === 'connected' ? 'OK' : '!!'}
            </span>
        </div>
    )
}
