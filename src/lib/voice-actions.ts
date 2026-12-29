import type { Barbero, CitaDesdeVista, EstadoCita, OrigenCita, Servicio } from '@/lib/types'
import { formato12h, getHermosilloDateStr, getHermosilloMins } from '@/lib/utils'
import { cambiarEstadoCita } from '@/lib/citas-actions'

export type VoiceActionKind =
    | 'query_agenda'
    | 'query_caja'
    | 'create_cita'
    | 'update_estado'
    | 'checkout_cita'
    | 'navigate'

export interface VoiceActionContext {
    barbero: Barbero
    citas: CitaDesdeVista[]
    servicios: Servicio[]
    fechaActual: string
    onRefresh: () => void
    onOpenCheckout: (cita: CitaDesdeVista) => void
    onOpenNewCita: () => void
    onSwitchSection?: (section: 'agenda' | 'caja' | 'finanzas') => void
}

export interface VoiceActionResult {
    ok: boolean
    message: string
    spokenText?: string
}

export interface ParsedVoiceIntent {
    actionId: string
    kind: VoiceActionKind
    title: string
    summary: string
    requiresConfirmation: boolean
    previewDetails?: string[]
    execute: (ctx: VoiceActionContext) => Promise<VoiceActionResult>
}

export interface VoiceActionDefinition {
    id: string
    name: string
    description: string
    examples: string[]
    match: (normalizedText: string, rawText: string, ctx: VoiceActionContext) => ParsedVoiceIntent | null
}

// ============================================================================
// Custom User-Defined Voice Actions (persisted in localStorage)
// ============================================================================

export type CustomVoiceTemplate = 'crear_cita' | 'cambiar_estado' | 'abrir_vista'

export interface CustomVoiceAction {
    id: string
    phrase: string
    label: string
    template: CustomVoiceTemplate
    servicioId?: string
    estadoDestino?: EstadoCita
    vistaDestino?: 'agenda' | 'caja' | 'nueva_cita'
}

const CUSTOM_ACTIONS_KEY = 'cholo_custom_voice_actions_v1'

export function loadCustomVoiceActions(): CustomVoiceAction[] {
    if (typeof window === 'undefined') return []
    try {
        const raw = localStorage.getItem(CUSTOM_ACTIONS_KEY)
        if (!raw) return []
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

export function saveCustomVoiceActions(actions: CustomVoiceAction[]): void {
    if (typeof window === 'undefined') return
    localStorage.setItem(CUSTOM_ACTIONS_KEY, JSON.stringify(actions))
}

// ============================================================================
// Text Normalization & Spanish Entity Extractors
// ============================================================================

export function normalizeSpanish(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[¿?¡!.,;]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

function capitalizeName(name: string): string {
    return name
        .split(' ')
        .filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ')
}

function minsTo24h(totalMins: number): string {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMins))
    const h = Math.floor(clamped / 60)
    const m = clamped % 60
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function extractTimeAndDate(norm: string, defaultFecha: string): { fecha: string; hora24: string; labelFecha: string } {
    const hoyStr = getHermosilloDateStr(new Date())
    let fecha = defaultFecha || hoyStr
    let labelFecha = fecha === hoyStr ? 'Hoy' : fecha

    if (/\bmanana\b/.test(norm)) {
        const d = new Date(`${hoyStr}T12:00:00-07:00`)
        d.setDate(d.getDate() + 1)
        fecha = getHermosilloDateStr(d)
        labelFecha = 'Mañana'
    } else if (/\bhoy\b/.test(norm)) {
        fecha = hoyStr
        labelFecha = 'Hoy'
    }

    if (/\bahora\b|\ben este momento\b|\bya\b/.test(norm)) {
        const nowMins = getHermosilloMins(new Date())
        return { fecha: hoyStr, hora24: minsTo24h(nowMins), labelFecha: 'Hoy' }
    }

    // Match patterns like "a las 5", "a las 17:30", "a las 4 30 de la tarde", "5:30 pm"
    const timeMatch = norm.match(/(?:a las |las |hora )?(\d{1,2})(?::(\d{2})|\s+(\d{2}))?(?:\s*(am|pm|de la manana|de la tarde|de la noche))?/)
    if (timeMatch && (norm.includes('las ') || timeMatch[2] || timeMatch[4] || /\b\d{1,2}\s*(?:am|pm)\b/.test(norm))) {
        let hour = parseInt(timeMatch[1], 10)
        const mins = parseInt(timeMatch[2] || timeMatch[3] || '0', 10)
        const suffix = timeMatch[4] || ''

        if ((suffix.includes('tarde') || suffix.includes('noche') || suffix === 'pm') && hour < 12) {
            hour += 12
        } else if ((suffix.includes('manana') || suffix === 'am') && hour === 12) {
            hour = 0
        } else if (!suffix && hour >= 1 && hour <= 8) {
            // Barbershop context: "a las 5" almost always means 5:00 PM
            hour += 12
        }

        if (hour >= 0 && hour <= 23 && mins >= 0 && mins <= 59) {
            return { fecha, hora24: `${String(hour).padStart(2, '0')}:${String(mins).padStart(2, '0')}`, labelFecha }
        }
    }

    const fallbackMins = Math.ceil(getHermosilloMins(new Date()) / 15) * 15
    return { fecha, hora24: minsTo24h(Math.min(Math.max(fallbackMins, 9 * 60), 21 * 60)), labelFecha }
}

function matchServicio(norm: string, servicios: Servicio[]): Servicio | undefined {
    if (!servicios.length) return undefined
    let best: { svc: Servicio; score: number } | null = null
    for (const svc of servicios) {
        const svcNorm = normalizeSpanish(svc.nombre)
        if (norm.includes(svcNorm)) {
            return svc
        }
        const tokens = svcNorm.split(' ').filter(t => t.length > 2)
        const hits = tokens.filter(t => norm.includes(t)).length
        if (hits > 0 && (!best || hits > best.score)) {
            best = { svc, score: hits }
        }
    }
    return best?.svc || servicios[0]
}

function findCitaByClientHint(citas: CitaDesdeVista[], hint: string, allowedEstados?: EstadoCita[]): CitaDesdeVista | undefined {
    const pool = allowedEstados ? citas.filter(c => allowedEstados.includes(c.estado)) : citas
    if (!pool.length) return undefined

    const cleanHint = normalizeSpanish(hint)
    if (cleanHint) {
        const match = pool.find(c => {
            const cName = normalizeSpanish(c.cliente_nombre)
            return cName.includes(cleanHint) || cleanHint.includes(cName.split(' ')[0])
        })
        if (match) return match
    }
    return pool[0]
}

function extractClientNameForBooking(rawText: string): string {
    const norm = normalizeSpanish(rawText)
    // Try capturing after "a <name>" or "para <name>" or "cliente <name>"
    const match = norm.match(/(?:agendar|anotar|crear cita|nueva cita|cita|walkin|walk in|registrar)\s+(?:a|para|cliente)?\s*([a-zñáéíóú\s]{2,35})/)
    if (!match) return ''
    let candidate = match[1]
    // Strip trailing time/service/date keywords
    candidate = candidate
        .split(/\b(?:para|con|por|a las|las|hoy|manana|ahora|de|en|whatsapp|telefono|walkin)\b/)[0]
        .trim()
    return candidate ? capitalizeName(candidate) : ''
}

async function submitQuickCita(params: {
    execCtx: VoiceActionContext
    servicio?: Servicio
    clienteNombre: string
    fecha: string
    hora24: string
    origen: OrigenCita
}): Promise<VoiceActionResult> {
    const { execCtx, servicio, clienteNombre, fecha, hora24, origen } = params
    const dur = servicio?.duracion_minutos || 30
    const inicioISO = `${fecha}T${hora24}:00-07:00`
    const endD = new Date(new Date(inicioISO).getTime() + dur * 60000)
    const endDateStr = getHermosilloDateStr(endD)
    const endTimeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Hermosillo',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    }).format(endD)

    const res = await fetch('/api/citas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            sucursal_id: execCtx.barbero.sucursal_id || undefined,
            barbero_id: execCtx.barbero.id,
            servicio_id: servicio?.id || null,
            cliente_nombre: clienteNombre,
            cliente_telefono: '',
            timestamp_inicio: inicioISO,
            timestamp_fin: `${endDateStr}T${endTimeStr}-07:00`,
            origen,
        }),
    })

    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
        throw new Error(body.message || 'No se pudo crear la cita')
    }
    execCtx.onRefresh()
    const msg = `Cita creada para ${clienteNombre} a las ${formato12h(hora24)}.`
    return { ok: true, message: msg, spokenText: msg }
}

// ============================================================================
// Built-in Extensible Action Registry
// ============================================================================

const BUILTIN_VOICE_ACTIONS: VoiceActionDefinition[] = [
    {
        id: 'query_caja',
        name: 'Consultar Caja / Resumen',
        description: 'Dice cuánto llevas cobrado hoy, tu comisión y cortes terminados.',
        examples: ['¿Cuánto llevo hoy?', 'Resumen de caja', '¿Cuántos cortes llevo?'],
        match: (norm) => {
            if (!/\b(cuanto llevo|caja|ingresos|ganado|resumen|cortes llevo|cortes de hoy|ventas)\b/.test(norm)) {
                return null
            }
            return {
                actionId: 'query_caja',
                kind: 'query_caja',
                title: 'Consultar Caja del Día',
                summary: 'Mostrar ingresos, comisión y cortes completados',
                requiresConfirmation: false,
                execute: async (ctx) => {
                    const finalizadas = ctx.citas.filter(c => c.estado === 'finalizada')
                    const total = finalizadas.reduce((acc, c) => acc + (c.monto_pagado ?? c.servicio_precio ?? 0), 0)
                    const pct = ctx.barbero.comision_porcentaje ?? 50
                    const comision = Math.round(total * (pct / 100))
                    ctx.onSwitchSection?.('caja')
                    const msg = `Llevas ${finalizadas.length} ${finalizadas.length === 1 ? 'corte' : 'cortes'} por $${total.toLocaleString('es-MX')} (tu comisión: $${comision.toLocaleString('es-MX')}).`
                    return { ok: true, message: msg, spokenText: msg }
                },
            }
        },
    },
    {
        id: 'query_agenda',
        name: 'Consultar Próxima Cita / Agenda',
        description: 'Informa qué cliente sigue, quién está en silla y cuántas citas quedan.',
        examples: ['¿Qué sigue?', '¿Quién es el siguiente?', '¿Qué citas tengo hoy?'],
        match: (norm) => {
            if (!/\b(que sigue|siguiente|proxima cita|citas tengo|agenda|cuantas citas|quien sigue|pendientes)\b/.test(norm)) {
                return null
            }
            return {
                actionId: 'query_agenda',
                kind: 'query_agenda',
                title: 'Consultar Agenda',
                summary: 'Revisar silla activa y próximas citas',
                requiresConfirmation: false,
                execute: async (ctx) => {
                    ctx.onSwitchSection?.('agenda')
                    const activa = ctx.citas.find(c => c.estado === 'en_proceso' || c.estado === 'por_cobrar')
                    const proximas = ctx.citas.filter(c => c.estado === 'en_espera' || c.estado === 'confirmada')
                    const partes: string[] = []
                    if (activa) {
                        partes.push(
                            activa.estado === 'en_proceso'
                                ? `En silla: ${activa.cliente_nombre} (${activa.servicio_nombre}).`
                                : `Por cobrar: ${activa.cliente_nombre} ($${activa.servicio_precio ?? 0}).`
                        )
                    }
                    if (proximas.length > 0) {
                        const next = proximas[0]
                        const hora = next.hora_cita_local ? formato12h(next.hora_cita_local.slice(0, 5)) : ''
                        partes.push(`Sigue ${next.cliente_nombre} a las ${hora} (${proximas.length} pendientes).`)
                    } else if (!activa) {
                        partes.push('No tienes citas pendientes para este día.')
                    }
                    const msg = partes.join(' ')
                    return { ok: true, message: msg, spokenText: msg }
                },
            }
        },
    },
    {
        id: 'checkout_cita',
        name: 'Cobrar Cita',
        description: 'Cobra la cita por cobrar (o abre el modal de cobro).',
        examples: ['Cobrar 250 en efectivo', 'Cobrar por transferencia', 'Cobrar cita'],
        match: (norm, _raw, ctx) => {
            if (!/\b(cobrar|liquidar|cerrar cuenta|pagar)\b/.test(norm)) return null

            const target =
                ctx.citas.find(c => c.estado === 'por_cobrar') ||
                ctx.citas.find(c => c.estado === 'en_proceso')

            const amountMatch = norm.match(/\b(\d{2,5})\b/)
            const explicitAmount = amountMatch ? Number(amountMatch[1]) : null
            const metodo: 'efectivo' | 'transferencia' | null =
                /\btransferencia|tarjeta\b/.test(norm)
                    ? 'transferencia'
                    : /\befectivo|cash\b/.test(norm)
                    ? 'efectivo'
                    : null

            const finalAmount = explicitAmount ?? target?.servicio_precio ?? 0

            return {
                actionId: 'checkout_cita',
                kind: 'checkout_cita',
                title: target ? `Cobrar a ${target.cliente_nombre}` : 'Cobrar Cita',
                summary: target
                    ? explicitAmount && metodo
                        ? `Liquidar $${finalAmount} en ${metodo}`
                        : `Abrir cobro para ${target.cliente_nombre} ($${finalAmount})`
                    : 'No se encontró ninguna cita por cobrar o en proceso',
                requiresConfirmation: !!(target && explicitAmount && metodo),
                previewDetails: target
                    ? [
                          `Cliente: ${target.cliente_nombre}`,
                          `Monto: $${finalAmount}`,
                          `Método: ${metodo || 'Seleccionar en pantalla'}`,
                      ]
                    : undefined,
                execute: async (execCtx) => {
                    if (!target) {
                        return { ok: false, message: 'No hay ninguna cita pendiente de cobro.' }
                    }
                    if (explicitAmount && metodo) {
                        const res = await fetch(`/api/citas/${target.id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                estado: 'finalizada' as EstadoCita,
                                monto_pagado: finalAmount,
                                metodo_pago: metodo,
                            }),
                        })
                        if (!res.ok) {
                            const body = await res.json().catch(() => ({}))
                            throw new Error(body.message || 'No se pudo procesar el cobro')
                        }
                        execCtx.onRefresh()
                        const msg = `Cobrado $${finalAmount} (${metodo}) a ${target.cliente_nombre}.`
                        return { ok: true, message: msg, spokenText: msg }
                    }

                    execCtx.onOpenCheckout(target)
                    return { ok: true, message: `Abriendo cobro para ${target.cliente_nombre}.` }
                },
            }
        },
    },
    {
        id: 'update_estado',
        name: 'Cambiar Estado de Silla / Cita',
        description: 'Inicia corte, termina corte, marca llegada, no-show o cancelación.',
        examples: ['Terminar corte', 'Iniciar corte de Juan', 'Llegó Carlos', 'No show Pedro'],
        match: (norm, _raw, ctx) => {
            let nuevoEstado: EstadoCita | null = null
            let hint = ''

            if (/\b(terminar corte|finalizar corte|corte terminado|acabe|listo para cobrar)\b/.test(norm)) {
                nuevoEstado = 'por_cobrar'
            } else if (/\b(iniciar corte|empezar corte|atender|pasar a silla)\b/.test(norm)) {
                nuevoEstado = 'en_proceso'
                hint = norm.replace(/.*?\b(?:iniciar corte|empezar corte|atender|pasar a silla)\s*(?:de|a)?\s*/, '')
            } else if (/\b(llego|en espera|en sucursal|ya llego)\b/.test(norm)) {
                nuevoEstado = 'en_espera'
                hint = norm.replace(/.*?\b(?:llego|en espera|en sucursal|ya llego)\s*(?:de|a)?\s*/, '')
            } else if (/\b(no show|no vino|falto)\b/.test(norm)) {
                nuevoEstado = 'no_show'
                hint = norm.replace(/.*?\b(?:no show|no vino|falto)\s*(?:de|a)?\s*/, '')
            } else if (/\b(cancelar cita|cancela la cita|cancelar)\b/.test(norm)) {
                nuevoEstado = 'cancelada'
                hint = norm.replace(/.*?\b(?:cancelar cita|cancela la cita|cancelar)\s*(?:de|a)?\s*/, '')
            }

            if (!nuevoEstado) return null

            const allowedByTarget: Record<string, EstadoCita[]> = {
                por_cobrar: ['en_proceso'],
                en_proceso: ['en_espera', 'confirmada'],
                en_espera: ['confirmada'],
                no_show: ['confirmada', 'en_espera'],
                cancelada: ['confirmada', 'en_espera'],
            }

            const target = findCitaByClientHint(ctx.citas, hint, allowedByTarget[nuevoEstado])
            const labels: Record<string, string> = {
                por_cobrar: 'Terminar Corte (Por Cobrar)',
                en_proceso: 'Iniciar Corte',
                en_espera: 'Marcar En Sucursal',
                no_show: 'Marcar No Show',
                cancelada: 'Cancelar Cita',
            }

            return {
                actionId: 'update_estado',
                kind: 'update_estado',
                title: labels[nuevoEstado] || 'Actualizar Estado',
                summary: target
                    ? `${target.cliente_nombre} → ${labels[nuevoEstado]}`
                    : 'No se encontró una cita elegible para ese cambio',
                requiresConfirmation: true,
                previewDetails: target
                    ? [
                          `Cliente: ${target.cliente_nombre}`,
                          `Hora: ${target.hora_cita_local ? formato12h(target.hora_cita_local.slice(0, 5)) : '--'}`,
                          `Nuevo estado: ${labels[nuevoEstado]}`,
                      ]
                    : undefined,
                execute: async (execCtx) => {
                    if (!target) {
                        return { ok: false, message: 'No encontré una cita disponible para actualizar.' }
                    }
                    if (nuevoEstado === 'en_proceso' && execCtx.citas.some(c => c.estado === 'en_proceso' && c.id !== target.id)) {
                        return { ok: false, message: 'Ya hay otra cita en proceso. Termínala primero.' }
                    }
                    await cambiarEstadoCita(target, nuevoEstado!)
                    execCtx.onRefresh()
                    const msg = `${target.cliente_nombre} actualizada (${labels[nuevoEstado!]}).`
                    return { ok: true, message: msg, spokenText: msg }
                },
            }
        },
    },
    {
        id: 'create_cita',
        name: 'Crear Cita o Walk-in',
        description: 'Agenda un cliente con servicio, fecha y hora por voz.',
        examples: ['Agendar a Carlos para corte a las 5', 'Walk-in para Luis ahora'],
        match: (norm, raw, ctx) => {
            if (!/\b(agendar|anotar|nueva cita|crear cita|walkin|walk in|reservar|registrar cliente)\b/.test(norm)) {
                return null
            }

            const nombre = extractClientNameForBooking(raw)
            const servicio = matchServicio(norm, ctx.servicios)
            const { fecha, hora24, labelFecha } = extractTimeAndDate(norm, ctx.fechaActual)
            const origen: OrigenCita = /\bwhatsapp\b/.test(norm)
                ? 'whatsapp'
                : /\btelefono|llamada\b/.test(norm)
                ? 'telefono'
                : 'walkin'

            const clientLabel = nombre || 'Walk-in'

            return {
                actionId: 'create_cita',
                kind: 'create_cita',
                title: 'Crear Nueva Cita',
                summary: `${clientLabel} · ${servicio?.nombre || 'Servicio'} · ${labelFecha} ${formato12h(hora24)}`,
                requiresConfirmation: true,
                previewDetails: [
                    `Cliente: ${clientLabel}`,
                    `Servicio: ${servicio ? `${servicio.nombre} ($${servicio.precio})` : 'General'}`,
                    `Fecha y hora: ${labelFecha} a las ${formato12h(hora24)}`,
                    `Origen: ${origen}`,
                ],
                execute: async (execCtx) =>
                    submitQuickCita({
                        execCtx,
                        servicio,
                        clienteNombre: clientLabel,
                        fecha,
                        hora24,
                        origen,
                    }),
            }
        },
    },
]

const customRegistry: VoiceActionDefinition[] = []

export function registerVoiceAction(action: VoiceActionDefinition): void {
    const idx = customRegistry.findIndex(a => a.id === action.id)
    if (idx >= 0) customRegistry[idx] = action
    else customRegistry.push(action)
}

export function getRegisteredVoiceActions(): VoiceActionDefinition[] {
    return [...customRegistry, ...BUILTIN_VOICE_ACTIONS]
}

function matchUserCustomAction(
    norm: string,
    rawText: string,
    ctx: VoiceActionContext,
    customActions: CustomVoiceAction[]
): ParsedVoiceIntent | null {
    for (const custom of customActions) {
        const trigger = normalizeSpanish(custom.phrase)
        if (!trigger || !norm.includes(trigger)) continue

        if (custom.template === 'abrir_vista') {
            return {
                actionId: custom.id,
                kind: 'navigate',
                title: custom.label || custom.phrase,
                summary: `Acción personalizada → Abrir ${custom.vistaDestino || 'agenda'}`,
                requiresConfirmation: false,
                execute: async (execCtx) => {
                    if (custom.vistaDestino === 'nueva_cita') {
                        execCtx.onOpenNewCita()
                    } else if (custom.vistaDestino === 'caja') {
                        execCtx.onSwitchSection?.('caja')
                    } else {
                        execCtx.onSwitchSection?.('agenda')
                    }
                    return { ok: true, message: `Ejecutado: ${custom.label || custom.phrase}` }
                },
            }
        }

        if (custom.template === 'cambiar_estado') {
            const targetState: EstadoCita = custom.estadoDestino || 'en_proceso'
            const eligible: Record<string, EstadoCita[]> = {
                en_espera: ['confirmada'],
                en_proceso: ['en_espera', 'confirmada'],
                por_cobrar: ['en_proceso'],
                no_show: ['confirmada', 'en_espera'],
                cancelada: ['confirmada', 'en_espera'],
            }
            const cita = findCitaByClientHint(ctx.citas, '', eligible[targetState])
            return {
                actionId: custom.id,
                kind: 'update_estado',
                title: custom.label || custom.phrase,
                summary: cita ? `${cita.cliente_nombre} → ${targetState}` : 'Sin cita elegible',
                requiresConfirmation: true,
                previewDetails: cita ? [`Cliente: ${cita.cliente_nombre}`, `Nuevo estado: ${targetState}`] : undefined,
                execute: async (execCtx) => {
                    if (!cita) return { ok: false, message: 'No hay cita elegible para cambiar de estado.' }
                    await cambiarEstadoCita(cita, targetState)
                    execCtx.onRefresh()
                    return { ok: true, message: `${cita.cliente_nombre} → ${targetState}` }
                },
            }
        }

        if (custom.template === 'crear_cita') {
            const rest = norm.replace(trigger, '').trim()
            const nombre = rest ? capitalizeName(rest.split(/\b(?:a las|hoy|manana|ahora)\b/)[0].trim()) : 'Cliente Walk-in'
            const svc = ctx.servicios.find(s => String(s.id) === String(custom.servicioId)) || ctx.servicios[0]
            const { fecha, hora24, labelFecha } = extractTimeAndDate(rawText, ctx.fechaActual)
            return {
                actionId: custom.id,
                kind: 'create_cita',
                title: custom.label || custom.phrase,
                summary: `${nombre || 'Cliente Walk-in'} · ${svc?.nombre || 'Servicio'} · ${labelFecha} ${formato12h(hora24)}`,
                requiresConfirmation: true,
                previewDetails: [
                    `Cliente: ${nombre || 'Cliente Walk-in'}`,
                    `Servicio: ${svc?.nombre || 'General'}`,
                    `Horario: ${labelFecha} ${formato12h(hora24)}`,
                ],
                execute: async (execCtx) =>
                    submitQuickCita({
                        execCtx,
                        servicio: svc,
                        clienteNombre: nombre || 'Cliente Walk-in',
                        fecha,
                        hora24,
                        origen: 'walkin',
                    }),
            }
        }
    }
    return null
}

export function resolveVoiceCommand(
    rawText: string,
    ctx: VoiceActionContext,
    customActions: CustomVoiceAction[] = []
): ParsedVoiceIntent | null {
    const norm = normalizeSpanish(rawText)
    if (!norm) return null

    // 1. User-created custom voice actions take priority
    const customMatch = matchUserCustomAction(norm, rawText, ctx, customActions)
    if (customMatch) return customMatch

    // 2. Registered programmatic & built-in actions
    for (const def of getRegisteredVoiceActions()) {
        const match = def.match(norm, rawText, ctx)
        if (match) return match
    }

    return null
}
