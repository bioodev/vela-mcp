---
version: alpha
name: vela-mcp
description: "Tu agente pone los datos; vela dibuja el gráfico."
colors:
  primary: "#101114"
  secondary: "#52525B"
  tertiary: "#3F3F46"
  neutral: "#FAF9F5"
  candle-up: "#158257"
  candle-down: "#C62A32"
  candle-up-on-dark: "#22A06B"
  candle-down-on-dark: "#E5484D"
  muted: "#55555C"
  line: "#87878F"
  neutral-dark: "#0E0F12"
  primary-on-dark: "#F5F5F4"
  tertiary-on-dark: "#D4D4D8"
typography:
  headline:
    fontFamily: JetBrains Mono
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
  candle-up:
    backgroundColor: "{colors.candle-up}"
    size: 16px
  candle-down:
    backgroundColor: "{colors.candle-down}"
    size: 16px
  candle-up-on-dark:
    backgroundColor: "{colors.candle-up-on-dark}"
    size: 16px
  candle-down-on-dark:
    backgroundColor: "{colors.candle-down-on-dark}"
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

Verde y rojo de vela sobre negro o crema. En finanzas son alza y baja, y por eso las velas del logo se
reconocen como un gráfico; van siempre las dos juntas, para que no se lean como señal. El resto de la
marca es neutro.

| Uso | Claro | Oscuro |
|---|---|---|
| Fondo | `#FAF9F5` | `#0E0F12` |
| Texto | `#101114` | `#F5F5F4` |
| Acento (texto y enlaces) | `#3F3F46` | `#D4D4D8` |
| Vela al alza (solo logo) | `#158257` | `#22A06B` |
| Vela a la baja (solo logo) | `#C62A32` | `#E5484D` |

Quien no distingue verde de rojo ve las tres velas parecidas; el símbolo se reconoce por la forma. La
identidad no cambia los temas de los gráficos (`src/themes.ts`).

## Typography

JetBrains Mono Bold para el nombre y los títulos, Noto Sans para el texto y Fira Code para el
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
- En el logo completo, «mcp» va chico abajo a la izquierda, bajo la primera vela, y comparte la línea
  base con «vela». Las velas ocupan todo el alto. El símbolo solo no lleva texto.
- El símbolo son tres velas japonesas de un gráfico, al alza: verde, roja y verde.
- Iconos: [Phosphor](https://phosphoricons.com) (MIT) en interfaces nuevas. El diagrama usa los que
  trae Trama.
- Diagramas: [Trama](https://github.com/bioodev/trama) con `tema-trama.json`.

## Do's and Don'ts

- Sí: usar `logo-card.svg` cuando no se controla el fondo.
- No: dejar las velas de un solo color entre verde y rojo, porque se leería como alza o baja.
- No: usar el verde o el rojo de las velas en texto, botones o estados.
