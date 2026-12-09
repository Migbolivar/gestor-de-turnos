---
name: Gestor de Turnos
description: MVP de sistema digital de gestión de turnos para atención ciudadana
colors:
  primary: "#1E293B"      # Deep slate - headers, nav core text, active states
  secondary: "#64748B"    # Muted slate - labels, borders, disabled states
  tertiary: "#059669"     # Emerald - CTA primary buttons, "llamando" states
  neutral: "#F8FAFC"      # Off-white/light background, card backgrounds
  on-primary: "#FFFFFF"   # Texto sobre primary
  on-secondary: "#1E293B" # Texto sobre secondary
  on-tertiary: "#FFFFFF"  # Texto sobre tertiary
typography:
  heading:
    fontFamily: "Inter", sans-serif
    fontSize: 2rem
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "Inter", sans-serif
    fontSize: 1rem
    lineHeight: 1.5
  small:
    fontSize: 0.875rem
    lineHeight: 1.4
  monospace:
    fontFamily: "Fira Code", "JetBrains Mono", monospace
    fontSize: 0.875rem
rounded:
  sm: 6px
  md: 12px
  lg: 20px
  pill: 100px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
motion:
  duration-fast: 150ms
  duration-normal: 250ms
  duration-slow: 350ms
  easing: cubic-bezier(0.22, 1, 0.36, 1)
  easing-standard: cubic-bezier(0.4, 0, 0.2, 1)
  reduced-motion: reduce
---

# Diseño del Sistema: Gestor de Turnos

## Principios de Diseño

1. **Inmediatez**: Las vistas abren directo al contenido. Sin "eyebrow" decorativo, sin hero banner forzado. El usuario debe poder solicitar un turno en 3 segundos.

2. **Clareza sobre decoración**: Cada elemento visual debe tener un propósito funcional (indicar estado, guiar la acción, diferenciar componentes). Sin elementos decorativos sin función.

3. **Consistencia predictiva**: Los colores, tipografía y espaciado siguen tokens definidos. Los desarrolladores no deben adivinar `font-size` o `color` — los tokens son la fuente única de verdad.

4. **Accesibilidad primero**: Contraste mínimo 4.5:1 WCAG AA. Tamaño de fuente legible. Sin dependencia del color para transmitir información crítica.

5. **Performance por defecto**: Transiciones de 150ms. Sin animaciones infinitas ni efectos que bloqueen el hilo principal.

## Paleta de Colores

| Token | Uso | Ejemplo |
|-------|-----|---------|
| `primary` | Headers, nav active, textos importantes | `#1E293B` |
| `secondary` | Labels, borders, disabled, texto secundario | `#64748B` |
| `tertiary` | CTA primary buttons, estados "llamando", highlights | `#059669` |
| `neutral` | Fondos de card, superficies blancas | `#F8FAFC` |
| `on-primary` | Texto que debe verse sobre primary | `#FFFFFF` |
| `on-secondary` | Texto sobre secondary | `#1E293B` |
| `on-tertiary` | Texto sobre tertiary | `#FFFFFF` |

## Escala Tipográfica

| Componente | Tamaño | Peso | Líder |
|------------|--------|------|-------|
| Heading (H1) | 2rem | 600 | 1.2 |
| Body prose | 1rem | 400 | 1.5 |
| Small print | 0.875rem | 400 | 1.4 |
| Monospace (code) | 0.875rem | 400 | — |

**Regla**: Máximo 2 familias de fuente (Inter + monospace). El heading está exento del límite de "3 tamaños de cuerpo" porque es un heading, no body text.

## Radio y Espaciado

- **Radius sm**: 6px — inputs, badges pequeños
- **Radius md**: 12px — cards, modals, containers principales
- **Radius lg**: 20px — pantallas públicas, áreas de hero
- **Radius pill**: 100px — pills, tags de estado

- **Spacing xs**: 4px — gaps internos muy ajustados
- **Spacing sm**: 8px — gaps de form, borders
- **Spacing md**: 16px — márgenes de sección, padding de card
- **Spacing lg**: 24px — márgenes de página, sección principal
- **Spacing xl**: 32px — espacio entre secciones mayores

## Motión y Animación

| Propósito | Duration | Easing | Cuándo usar |
|-----------|----------|--------|-------------|
| Hover button | 150ms | cubic-bezier(0.22, 1, 0.36, 1) | Interacciones básicas |
| Estado transition | 250ms | cubic-bezier(0.4, 0, 0.2, 1) | Cambios de estado visibles |
| Modal entrance | 350ms | ease-out | Entradas/salidas de diálogos |

**Regla de reduced-motion**: Si el usuario tiene `prefers-reduced-motion: reduce` en su sistema, todas las animaciones deben reducirse a cambios instantáneos (0ms) o removirse.

## Componentes del Sistema

### Badge

```css
/* Usar los tokens */
background: var(--color-tertiary);
color: var(--color-on-tertiary);
border-radius: var(--radius-sm);
font-size: 0.75rem;
font-weight: 600;
padding: 4px 8px;
```

### Button

```css
/* Botón primary */
button.primary {
  background: var(--color-tertiary);
  color: var(--color-on-tertiary);
  border-color: var(--color-tertiary);
}

/* Botón secundario */
button.secondary {
  background: transparent;
  color: var(--color-primary);
  border: 1px solid var(--color-primary);
}

/* Estados */
button:not(:disabled):hover {
  background: color-mix(in srgb, var(--color-tertiary), 20%);
}
button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
```

### Card

```css
.card {
  background: var(--color-neutral);
  border: 1px solid var(--color-secondary);
  border-radius: var(--radius-md);
  padding: var(--spacing-md);
}
```

### Form Elements

```css
input, select {
  background: #FFFFFF;
  border: 1px solid #CBD5E1;
  border-radius: var(--radius-md);
  padding: 10px 12px;
  font-size: 15px;
}
```

## Patrones a Evitar (Basado en DESIGN.md google-labs-code)

| Patrón | Por qué evitar |
|--------|---------------|
| Eyebrow/kicker arriba de headings | Rompe la inmediatez — las vistas abren al contenido |
| Button walls (múltiples primary por sección) | Overwhelming — máximo 1 primary CTA por sección |
| Tarjetas anidadas innecesarias | Aumenta el DOM innecesariamente |
| Numbering decorativo (`01`, `02`) | No añade información funcional |
| Hero banner forzado cuando la inmediatez es el objetivo | El usuario viene a hacer una tarea, no a leer marketing |

## Guía de Uso para Desarrolladores

1. **Nunca hardcodear colores** — siempre usar `var(--color-*)` desde `design.md`
2. **Nunca hardcodear `font-size`** — usar la escala tipográfica definida
3. **Usar `var(--radius-*)`** para todos los border-radius
4. **Usar `var(--spacing-*)`** para márgenes y padding
5. **Verificar contraste** — los colores fueron verificados para WCAG AA (4.5:1+)
6. **Respeta `prefers-reduced-motion`** — las animaciones deben ser opcionales
7. **Diseño responsive** — los tokens escalan, pero los layouts deben ser fluidos

## Exportar a Tailwind

Los tokens pueden exportarse a configuración Tailwind:

```json
{
  "colors": {
    "primary": "#1E293B",
    "secondary": "#64748B",
    "tertiary": "#059669",
    "neutral": "#F8FAFC",
    "on-primary": "#FFFFFF",
    "on-secondary": "#1E293B",
    "on-tertiary": "#FFFFFF"
  },
  "fontFamily": {
    "sans": "Inter, system-ui, -apple-system, sans-serif",
    "mono": "Fira Code, JetBrains Mono, monospace"
  },
  "fontSize": {
    "heading": ["2rem", { "line-height": "1.2" }],
    "body": ["1rem", { "line-height": "1.5" }],
    "small": ["0.875rem", { "line-height": "1.4" }]
  },
  "borderRadius": {
    "sm": "6px",
    "md": "12px",
    "lg": "20px",
    "pill": "100px"
  },
  "spacing": {
    "xs": "4px",
    "sm": "8px",
    "md": "16px",
    "lg": "24px",
    "xl": "32px"
  },
  "transitionDuration": {
    "fast": "150ms",
    "normal": "250ms",
    "slow": "350ms"
  },
  "transitionTimingFunction": "cubic-bezier(0.22, 1, 0.36, 1)"
}
```