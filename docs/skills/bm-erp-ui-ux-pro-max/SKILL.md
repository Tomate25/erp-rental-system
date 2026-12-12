---
name: bm-erp-ui-ux-pro-max
description: Enterprise B2B UI/UX design system skill for BM Construcciones ERP, fusing Anthropic frontend-design + nextlevelbuilder/ui-ux-pro-max-skill B2B ERP rules with BM Construcciones brand tokens.
---

# BM Construcciones ERP — UI/UX Pro Max Design Skill

Basada en la combinación de **Anthropic `frontend-design`** (intención compositiva, tipografía disciplinada, cero "AI slop") y **`nextlevelbuilder/ui-ux-pro-max-skill`** (alta densidad B2B ERP, escaneabilidad sin fatiga, alineación tabular y arquitectura basada en bordes), estrictamente calibrada a la identidad visual de **BM Construcciones S.A.**

## 1. Paleta Oficial (Respetar 100% sin inventar colores)
- **Primario Corporativo (BM Navy):** `#1D2B4E` (hover `#14203C`, active `#0F182E`)
- **Acento Corporativo (BM Gold):** `#FDC62B` (hover `#EAB308`, foco `ring-[#FDC62B]/35`, selección `#FEF0C7`)
- **Secundario (BM Steel):** `#4A5568`
- **Canvas de App:** `#F4F6F9`
- **Superficie de Tarjetas / Tablas:** `#FFFFFF`
- **Superficie Sutil / Encabezados de Tabla:** `#F8FAFC` / `#EEF2F8`
- **Bordes Nítidos:** `#DCE2EC` y `#E5E8EE` (arquitectura *border-driven*, sombras mínimas `shadow-2xs` o `shadow-xs`)
- **Texto Principal:** `#1D2B4E` (o `#1B1D22` en valores de datos)
- **Texto Secundario / Metadata:** `#686B76` (cumple contraste WCAG AA >= 4.5:1)
- **Semánticos (solo para estados):**
  - Activo / Ahorro / Disponible: `emerald-700` / `emerald-50` / `emerald-200`
  - Pendiente / Alerta / Sin tarifa / Stock bajo: `amber-700` / `amber-50` / `amber-200`
  - Error / Vencido / Sin stock / Eliminar: `red-700` / `red-50` / `red-200`

## 2. Reglas de Layout y Espacio (Cero desperdicio centrado)
- **Ancho completo real:** Usar `w-full space-y-4` en páginas de módulo ERP. **NUNCA** envolver páginas maestras de gestión en `max-w-7xl mx-auto` con márgenes vacíos a los lados.
- **Header compacto y alineado a la izquierda:** Título + subtítulo de una línea a la izquierda, acciones principales a la derecha usando `.btn-precision-primary` / `.btn-precision-outline`.
- **KPIs compactos (anti-oversized):**
  - Barra horizontal en `grid-cols-2 lg:grid-cols-4 gap-3`
  - Padding ajustado: `px-4 py-3`, `rounded-xl`, `border border-[#DCE2EC] bg-white`
  - Etiqueta superior: `text-[11px] font-semibold uppercase tracking-wider text-[#686B76]`
  - Valor principal: `text-lg sm:text-xl font-bold tracking-tight text-[#1D2B4E] tabular-nums` (nunca `text-3xl font-black` desproporcionado)
  - Contexto breve en una sola línea: `text-[11px] text-[#686B76]`

## 3. Disciplina Tipográfica (Cero abuso de `font-black`)
- Fuente del sistema: `Inter` (`font-sans antialiased`).
- **Tabular Numbers obligatorios (`tabular-nums`)** en todos los precios, porcentajes, cantidades y contadores.
- **Moneda oficial obligatoria:** **`C$`** (Córdobas nicaragüenses, ej. `C$ 1,200.00`), jamás `$`.
- Escala controlada:
  - Título de página: `text-lg font-bold tracking-tight text-[#1D2B4E]`
  - Título de sección / modal: `text-sm font-semibold text-[#1D2B4E]`
  - Datos de tabla: `text-xs font-normal text-[#1D2B4E]` (solo el nombre principal usa `font-semibold`)
  - Encabezados de tabla / etiquetas: `text-[11px] font-semibold uppercase tracking-wider text-[#686B76]`
  - Códigos: `font-mono text-[11px] font-semibold`
- **Prohibido:** `font-black` en párrafos, badges o etiquetas secundarias; emojis literales (`🟢`, `🔴`) dentro de badges corporativos (usar puntos CSS `w-1.5 h-1.5 rounded-full` o iconos Lucide); `window.alert` / `window.confirm` nativos.

## 4. Tablas y Modales de Alta Densidad
- Encabezados `bg-[#F8FAFC] border-b border-[#E5E8EE] py-2.5 px-4`.
- Filas `py-2.5 px-4 hover:bg-[#F8FAFC] transition-colors`, texto a la izquierda, estados centrados, montos y acciones alineados a la derecha.
- Acciones con iconos discretos, `title` descriptivo y confirmación inline no intrusiva cuando se elimina/desactiva.
- Modales con header limpio (`bg-[#F8FAFC] border-b border-[#E5E8EE]`), jerarquía por secciones separadas con bordes finos, y footer fijo con acciones claras (`Cancelar` outline + CTA primario BM Navy).
