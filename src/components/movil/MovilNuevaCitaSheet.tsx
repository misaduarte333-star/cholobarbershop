'use client'

import { useState, useMemo, useEffect } from 'react'
import type { Servicio, CitaDesdeVista, OrigenCita } from '@/lib/types'
import {
    getHermosilloDateStr,
    getHermosilloMins,
    formato12h,
    getMinsFromHermosilloString,
} from '@/lib/utils'
import { ClientAutocomplete } from '@/components/ClientAutocomplete'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog'
import { Store, MessageCircle, Phone, Clock, Check, X } from 'lucide-react'
import { toast } from 'sonner'

interface MovilNuevaCitaSheetProps {
    isOpen: boolean
    onClose: () => void
    barberoId: string
    sucursalId: string
    servicios: Servicio[]
    citasHoy: CitaDesdeVista[]
    defaultFecha: string
    onCitaCreada: () => void
}

function minsTo24h(mins: number): string {
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function MovilNuevaCitaSheet({
    isOpen,
    onClose,
    barberoId,
    sucursalId,
    servicios,
    citasHoy,
    defaultFecha,
    onCitaCreada,
}: MovilNuevaCitaSheetProps) {
    const hoyStr = useMemo(() => getHermosilloDateStr(new Date()), [])
    const mananaStr = useMemo(() => {
        const d = new Date(`${hoyStr}T12:00:00-07:00`)
        d.setDate(d.getDate() + 1)
        return getHermosilloDateStr(d)
    }, [hoyStr])

    const [nombre, setNombre] = useState('')
    const [clienteId, setClienteId] = useState<string | null>(null)
    const [telefono, setTelefono] = useState('')
    const [origen, setOrigen] = useState<OrigenCita>('walkin')
    const [servicioId, setServicioId] = useState('')
    const [fecha, setFecha] = useState(defaultFecha || hoyStr)
    const [hora24, setHora24] = useState('')
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        if (isOpen) {
            setNombre('')
            setClienteId(null)
            setTelefono('')
            setOrigen('walkin')
            setFecha(defaultFecha || hoyStr)
            setServicioId(servicios[0]?.id ? String(servicios[0].id) : '')
            // Default to rounded current Hermosillo time if today, else 10:00
            const nowMins = getHermosilloMins(new Date())
            const rounded = Math.ceil(nowMins / 15) * 15
            setHora24(minsTo24h(Math.min(Math.max(rounded, 9 * 60), 21 * 60)))
        }
    }, [isOpen, defaultFecha, hoyStr, servicios])

    const selectedService = useMemo(
        () => servicios.find(s => String(s.id) === String(servicioId)) || servicios[0],
        [servicios, servicioId]
    )

    // Suggest quick available 30-min slots for Today
    const quickSlots = useMemo(() => {
        const dur = selectedService?.duracion_minutos || 30
        const occupied = (fecha === defaultFecha ? citasHoy : [])
            .filter(c => c.estado !== 'cancelada' && c.estado !== 'no_show')
            .map(c => ({
                start: getMinsFromHermosilloString(c.timestamp_inicio_local),
                end: getMinsFromHermosilloString(c.timestamp_fin_local),
            }))

        const nowMins = fecha === hoyStr ? getHermosilloMins(new Date()) : 9 * 60
        const startMin = Math.max(9 * 60, Math.floor(nowMins / 30) * 30)
        const slots: string[] = []

        for (let m = startMin; m <= 20 * 60 + 30 && slots.length < 8; m += 30) {
            const overlaps = occupied.some(o => m < o.end && m + dur > o.start)
            if (!overlaps) slots.push(minsTo24h(m))
        }
        return slots
    }, [citasHoy, defaultFecha, fecha, hoyStr, selectedService?.duracion_minutos])

    const setAhora = () => {
        setFecha(hoyStr)
        const nowMins = getHermosilloMins(new Date())
        setHora24(minsTo24h(nowMins))
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (saving) return

        if (!nombre.trim()) {
            toast.error('Ingresa el nombre del cliente')
            return
        }
        if (!hora24) {
            toast.error('Selecciona una hora')
            return
        }

        setSaving(true)
        try {
            const dur = selectedService?.duracion_minutos || 30
            const inicioISO = `${fecha}T${hora24}:00-07:00`
            const startD = new Date(inicioISO)
            const endD = new Date(startD.getTime() + dur * 60000)

            const endDateStr = getHermosilloDateStr(endD)
            const endTimeStr = new Intl.DateTimeFormat('en-GB', {
                timeZone: 'America/Hermosillo',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
            }).format(endD)
            const finISO = `${endDateStr}T${endTimeStr}-07:00`

            const res = await fetch('/api/citas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sucursal_id: sucursalId || undefined,
                    barbero_id: barberoId,
                    servicio_id: selectedService?.id || null,
                    cliente_id: clienteId,
                    cliente_nombre: nombre.trim(),
                    cliente_telefono: telefono.trim(),
                    timestamp_inicio: inicioISO,
                    timestamp_fin: finISO,
                    origen,
                }),
            })

            const body = await res.json().catch(() => ({}))
            if (!res.ok) {
                throw new Error(body.message || 'No se pudo crear la cita')
            }

            toast.success('Cita registrada')
            onCitaCreada()
            onClose()
        } catch (err: any) {
            toast.error(err?.message || 'Error al registrar la cita')
        } finally {
            setSaving(false)
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent
                showCloseButton={false}
                className="bg-background border-border text-foreground rounded-3xl w-[95vw] max-w-md max-h-[90dvh] p-0 overflow-hidden flex flex-col"
            >
                <DialogHeader className="px-5 py-4 border-b border-border flex flex-row items-center justify-between shrink-0">
                    <div>
                        <DialogTitle className="text-base font-black uppercase tracking-tight">
                            Nueva Cita Rápida
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            Walk-in o reserva directa
                        </DialogDescription>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar"
                        className="w-9 h-9 rounded-xl bg-muted border border-border flex items-center justify-center text-muted-foreground hover:text-foreground"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
                    {/* Cliente */}
                    <div className="space-y-2">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                            Cliente
                        </label>
                        <ClientAutocomplete
                            value={nombre}
                            onChange={(val) => {
                                setNombre(val)
                                if (clienteId) setClienteId(null)
                            }}
                            onSelect={(c) => {
                                setNombre(c.nombre)
                                setClienteId(c.id)
                                if (c.telefono) setTelefono(c.telefono)
                            }}
                            placeholder="Nombre del cliente"
                        />
                        <div className="relative flex items-center">
                            <Phone className="w-4 h-4 text-muted-foreground absolute left-3.5 pointer-events-none" />
                            <input
                                type="tel"
                                inputMode="tel"
                                value={telefono}
                                onChange={(e) => setTelefono(e.target.value)}
                                placeholder="Teléfono (opcional)"
                                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-muted/50 border border-border text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary"
                            />
                        </div>
                    </div>

                    {/* Origen */}
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                            Origen
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                { id: 'walkin' as const, label: 'Walk-in', icon: Store },
                                { id: 'whatsapp' as const, label: 'WhatsApp', icon: MessageCircle },
                                { id: 'telefono' as const, label: 'Teléfono', icon: Phone },
                            ].map(({ id, label, icon: Icon }) => {
                                const active = origen === id
                                return (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => setOrigen(id)}
                                        className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                                            active
                                                ? 'bg-primary/15 border-primary/40 text-primary'
                                                : 'bg-muted/40 border-border text-muted-foreground'
                                        }`}
                                    >
                                        <Icon className="w-3.5 h-3.5" />
                                        {label}
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* Servicio */}
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                            Servicio
                        </label>
                        {servicios.length === 0 ? (
                            <p className="text-xs text-muted-foreground p-3 rounded-xl border border-border bg-muted/30">
                                Sin servicios activos cargados (se registrará sin servicio específico).
                            </p>
                        ) : (
                            <div className="grid grid-cols-2 gap-2">
                                {servicios.map((s) => {
                                    const active = String(s.id) === String(selectedService?.id)
                                    return (
                                        <button
                                            key={s.id}
                                            type="button"
                                            onClick={() => setServicioId(String(s.id))}
                                            className={`p-2.5 rounded-xl border text-left transition-all ${
                                                active
                                                    ? 'bg-primary/15 border-primary/45 text-foreground'
                                                    : 'bg-muted/40 border-border text-muted-foreground'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-1">
                                                <span className="text-xs font-bold truncate">{s.nombre}</span>
                                                {active && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                                            </div>
                                            <p className="text-[11px] tabular-nums mt-0.5 text-primary font-bold">
                                                ${s.precio} · {s.duracion_minutos}m
                                            </p>
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    {/* Fecha y Hora */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                Fecha y Hora
                            </label>
                            <button
                                type="button"
                                onClick={setAhora}
                                className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                            >
                                <Clock className="w-3 h-3" />
                                Usar hora actual
                            </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                            <button
                                type="button"
                                onClick={() => setFecha(hoyStr)}
                                className={`h-10 rounded-xl border text-xs font-bold ${
                                    fecha === hoyStr
                                        ? 'bg-primary/15 border-primary/40 text-primary'
                                        : 'bg-muted/40 border-border text-muted-foreground'
                                }`}
                            >
                                Hoy
                            </button>
                            <button
                                type="button"
                                onClick={() => setFecha(mananaStr)}
                                className={`h-10 rounded-xl border text-xs font-bold ${
                                    fecha === mananaStr
                                        ? 'bg-primary/15 border-primary/40 text-primary'
                                        : 'bg-muted/40 border-border text-muted-foreground'
                                }`}
                            >
                                Mañana
                            </button>
                            <input
                                type="time"
                                value={hora24}
                                onChange={(e) => setHora24(e.target.value)}
                                className="h-10 px-2 rounded-xl bg-muted/60 border border-border text-xs font-bold tabular-nums text-foreground text-center focus:outline-none focus:border-primary"
                            />
                        </div>

                        {quickSlots.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                                {quickSlots.map((slot) => (
                                    <button
                                        key={slot}
                                        type="button"
                                        onClick={() => setHora24(slot)}
                                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold tabular-nums transition-all ${
                                            hora24 === slot
                                                ? 'bg-primary text-primary-foreground border-primary'
                                                : 'bg-muted/40 border-border text-muted-foreground'
                                        }`}
                                    >
                                        {formato12h(slot)}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full h-12 rounded-xl bg-gradient-gold text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-60 transition-all"
                    >
                        {saving ? 'Guardando...' : 'Confirmar Cita'}
                    </button>
                </form>
            </DialogContent>
        </Dialog>
    )
}
