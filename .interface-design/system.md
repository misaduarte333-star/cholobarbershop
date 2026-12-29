# CholoBarber Interface Design System (Móvil)

## Direction & Feel
- **Persona & Context:** Barber standing next to the chair between cuts, operating with one hand on a phone.
- **Feel:** Focused pocket tool — dark obsidian surfaces (`--background`, `--card`) with brushed brass (`--primary`) reserved for active focus, brand identity, and primary actions.

## Depth Strategy
- **Borders-only + subtle surface elevation shifts** (`bg-background` → `bg-card/85` → `bg-muted/60`) with low-opacity `--border` lines instead of heavy drop shadows.
- Active chair states use semantic tinted surfaces (`emerald-500/10` for `en_proceso`, `blue-500/10` for `por_cobrar`).

## Spacing & Touch Targets
- **Base unit:** `4px` (`gap-2`, `gap-2.5`, `p-3.5`, `p-4`, `px-4`).
- **Minimum touch target:** `h-10`–`h-12` (`40px`–`48px`) on all primary mobile actions and form inputs.
- **Sticky header:** Single compact row (`py-2.5`), under 10% viewport height.
- **Bottom navigation:** Fixed 3-slot thumb-zone bar (`Agenda` | `Nueva` | `Caja`) with `env(safe-area-inset-bottom)` support.

## Typography
- Display headings: `font-display` bold/black with tight tracking.
- Times, durations, prices, and totals: `tabular-nums` for vertical alignment.
- Micro-labels: `10px`–`11px` uppercase with wide tracking (`tracking-wider` / `tracking-widest`).

## Key Component Patterns (`/movil`)
- **Silla Activa (`MovilSillaActiva`):** Pinned top card for `en_proceso` (live elapsed minutes + 1-tap *Terminar Corte*) and `por_cobrar` (1-tap *Cobrar*).
- **Cita Row (`MovilCitaRow`):** Chronological card with 1-tap state progression (`Llegó` → `Atender` → `Iniciar Corte` → `Terminar Corte` → `Cobrar`) and secondary action dialog (`tel:`, notes, `No Show`, `Cancelar`).
- **Quick Booking (`MovilNuevaCitaSheet`):** Streamlined walk-in/booking dialog with `ClientAutocomplete`, origin/service chips, and collision-free quick time slots.
- **Caja (`MovilResumenView`):** Daily revenue, commission split, cash vs transfer breakdown, monthly goal progress bar, and settled services list.
