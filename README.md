# marcoavello.github.io

Portafolio personal de Marco Avello, publicado con GitHub Pages en
https://marcoavello.github.io/

HTML, CSS y JavaScript puros: sin build, sin dependencias. Se abre con doble clic
o con cualquier servidor estático.

## Estructura

```
index.html              portada
assets/css/site.css     estilos compartidos
assets/js/main.js       arma las tarjetas, anima la consola, nav
data/projects.js        LISTA DE PROYECTOS (lo único que se edita para sumar uno)
proyectos/
  gargantua/            agujero negro en WebGL2; también es el fondo de la portada
```

## Agregar un proyecto

1. Crea la carpeta `proyectos/<slug>/` con su `index.html` (si tiene demo) y su `README.md`.
2. Agrega una entrada en `data/projects.js`:

   ```js
   {
     slug: "mi-proyecto",
     titulo: "Mi proyecto",
     resumen: "Qué hace, en una o dos frases.",
     tags: ["Python", "GitHub Actions"],
     anio: 2027,
     destacado: false,          // true = tarjeta grande
     demo: "proyectos/mi-proyecto/",
     codigo: "https://github.com/marcoAvello/mi-proyecto"   // o null si es privado
   }
   ```

3. Commit y push. La portada genera la tarjeta sola, sin tocar el HTML.

Un proyecto que vive en su propio repositorio no necesita carpeta aquí: basta con
la entrada en `projects.js` apuntando a su repo o a su propia página de GitHub Pages.

## Correr local

```bash
python -m http.server 8000
```

y abrir http://localhost:8000
