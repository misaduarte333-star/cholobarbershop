import type { CitaDesdeVista, EstadoCita } from '@/lib/types'
import { parseLocalTimestamp } from '@/lib/utils'

/**
 * Updates a cita's estado via PATCH /api/citas/[id], computing service start/end
 * timestamps and real duration consistently across mobile components.
 */
export async function cambiarEstadoCita(cita: CitaDesdeVista, nuevoEstado: EstadoCita): Promise<void> {
    const payload: Record<string, unknown> = { estado: nuevoEstado }

    if (nuevoEstado === 'en_proceso') {
        payload.timestamp_inicio_servicio = new Date().toISOString()
    } else if (nuevoEstado === 'por_cobrar') {
        const now = new Date()
        payload.timestamp_fin_servicio = now.toISOString()
        const startRef = cita.timestamp_inicio_servicio
            ? parseLocalTimestamp(cita.timestamp_inicio_servicio)
            : parseLocalTimestamp(cita.timestamp_inicio_local)
        payload.duracion_real_minutos = Math.max(0, Math.round((now.getTime() - startRef.getTime()) / 60000))
    }

    const res = await fetch(`/api/citas/${cita.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    })

    if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.message || 'No se pudo actualizar la cita')
    }
}
