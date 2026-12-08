# Gargantua

Un agujero negro estilo *Interstellar* para el hero de un portafolio. WebGL2 puro,
sin dependencias, un solo archivo de 40 KB.

No es un truco de sprites ni un video: cada pixel dispara un fotón hacia atrás en el
tiempo y se integra su trayectoria real con Runge–Kutta de 4º orden sobre la ecuación
de geodésicas nulas en la métrica de Schwarzschild,

```
d²u/dφ² = -u + 1.5 · r_s · u²        con u = 1/r
```

Por eso sale el look de la película sin trucarlo:

- La cara oculta del disco aparece **arqueada por arriba y por debajo** del horizonte,
  porque la luz literalmente rodea el agujero antes de llegar a la cámara.
- El **anillo de fotones** (esa línea fina y brillante que abraza la sombra) sale gratis:
  son rayos que dan una o más vueltas completas y cruzan el disco varias veces.
- Las estrellas del fondo se **deforman en arcos** al pasar cerca de la sombra.
- El disco tiene **brillo simétrico**, igual que en la película. En la realidad el lado
  que se acerca debería verse mucho más brillante por efecto Doppler, pero se quitó a
  propósito porque distraía en pantalla. Se recupera con `doppler: 0.35`.

## Uso

```html
<div id="bh" style="position:absolute; inset:0"></div>

<script src="gargantua.js"></script>
<script>
  var bh = Gargantua.create(document.getElementById('bh'));
</script>
```

El contenedor tiene que tener un tamaño propio (el canvas se estira al 100 %).
`index.html` trae un hero completo listo para copiar. Ábrelo directo con doble clic,
no necesita servidor.

`stars.png` es una textura de 512×512 (8,7 KB) que repite sin costura, usada como fondo
de la sección de abajo en dos escalas para dar profundidad. La usa solo `index.html`;
el hero no la necesita porque genera sus estrellas en el shader.

Con opciones:

```js
var bh = Gargantua.create(document.getElementById('bh'), {
  distance:    26,
  inclination: 0.12,   // radianes sobre el plano del disco
  diskOut:     13.0,
  doppler:     0.0,
  bloom:       0.85
});
```

## Opciones

| Opción | Def. | Qué hace |
|---|---|---|
| `distance` | `26` | Distancia de la cámara, en radios de Schwarzschild. |
| `inclination` | `0.12` | Radianes sobre el plano del disco. Cerca de 0 = plano, como la película. |
| `azimuth` | `0` | Ángulo inicial de órbita. |
| `fov` | `46` | Campo de visión vertical, en grados. |
| `diskIn` | `3.0` | Borde interno del disco (3 r_s = ISCO de Schwarzschild). |
| `diskOut` | `13.0` | Borde externo. |
| `diskThickness` | `0.14` | Grosor del disco. Más grueso = más brillo visto de canto. |
| `spin` | `2.6` | Velocidad de rotación. El disco gira con ω ∝ r^-3/2 (kepleriano). |
| `doppler` | `0.0` | `0` = look de la película. `0.35` = asimetría Doppler realista. |
| `diskGain` | `0.42` | Brillo del disco. |
| `starGain` | `1.0` | Brillo del cielo. `0` deja el fondo negro. |
| `steps` | `260` | Pasos de integración por rayo. Es la palanca principal de coste. |
| `exposure` | `1.05` | Exposición antes del tonemap ACES. |
| `bloom` | `0.85` | Intensidad del glow. |
| `aberration` | `0.0025` | Aberración cromática radial. |
| `vignette` | `0.62` | Viñeteado. |
| `grain` | `0.010` | Grano de película (no levanta los negros). |
| `autoFrame` | `true` | Aleja la cámara en pantallas verticales para que el disco entre. |
| `frameFit` | `0.62` | Fracción del disco que debe caber a lo ancho. |
| `autoRotate` | `0.018` | Órbita automática, rad/s. `0` la desactiva. |
| `interactive` | `true` | Arrastrar para orbitar, rueda para acercar. |
| `zoom` | `true` | `false` deja la rueda y el swipe vertical para el scroll de la página (útil como fondo). |
| `shiftX` | `0` | Corre el agujero a la derecha (+) o izquierda (−), en fracción del ancho. |
| `shiftY` | `0` | Lo sube (+) o baja (−), en fracción del alto. |
| `parallax` | `true` | Parallax sutil con el mouse. |
| `pixelRatio` | `null` | `null` = automático, tope 1.75. |
| `adaptive` | `true` | Baja la resolución sola si el equipo no da los 60 fps. |
| `respectReducedMotion` | `true` | Respeta `prefers-reduced-motion`. |
| `onError` | `null` | Callback si no hay WebGL2 o falla la compilación. |

## API

```js
bh.set({ doppler: 0.35, spin: 5 });   // cambia parámetros en caliente
bh.quality('low');                    // 'low' | 'medium' | 'high' | 'ultra'
bh.stop();                            // pausa el render
bh.start();
bh.destroy();                         // libera GPU, listeners y observers
bh.canvas;                            // el <canvas>
```

`ultra` (440 pasos a 2× DPR) es para GPU de escritorio. En laptops usa `high`.

## Sandbox relativista

`physics.js` y `sandbox.js` convierten el fondo en un laboratorio: estrellas,
planetas y fotones siguen geodésicas de Schwarzschild (RK4, unidades G = c = M = 1).

- `physics.js`: física pura, sin DOM. Funciona en el navegador y en Node.
- `sandbox.js`: capa 2D sobre el render que usa la misma cámara (`bh.getCamera()`),
  maneja el puntero (arrastrar = lanzar, click = órbita circular, clic derecho = cámara)
  y entrega la telemetría (r, reloj τ/t, precesión medida, E y su deriva).

```js
var bh = Gargantua.create(el, { zoom: false });
var sb = GargantuaSandbox.create(bh, el, { onTelemetry: function (d) { /* ... */ } });
sb.setTool('photon'); sb.setSpeed(10); sb.setCompare(true); // gemelo newtoniano
```

Tests (sin dependencias):

```
node --test proyectos/gargantua/physics.test.js
```

Verifican la ISCO en 6M, la conservación de E y L, la precesión de 151.8° de
la órbita p = 12M, e = 0.5, la caída con L² < 12, el reloj √(1 − 3M/r), la
sombra en 3√3 M y la desviación de la luz 4M/b (el doble que Newton).

## Rendimiento

- Se pausa solo cuando el hero sale de pantalla (`IntersectionObserver`) o la pestaña
  pasa a segundo plano.
- Con `adaptive: true` mide el tiempo de frame y baja la resolución interna hasta 0.55×
  antes que perder fluidez. El canvas CSS no cambia de tamaño.
- Si no hay soporte para render en punto flotante, el pipeline HDR cae a 8 bits con
  codificación Reinhard en vez de reventar.
- Palanca más barata si necesitas más fps: bajar `steps` (260 → 180 casi no se nota).

## Integrarlo en el portafolio

**Como fondo de un hero.** Es lo que hace `index.html`: un contenedor en
`position:absolute; inset:0` detrás del contenido, con un degradado encima para que el
texto se lea. Ponle `pointer-events: none` a la capa de texto si quieres que el arrastre
llegue al canvas.

**En React.**

```jsx
import { useEffect, useRef } from 'react';

export function BlackHole(props) {
  const ref = useRef(null);
  useEffect(() => {
    const bh = window.Gargantua.create(ref.current, props);
    return () => bh && bh.destroy();
  }, []);
  return <div ref={ref} style={{ position: 'absolute', inset: 0 }} />;
}
```

Carga `gargantua.js` con una etiqueta `<script>` en el HTML, o impórtalo como módulo
(`import Gargantua from './gargantua.js'`) porque también exporta por CommonJS.

## Retoques rápidos

- **Más cinematográfico y de canto:** `inclination: 0.05`.
- **Más agresivo, disco compacto:** `diskOut: 9`, `distance: 20`.
- **Físicamente realista:** `doppler: 0.35`.
- **Sombra más grande en cuadro:** baja `distance` o baja `fov`.
- **Solo el agujero, sin cielo:** `starGain: 0`.
- **Estático (para captura):** `autoRotate: 0`, `spin: 0`.

## Licencia

MIT.
