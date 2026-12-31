# 0003. Licencia AGPL-3.0-or-later con licencia comercial alternativa

- **Estado:** Accepted (2026-12-31)

## Contexto

vela-mcp nació con licencia MIT. El objetivo del autor es mostrarlo como proyecto de portafolio y,
eventualmente, monetizarlo. Con MIT cualquiera puede integrarlo en un producto cerrado u ofrecerlo
como servicio alojado sin devolver nada. El repositorio aún no era público y tiene un solo autor,
así que el cambio de licencia no requiere permisos de terceros.

## Decisión

Distribuir vela-mcp bajo **GNU AGPL v3.0 o posterior** y ofrecer una **licencia comercial**
alternativa (modelo de licencia dual). Las contribuciones externas requieren aceptar una licencia
de contribución que permita al autor relicenciarlas (ver `CONTRIBUTING.md`).

## Consecuencias

- El código sigue siendo software libre (licencia aprobada por la OSI) y se puede mostrar sin
  restricciones.
- Quien lo ofrezca por red (MCP alojado, API, SaaS) debe publicar su código; quien no quiera hacerlo
  puede negociar una licencia comercial.
- Algunas empresas evitan AGPL: eso reduce la adopción corporativa gratuita, pero es justamente el
  espacio de la licencia comercial.
- Hay que mantener la atribución de TradingView Lightweight Charts (Apache-2.0) en `NOTICE` y el
  logo con enlace en los gráficos.

## Alternativas consideradas

1. **MIT / Apache-2.0:** máxima adopción, sin protección ni vía de monetización por licencia.
2. **FSL (Functional Source License):** protege contra competidores y pasa a Apache/MIT a los 2 años,
   pero no es open source según la OSI, lo que resta en un portafolio.
3. **PolyForm Noncommercial:** prohíbe todo uso comercial; demasiado restrictiva para la adopción.
