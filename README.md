# Aim Trainer para Valorant

Entrenador de puntería en el navegador, con seguimiento de nivel y un plan diario según lo que más te falla. Sin dependencias ni compilación.

## Usarlo

Abre `index.html` en Chrome, Edge o Firefox de escritorio. También funciona tal cual en GitHub Pages (Settings, Pages, rama y carpeta raíz).

1. En **Ajustes**, pon tu sensibilidad y DPI de Valorant. Puedes pegar tu código de mira.
2. Haz la **evaluación inicial** (10 pruebas de 30 s).
3. Sigue el **plan de hoy** o elige un ejercicio suelto.

Controles: mouse para apuntar y disparar, `A`/`D` en Counter-Strafe, `R` para recargar en Recoil, `Esc` para pausar.

## Ejercicios

| Modo | Habilidad |
|---|---|
| Gridshot | Velocidad |
| Micro-Flicks | Precisión |
| Strafe Tracking | Tracking |
| Strafe Shot | Lectura del movimiento A-D |
| Spider Shot | Flicks largos |
| Counter-Strafe | Frenar antes de disparar |
| Control de Recoil | Ráfagas |
| Esquivar Flashes | Girarse a tiempo y volver |
| Colocación de Mira | Tener la mira en el ángulo antes de que salga el rival |
| Entrada a Site | Pasar de un rival a otro contra el reloj |

## Cómo mide tu nivel

- Los puntos por minuto se convierten a una escala de 0 a 100 por modo (`lo` y `hi` en `js/core.js`). Son referencias propias estimadas, **no equivalen a tu rango en Valorant**.
- El nivel actual usa tus 5 últimas partidas de cada modo. El avance lo compara con las 3 primeras, a partir de 6 partidas.
- El diagnóstico busca patrones: pasarse o quedarse corto, un lado más lento, disparar en movimiento, recoil mal compensado, flashes no esquivadas, caída de precisión al final o estancamiento.
- El plan da más peso a lo que más influye en un duelo (colocación, counter-strafe, precisión). Los pesos son criterio propio (`IMPACT`).
- La física de movimiento y el patrón de recoil imitan la sensación del juego, no copian sus valores exactos.

Los datos se guardan en `localStorage`. Usa Exportar JSON para tener una copia o pasarlos a otro equipo.

## Desarrollo

`js/core.js` (nivel, diagnóstico y plan), `js/game.js` (motor y modos), `js/ui.js` (interfaz), `js/audio.js`, `js/crosshair.js`, `js/charts.js`.

Pruebas: `node --test`
