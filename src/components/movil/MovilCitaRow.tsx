'use client'

import { useState } from 'react'
import type { CitaDesdeVista, EstadoCita } from '@/lib/types'
import { formato12h } from '@/lib/utils'
import { cambiarEstadoCita } from '@/lib/citas-actions'
import {
    Play,
    UserCheck,
    CreditCard,
    CheckCircle2,
    MoreHorizontal,
    Phone,
    MessageCircle,
    Store,
    XCircle,
    UserX,
    StickyNote,
} from 'lucide-react'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog'
import { toast } from 'sonner'

interface MovilCitaRowProps {
    cita: CitaDesdeVista
    hasActiveChair: boolean
    onUpdated: () => void
    onCheckout: (cita: CitaDesdeVista) => void
}

const ESTADO_META: Record<string, { label: string; dot: string; pill: string }> = {
    confirmada: { label: 'Confirmada', dot: 'bg-amber-400', pill: 'bg-amber-500/10 text-amber-400 border-amber-500/25' },
    en_espera: { label: 'En Sucursal', dot: 'bg-yellow-400', pill: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30' },
    en_proceso: { label: 'En Proceso', dot: 'bg-emerald-500', pill: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
    por_cobrar: { label: 'Por Cobrar', dot: 'bg-blue-500', pill: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    finalizada: { label: 'Finalizada', dot: 'bg-zinc-400', pill: 'bg-muted text-muted-foreground border-border' },
    cancelada: { label: 'Cancelada', dot: 'bg-red-500', pill: 'bg-red-500/10 text-red-400 border-red-500/25' },
    no_show: { label: 'No Show', dot: 'bg-red-500', pill: 'bg-red-500/10 text-red-400 border-red-500/25' },
}

export function MovilCitaRow({ cita, hasActiveChair, onUpdated, onCheckout }: MovilCitaRowProps) {
    const [loading, setLoading] = useState(false)
    const [showActions, setShowActions] = useState(false)

    const meta = ESTADO_META[cita.estado] || ESTADO_META.confirmada
    const hora = cita.hora_cita_local ? formato12h(cita.hora_cita_local.slice(0, 5)) : '--:--'
    const isFinished = ['finalizada', 'cancelada', 'no_show'].includes(cita.estado)

    const updateEstado = async (nuevoEstado: EstadoCita) => {
        if (loading) return
        if (nuevoEstado === 'en_proceso' && hasActiveChair) {
            toast.warning('Ya tienes una cita en proceso', {
                description: 'Termina el corte actual antes de iniciar otro.',
            })
            return
        }

        setLoading(true)
        setShowActions(false)
        try {
            await cambiarEstadoCita(cita, nuevoEstado)
            onUpdated()
        } catch (err: any) {
            toast.error(err?.message || 'Error al actualizar cita')
        } finally {
            setLoading(false)
        }
    }

    const OriginIcon = cita.origen === 'whatsapp' ? MessageCircle : cita.origen === 'telefono' ? Phone : Store

    return (
        <>
            <article
                className={`rounded-2xl border border-border bg-card/85 p-3.5 transition-colors ${
                    isFinished ? 'opacity-70' : ''
                }`}
            >
                <div className="flex items-start justify-between gap-3">
                    {/* Left: Time + Client + Service */}
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-black tabular-nums text-primary">
                                {hora}
                            </span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.pill}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                                {meta.label}
                            </span>
                            <OriginIcon className="w-3 h-3 text-muted-foreground shrink-0" aria-label={cita.origen} />
                        </div>

                        <h4 className="text-sm font-bold text-foreground truncate leading-snug">
                            {cita.cliente_nombre}
                        </h4>

                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {cita.servicio_nombre || 'Servicio'} · {cita.servicio_duracion || 30}m ·{' '}
                            <span className="font-semibold text-foreground/80 tabular-nums">
                                ${cita.monto_pagado ?? cita.servicio_precio ?? 0}
                            </span>
                        </p>
                    </div>

                    {/* Right: Quick overflow menu */}
                    <button
                        type="button"
                        onClick={() => setShowActions(true)}
                        aria-label={`Opciones de ${cita.cliente_nombre}`}
                        className="w-9 h-9 rounded-xl border border-border bg-muted/50 flex items-center justify-center text-muted-foreground hover:text-foreground active:scale-95 shrink-0"
                    >
                        <MoreHorizontal className="w-4 h-4" />
                    </button>
                </div>

                {/* Primary One-Tap Action Bar for active/upcoming states */}
                {!isFinished && (
                    <div className="mt-3 pt-2.5 border-t border-border/60 flex items-center gap-2">
                        {cita.estado === 'confirmada' && (
                            <>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => updateEstado('en_espera')}
                                    className="flex-1 h-10 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                                >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    Llegó
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => updateEstado('en_proceso')}
                                    className="flex-1 h-10 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                                >
                                    <Play className="w-3.5 h-3.5" />
                                    Atender
                                </button>
                            </>
                        )}

                        {cita.estado === 'en_espera' && (
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => updateEstado('en_proceso')}
                                className="flex-1 h-10 rounded-xl bg-emerald-500 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                            >
                                <Play className="w-3.5 h-3.5" />
                                Iniciar Corte
                            </button>
                        )}

                        {cita.estado === 'en_proceso' && (
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => updateEstado('por_cobrar')}
                                className="flex-1 h-10 rounded-xl bg-emerald-500 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                            >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Terminar Corte
                            </button>
                        )}

                        {cita.estado === 'por_cobrar' && (
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => onCheckout(cita)}
                                className="flex-1 h-10 rounded-xl bg-blue-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                            >
                                <CreditCard className="w-3.5 h-3.5" />
                                Cobrar ${cita.servicio_precio ?? 0}
                            </button>
                        )}
                    </div>
                )}
            </article>

            {/* Secondary Actions & Details Sheet */}
            <Dialog open={showActions} onOpenChange={setShowActions}>
                <DialogContent className="bg-background border-border rounded-3xl w-[92vw] max-w-sm p-5">
                    <DialogHeader className="text-left">
                        <DialogTitle className="text-base font-black tracking-tight">
                            {cita.cliente_nombre}
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            {hora} · {cita.servicio_nombre || 'Servicio'} (${cita.servicio_precio ?? 0})
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-2.5 my-2">
                        {cita.cliente_telefono && (
                            <a
                                href={`tel:${cita.cliente_telefono}`}
                                className="flex items-center gap-2.5 p-3 rounded-xl bg-muted/60 border border-border text-xs font-semibold text-foreground hover:border-primary/40"
                            >
                                <Phone className="w-4 h-4 text-primary" />
                                <span>{cita.cliente_telefono}</span>
                            </a>
                        )}

                        {cita.notas && (
                            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-muted/40 border border-border text-xs text-muted-foreground">
                                <StickyNote className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                <span>{cita.notas}</span>
                            </div>
                        )}

                        {!isFinished && (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => updateEstado('no_show')}
                                    className="h-11 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95"
                                >
                                    <UserX className="w-4 h-4" />
                                    No Show
                                </button>
                                <button
                                    type="button"
                                    disabled={loading}
                                    onClick={() => updateEstado('cancelada')}
                                    className="h-11 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95"
                                >
                                    <XCircle className="w-4 h-4" />
                                    Cancelar
                                </button>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    )
}
