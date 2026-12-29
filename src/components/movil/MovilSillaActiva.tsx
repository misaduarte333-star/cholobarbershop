'use client'

import { useState } from 'react'
import type { CitaDesdeVista } from '@/lib/types'
import { parseLocalTimestamp, formato12h } from '@/lib/utils'
import { cambiarEstadoCita } from '@/lib/citas-actions'
import { Scissors, CheckCircle2, CreditCard, Clock } from 'lucide-react'
import { toast } from 'sonner'

interface MovilSillaActivaProps {
    cita: CitaDesdeVista
    currentTime: Date
    onUpdated: () => void
    onCheckout: (cita: CitaDesdeVista) => void
}

/**
 * Signature mobile card pinned when the barber has a chair active (`en_proceso`)
 * or a completed cut awaiting settlement (`por_cobrar`).
 */
export function MovilSillaActiva({ cita, currentTime, onUpdated, onCheckout }: MovilSillaActivaProps) {
    const [loading, setLoading] = useState(false)
    const isEnProceso = cita.estado === 'en_proceso'

    const startRef = cita.timestamp_inicio_servicio
        ? parseLocalTimestamp(cita.timestamp_inicio_servicio)
        : parseLocalTimestamp(cita.timestamp_inicio_local)
    const elapsedMins = Math.max(0, Math.round((currentTime.getTime() - startRef.getTime()) / 60000))

    const horaDisplay = cita.hora_cita_local ? formato12h(cita.hora_cita_local.slice(0, 5)) : ''

    const handleFinalizarCorte = async () => {
        if (loading) return
        setLoading(true)
        try {
            await cambiarEstadoCita(cita, 'por_cobrar')
            toast.success('Corte terminado — listo para cobrar')
            onUpdated()
        } catch (err: any) {
            toast.error(err?.message || 'Error al terminar corte')
        } finally {
            setLoading(false)
        }
    }

    return (
        <section
            aria-label="Silla Activa"
            className={`rounded-2xl border p-4 transition-all ${
                isEnProceso
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : 'bg-blue-500/10 border-blue-500/35'
            }`}
        >
            <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                    <span
                        className={`w-2 h-2 rounded-full ${
                            isEnProceso ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'
                        }`}
                    />
                    <span
                        className={`text-[10px] font-black uppercase tracking-widest ${
                            isEnProceso ? 'text-emerald-500' : 'text-blue-400'
                        }`}
                    >
                        {isEnProceso ? 'En Silla Ahora' : 'Pendiente de Cobro'}
                    </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {isEnProceso ? `${elapsedMins} min` : horaDisplay}
                </span>
            </div>

            <div className="flex items-baseline justify-between gap-3 mb-3.5">
                <div className="min-w-0">
                    <h3 className="text-lg font-black tracking-tight text-foreground truncate">
                        {cita.cliente_nombre}
                    </h3>
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5 truncate">
                        <Scissors className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="truncate">{cita.servicio_nombre || 'Servicio'}</span>
                        <span>·</span>
                        <span className="tabular-nums">{cita.servicio_duracion || 30}m</span>
                    </p>
                </div>
                <div className="text-right shrink-0">
                    <span className="text-xl font-black tabular-nums text-foreground">
                        ${cita.servicio_precio ?? 0}
                    </span>
                </div>
            </div>

            {isEnProceso ? (
                <button
                    type="button"
                    disabled={loading}
                    onClick={handleFinalizarCorte}
                    className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-60 transition-all"
                >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{loading ? 'Guardando...' : 'Terminar Corte'}</span>
                </button>
            ) : (
                <button
                    type="button"
                    onClick={() => onCheckout(cita)}
                    className="w-full h-11 rounded-xl bg-blue-500 hover:bg-blue-400 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
                >
                    <CreditCard className="w-4 h-4" />
                    <span>Cobrar ${cita.servicio_precio ?? 0}</span>
                </button>
            )}
        </section>
    )
}
