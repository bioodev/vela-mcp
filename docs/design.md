---
version: alpha
name: vela-mcp
description: "Tu agente pone los datos; vela dibuja el gráfico."
colors:
  primary: "#17132B"
  secondary: "#5A4DB0"
  tertiary: "#8A5600"
  neutral: "#FCF8EE"
  flame: "#A86A00"
  muted: "#55506B"
  line: "#8A849C"
  neutral-dark: "#17132B"
  primary-on-dark: "#F5EFE0"
  tertiary-on-dark: "#F2B53C"
typography:
  headline:
    fontFamily: Noto Serif Display
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: Noto Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  code:
    fontFamily: Fira Code
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: 8px
  md: 16px
spacing:
  sm: 8px
  md: 16px
  lg: 32px
components:
  page:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.primary}"
    typography: "{typography.body}"
    padding: "{spacing.lg}"
  link:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.tertiary}"
  caption:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.muted}"
  route:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.secondary}"
  divider:
    backgroundColor: "{colors.line}"
    height: 1px
  flame:
    backgroundColor: "{colors.flame}"
    size: 16px
  card-dark:
    backgroundColor: "{colors.neutral-dark}"
    textColor: "{colors.primary-on-dark}"
    rounded: "{rounded.md}"
  accent-dark:
    backgroundColor: "{colors.neutral-dark}"
    textColor: "{colors.tertiary-on-dark}"
---

# Identidad de vela-mcp

## Overview

Servidor MCP que convierte los datos de un agente en gráficos HTML. Habla a quien construye con
agentes. Tono preciso y sobrio, sin jerga de mercado ni promesas de ganancias.

- **Frase:** vela-mcp dibuja gráficos HTML autocontenidos a partir de los datos que le pasa un agente.
- **Eslogan:** «Tu agente pone los datos; vela dibuja el gráfico.»
- **Nombre:** «vela-mcp», siempre en minúsculas. Es la vela japonesa de los gráficos.

## Colors

Noche índigo y ámbar. El ámbar es la única nota cálida; el violeta queda para lo secundario.

| Uso | Claro | Oscuro |
|---|---|---|
| Fondo | `#FCF8EE` | `#17132B` |
| Texto | `#17132B` | `#F5EFE0` |
| Acento (texto y enlaces) | `#8A5600` | `#F2B53C` |
| Vela destacada del logo | `#A86A00` | `#F2B53C` |

El verde y el rojo de las velas pertenecen a los temas de los gráficos (`vela-dark` y los demás, en
`src/themes.ts`), no a la marca. La identidad no cambia los temas del producto.

## Typography

Noto Serif Display Bold para el nombre y los títulos, Noto Sans para el texto y Fira Code para el
código. Las tres tienen licencia OFL; los subconjuntos del diagrama están en `tema/fonts/`. En el logo
las letras van convertidas a trazos.

## Layout

Cabecera centrada: tarjeta del logo, eslogan, frase, insignias y enlaces.

## Elevation & Depth

Sin sombras ni degradados.

## Shapes

Esquinas suaves: 8 px, y 16 px en la tarjeta del logo.

## Components

- `assets/logo.svg` (fondo claro), `assets/logo-dark.svg` (fondo oscuro), `assets/logo-mark.svg`
  (símbolo solo) y `assets/logo-card.svg` (con fondo propio, para el README).
- El símbolo son tres velas japonesas de un gráfico, al alza: llena, hueca y la última en ámbar.
- Iconos: [Phosphor](https://phosphoricons.com) (MIT) en interfaces nuevas. El diagrama usa los que
  trae Trama.
- Diagramas: [Trama](https://github.com/bioodev/trama) con `tema-trama.json`.

## Do's and Don'ts

- Sí: usar `logo-card.svg` cuando no se controla el fondo.
- No: recolorear las velas del logo en verde o rojo, porque se leerían como alza o baja.
- No: usar `#F2B53C` como texto sobre fondo claro (contraste insuficiente).
