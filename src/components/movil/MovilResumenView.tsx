'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import type { Barbero, CitaDesdeVista } from '@/lib/types'
import { formato12h } from '@/lib/utils'
import { Banknote, Landmark, CheckCircle2, Clock, UserX, Scissors, Target } from 'lucide-react'

interface MovilResumenViewProps {
    barbero: Barbero
    citasDia: CitaDesdeVista[]
    fechaLabel: string
}

export function MovilResumenView({ barbero, citasDia, fechaLabel }: MovilResumenViewProps) {
    const [cortesMes, setCortesMes] = useState<number | null>(null)
    const supabase = useMemo(() => createClient(), [])

    const comisionPct = barbero.comision_porcentaje ?? 50
    const metaMensual = barbero.meta_cortes_mensual ?? 100

    useEffect(() => {
        let cancelled = false
        const loadMonthCount = async () => {
            try {
                const now = new Date()
                const y = now.getFullYear()
                const m = String(now.getMonth() + 1).padStart(2, '0')
                const startStr = `${y}-${m}-01`
                const endDay = new Date(y, now.getMonth() + 1, 0).getDate()
                const endStr = `${y}-${m}-${String(endDay).padStart(2, '0')}`

                const { count } = await supabase
                    .from('vista_citas_app')
                    .select('*', { count: 'exact', head: true })
                    .eq('barbero_id', barbero.id)
                    .eq('estado', 'finalizada')
                    .gte('fecha_cita_local', startStr)
                    .lte('fecha_cita_local', endStr)

                if (!cancelled && typeof count === 'number') {
                    setCortesMes(count)
                }
            } catch {
                // Non-blocking metric
            }
        }
        loadMonthCount()
        return () => { cancelled = true }
    }, [barbero.id, supabase])

    const stats = useMemo(() => {
        const finalizadas = citasDia.filter(c => c.estado === 'finalizada')
        const pendientes = citasDia.filter(c => ['confirmada', 'en_espera', 'en_proceso', 'por_cobrar'].includes(c.estado))
        const noShows = citasDia.filter(c => c.estado === 'no_show')

        let total = 0
        let efectivo = 0
        let transferencia = 0

        for (const c of finalizadas) {
            const monto = c.monto_pagado ?? c.servicio_precio ?? 0
            total += monto
            if (c.metodo_pago === 'transferencia' || c.metodo_pago === 'tarjeta') {
                transferencia += monto
            } else {
                efectivo += monto
            }
        }

        const comision = Math.round(total * (comisionPct / 100))

        return {
            finalizadas,
            pendientesCount: pendientes.length,
            noShowCount: noShows.length,
            total,
            efectivo,
            transferencia,
            comision,
        }
    }, [citasDia, comisionPct])

    const metaProgress = cortesMes !== null && metaMensual > 0
        ? Math.min(100, Math.round((cortesMes / metaMensual) * 100))
        : 0

    return (
        <div className="space-y-4 pb-6">
            {/* Hero Earnings Card */}
            <section className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/15 via-card to-card p-5">
                <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-black uppercase tracking-widest text-primary">
                        Caja · {fechaLabel}
                    </span>
                    <span className="text-[11px] font-semibold text-muted-foreground">
                        Comisión {comisionPct}%
                    </span>
                </div>
                <div className="flex items-baseline justify-between gap-3 mt-1">
                    <div>
                        <p className="text-3xl font-black tabular-nums tracking-tight text-foreground">
                            ${stats.total.toLocaleString('es-MX')}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Total cobrado en el día
                        </p>
                    </div>
                    <div className="text-right">
                        <p className="text-lg font-black tabular-nums text-emerald-500">
                            ${stats.comision.toLocaleString('es-MX')}
                        </p>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Tu parte
                        </p>
                    </div>
                </div>

                {/* Payment Method Split */}
                <div className="grid grid-cols-2 gap-2.5 mt-4 pt-3.5 border-t border-border/60">
                    <div className="rounded-xl bg-background/60 border border-border px-3 py-2.5 flex items-center gap-2.5">
                        <Banknote className="w-4 h-4 text-emerald-500 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">Efectivo</p>
                            <p className="text-sm font-black tabular-nums text-foreground">
                                ${stats.efectivo.toLocaleString('es-MX')}
                            </p>
                        </div>
                    </div>
                    <div className="rounded-xl bg-background/60 border border-border px-3 py-2.5 flex items-center gap-2.5">
                        <Landmark className="w-4 h-4 text-blue-400 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">Transf.</p>
                            <p className="text-sm font-black tabular-nums text-foreground">
                                ${stats.transferencia.toLocaleString('es-MX')}
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Quick Counts */}
            <section className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-border bg-card p-3 text-center">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
                    <p className="text-lg font-black tabular-nums text-foreground">{stats.finalizadas.length}</p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Cortes</p>
                </div>
                <div className="rounded-2xl border border-border bg-card p-3 text-center">
                    <Clock className="w-4 h-4 text-amber-400 mx-auto mb-1" />
                    <p className="text-lg font-black tabular-nums text-foreground">{stats.pendientesCount}</p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Pendientes</p>
                </div>
                <div className="rounded-2xl border border-border bg-card p-3 text-center">
                    <UserX className="w-4 h-4 text-red-400 mx-auto mb-1" />
                    <p className="text-lg font-black tabular-nums text-foreground">{stats.noShowCount}</p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">No Show</p>
                </div>
            </section>

            {/* Monthly Goal Progress */}
            {cortesMes !== null && (
                <section className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-bold flex items-center gap-1.5 text-foreground">
                            <Target className="w-4 h-4 text-primary" />
                            Meta del mes
                        </span>
                        <span className="font-black tabular-nums text-muted-foreground">
                            {cortesMes} / {metaMensual} cortes ({metaProgress}%)
                        </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div
                            className="h-full bg-gradient-gold rounded-full transition-all duration-500"
                            style={{ width: `${metaProgress}%` }}
                        />
                    </div>
                </section>
            )}

            {/* Completed Cuts List */}
            <section className="space-y-2">
                <h3 className="text-[11px] font-black uppercase tracking-widest text-muted-foreground px-1">
                    Servicios cobrados ({stats.finalizadas.length})
                </h3>
                {stats.finalizadas.length === 0 ? (
                    <div className="rounded-2xl border border-border bg-card/60 p-6 text-center text-xs text-muted-foreground">
                        Aún no hay cobros registrados en {fechaLabel.toLowerCase()}.
                    </div>
                ) : (
                    <div className="space-y-2">
                        {stats.finalizadas.map((c) => (
                            <div
                                key={c.id}
                                className="rounded-xl border border-border bg-card/80 px-3.5 py-2.5 flex items-center justify-between gap-3"
                            >
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-foreground truncate">{c.cliente_nombre}</p>
                                    <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 truncate">
                                        <Scissors className="w-3 h-3 text-primary shrink-0" />
                                        <span className="truncate">{c.servicio_nombre || 'Servicio'}</span>
                                        <span>·</span>
                                        <span className="tabular-nums">
                                            {c.hora_cita_local ? formato12h(c.hora_cita_local.slice(0, 5)) : ''}
                                        </span>
                                    </p>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-sm font-black tabular-nums text-emerald-500">
                                        ${c.monto_pagado ?? c.servicio_precio ?? 0}
                                    </p>
                                    <p className="text-[10px] uppercase font-semibold text-muted-foreground">
                                        {c.metodo_pago || 'efectivo'}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>
        </div>
    )
}
