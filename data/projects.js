/*
  Lista de proyectos del portafolio.

  Para agregar uno nuevo:
    1. Crea su carpeta en proyectos/<slug>/ (con su propio index.html si tiene demo).
    2. Agrega un objeto a esta lista. La portada arma la tarjeta sola.

  Campos:
    slug       identificador corto, igual al nombre de la carpeta
    titulo     nombre visible
    resumen    una o dos frases
    tags       tecnologías (se muestran como etiquetas)
    anio       año del proyecto
    destacado  true = tarjeta grande (úsalo en uno o dos, no en todos)
    demo       ruta a la demo dentro del sitio, o null
    codigo     URL del repositorio, o null si es privado
    nota       (opcional) aviso corto bajo los enlaces
*/
window.PROJECTS = [
  {
    slug: "cuadra",
    titulo: "Cuadra",
    resumen: "Plataforma SaaS multi-estudio para contadores en Chile: empresas cliente, tareas tributarias por período, vencimientos y KPIs. Diseñé la API REST con roles y aislamiento por estudio, con la infraestructura de despliegue lista en Render.",
    tags: ["FastAPI", "SQLAlchemy", "PostgreSQL", "React", "Tailwind", "Docker", "Render"],
    anio: 2026,
    destacado: true,
    demo: null,   // agregar la URL cuando se vuelva a habilitar el despliegue
    codigo: null,
    nota: "Despliegue en pausa · se habilitará próximamente"
  },
  {
    slug: "gargantua",
    titulo: "Gargantua",
    resumen: "Agujero negro en WebGL2 que además simula: estrellas, planetas y fotones siguen geodésicas de Schwarzschild integradas con RK4, con dilatación temporal, ISCO y caída al horizonte. La física tiene tests. Es el fondo de esta portada.",
    tags: ["WebGL2", "GLSL", "JavaScript", "Física"],
    anio: 2026,
    destacado: false,
    demo: "proyectos/gargantua/",
    codigo: "https://github.com/marcoAvello/marcoAvello.github.io/tree/main/proyectos/gargantua"
  },
  {
    slug: "fissure",
    titulo: "Fissure",
    resumen: "Juego cooperativo multijugador en Godot 4, con árbol de habilidades y armas de loot que escalan.",
    tags: ["Godot 4", "GDScript", "Multijugador"],
    anio: 2026,
    destacado: false,
    demo: null,
    codigo: null
  }
];
