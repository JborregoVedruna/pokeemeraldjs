# pokejs

Motor RPG 2D estilo Pokémon para navegador, con datos y reglas migrados desde
`pokeemerald-expansion` (carpeta hermana `../pokeemerald-expansion`).

## Extras propios del juego (no borrar nunca)

**Regla:** Todas las funcionalidades extra añadidas por el usuario en el juego que no estén en `pokeemerald-expansion` **no se van a borrar nunca y estarán ahí siempre** (en cualquier fase, refactor o reorganización del proyecto).

Lista de extras que deben conservarse siempre:

- **Paginación del menú de opciones:** Si hay más opciones y no caben todas en pantalla, se usará **R** para ir a la siguiente página y **L** para ir a la anterior.
- **Fast forward en el menú de opciones:** Poder elegir el fast forward entre **x1 (desactivado), x2, x4, x10 y x20** (por defecto x20; `FAST_FORWARD_SPEEDS` en `input/fastForwardToggle.ts`). El fast forward se activará manteniendo pulsada la tecla **Mayús izquierda**, y el botón **Bloq Mayús** funcionará como activador/desactivador (toggle) del fast forward sin necesidad de mantenerlo pulsado.
- **Submenú Keyboard en el menú de opciones:** Habrá una opción **Keyboard** que, al entrar, abrirá un submenú para cambiar todas las teclas del juego.
- **Exportar e importar save en el menú de opciones:** Habrá dos opciones para importar o exportar partidas guardadas: una para **exportar save** (que descargará el JSON completo) y otra para **importar save** (que importará el JSON completo).
- **Intro de créditos propia:** PRET x RHH x JUAKYLC, POKEEMERALD EXPANSION JS y un Metagross variocolor, antes de la película de Esmeralda.
- **Botón FF en el mando táctil:** en móvil, un botón FF arriba en el centro activa/desactiva el avance rápido (igual que Bloq Mayús).
- Sus tests están en `packages/adapters-phaser/test/optionsExtras.test.ts` y deben pasar siempre.

## Excepciones: lo que no se migra

Cosas del original que no se van a migrar a propósito (no son tareas pendientes de ninguna fase):

- **MODO BOTONES** (OPCIONES: NORMAL / LR / L=A): choca con los controles propios (L/R cambian de página en
  OPCIONES y las teclas se reasignan en KEYBOARD) y no aporta en navegador.

## Arquitectura y por qué

Esta sección explica cómo está organizado el proyecto y la razón de cada decisión. La separación en
cuatro paquetes y la arquitectura hexagonal del núcleo venían marcadas en el encargo inicial
(`CLAUDE.md`); el resto de decisiones (herramientas, formatos, cómo se reparte el trabajo entre capas)
se tomaron durante el desarrollo. En ambos casos se explica aquí qué problema resuelven y qué cuestan.

### El problema de partida

Queremos un juego que se comporte como Pokémon Esmeralda, pero en el navegador. Eso mezcla cuatro
cosas muy distintas, que cambian por motivos distintos y a ritmos distintos:

1. **Las reglas del juego**: fórmulas de daño, experiencia, captura, movimiento por casillas, scripts de
   la historia. Son la parte difícil y valiosa, y no dependen de cómo se dibuje nada.
2. **Los datos**: miles de especies, movimientos, mapas, textos y sonidos que ya existen en
   `pokeemerald-expansion`, pero escritos en C, ensamblador y formatos de la GBA.
3. **La presentación del juego**: dibujar mapas y combates, animar, sonar, leer el teclado.
4. **La página web**: solo la pantalla del juego a toda la ventana, el mando táctil (en pantallas táctiles), el
   guardado en el navegador y el despliegue. Título y menús van dentro del juego, como en el original.

Si todo eso viviera junto, cualquier cambio en una parte arrastraría a las demás: no se podría probar
una fórmula de daño sin arrancar Phaser, ni cambiar de motor gráfico sin reescribir las reglas. La
arquitectura está pensada para que cada una de esas cuatro cosas sea un proyecto separado.

### Por qué un monorepo

Los cuatro proyectos se desarrollan a la vez y están muy acoplados en el tiempo: casi cualquier
funcionalidad nueva (por ejemplo, el clima) toca el pipeline (extraer el dato), el núcleo (la regla),
Phaser (el dibujo) y a veces la web. Con un repositorio por proyecto, cada cambio serían varios commits
coordinados, versiones publicadas entre medias y riesgo de que no casen.

En un monorepo:

- Un solo commit cambia todo lo necesario y queda coherente.
- Los tipos del núcleo se comparten sin publicar nada: si cambia un contrato, TypeScript señala al
  momento todos los sitios afectados en los demás paquetes.
- Hay una sola configuración de TypeScript (`tsconfig.base.json`), una de tests (`vitest.config.ts`),
  un `package-lock.json` y una pipeline de despliegue.

Y aun así cada paquete tiene su propio `package.json` con sus dependencias, así que los límites entre
proyectos son explícitos: `core` no puede importar Phaser porque ni siquiera lo tiene instalado.

**Por qué npm workspaces** (y no pnpm, Yarn, Turborepo o Nx): es lo que ya trae Node, no añade
herramientas que instalar ni aprender, y para cuatro paquetes no hace falta caché de builds ni
orquestación. Si el proyecto creciera mucho, se podría añadir Turborepo encima sin reorganizar nada.

**Por qué los paquetes exportan el código fuente** (`"exports": "./src/index.ts"`) en vez de una
versión compilada: nadie consume estos paquetes fuera del monorepo, así que compilarlos por separado
solo añadiría un paso más y la posibilidad de usar una versión vieja. Vite (vía Astro), Vitest y `tsx`
leen TypeScript directamente.

### Los cuatro proyectos

| Paquete | Qué hace | Depende de | Se ejecuta en |
|---|---|---|---|
| `packages/core` | Reglas del juego y casos de uso. TypeScript puro | nada | navegador, Node y tests |
| `packages/data-pipeline` | Convierte `pokeemerald-expansion` en JSON, PNG y audio | core (solo tipos) | Node, en tu máquina |
| `packages/adapters-phaser` | Dibuja, anima, suena y lee el teclado con Phaser 3 | core, phaser | navegador |
| `apps/web` | Página Astro + Tailwind: monta todo, UI externa y guardado | core, adapters-phaser | navegador |

Las flechas de dependencia apuntan siempre hacia `core`, nunca al revés:

```
   data-pipeline ──▶ core ◀── adapters-phaser
                      ▲              ▲
                      └──── apps/web ┘
```

#### `packages/core`: el juego en sí

Contiene todo lo que hace que esto sea Pokémon: entidades (`PokemonInstance`, `PlayerState`,
`WorldMap`…), mecánicas (stats, experiencia, captura), el cálculo de daño, el motor de combate por
turnos, el movimiento por casillas y el intérprete de scripts de la historia.

No sabe que existen Phaser, Astro, el DOM ni Node. Esto no depende de la disciplina: `core` compila con
`lib: ES2023` y `types: []`, así que escribir `document`, `window`, `console` o `fs` en él es un error de
compilación.

Por qué es lo más importante del diseño:

- **Se puede probar todo sin pantalla.** Los tests de `core` ejecutan combates, pasos por el mapa y
  scripts enteros en milisegundos. La historia completa (de Villa Raíz a la medalla de Brawly) se ha
  verificado jugándola sin navegador.
- **Es determinista.** El azar y el tiempo entran por puertos (`IRandomPort`, `IClockPort`); con una
  semilla fija, un combate da siempre el mismo resultado, lo que permite reproducir errores.
- **Sobrevive a cambios de tecnología.** Si mañana se cambia Phaser por otro motor, o la web por una
  app de escritorio, las reglas no se tocan.

#### `packages/data-pipeline`: traer los datos del original

Lee directamente el código de `pokeemerald-expansion` (cabeceras `.h`, tablas `.c`, scripts `.inc`,
mapas `map.json`/`map.bin`, gráficos con paletas, MIDI y muestras de sonido) y genera en
`apps/web/public` ficheros listos para usar: JSON de datos, tilemaps de Tiled, PNG y el banco de audio.

Por qué es un proyecto aparte y se ejecuta antes, no en el navegador:

- **Respeta la configuración del original.** Las cabeceras de expansion están llenas de `#if`,
  `GEN_*` y macros. El pipeline incluye un pequeño preprocesador de C que resuelve todo eso igual que
  el compilador, en lugar de copiar valores a mano.
- **El navegador recibe solo lo necesario.** Los mapas se recortan al alcance actual y los movimientos a los
  que se pueden aprender. Las especies van todas (las 1025 de la Pokédex nacional y sus 546 formas); sus
  sprites y gritos se descargan solo cuando aparecen.
- **El repositorio original no se publica.** La web no necesita `pokeemerald-expansion` para funcionar
  ni para desplegarse: solo los ficheros generados, que están en el repo.
- **No se traduce C a TypeScript línea a línea.** Se extraen *datos*; las *reglas* se reimplementan
  limpias en `core`. El código del juego original está pensado para una GBA (memoria fija, ensamblador,
  variables globales) y copiarlo traería esos problemas.

Solo depende de `core` para los tipos: así, si cambia la forma de un dato en el núcleo, el pipeline deja
de compilar en vez de generar un JSON que luego falle en el navegador.

#### `packages/adapters-phaser`: dibujar y sonar

Es la parte "de videojuego": escenas de Phaser (`BootScene`, `OverworldScene`, `BattleScene`,
`MenuScene`), caja de diálogo, introducción de nombres, capa de clima, oscuridad, HUD de combate, entrada
de teclado y mando virtual, y un sintetizador (`M4aSynth`) que reproduce la música con las muestras del
juego original usando WebAudio.

No decide nada: el núcleo le dice "el jugador ha dado un paso a (5,9)", "Mudkip ha recibido 12 de daño"
o "muestra este mensaje con Sí/No", y la escena lo anima y espera a que termine. Por eso, por ejemplo,
cambiar la velocidad de una animación nunca puede romper una regla del juego.

Por qué Phaser 3: es el motor 2D de navegador más maduro, con tilemaps de Tiled, cámaras, tweens y
audio ya resueltos, y encaja con un juego por casillas a resolución de GBA.

Por qué es un paquete separado de la web: Phaser es pesado y tiene su propio ciclo de vida (escenas,
bucle de juego). Separarlo deja claro qué es "el juego dentro del canvas" y qué es "la página alrededor".

#### `apps/web`: la página

Aplicación Astro + Tailwind. Es la que se despliega en GitHub Pages. Hace tres cosas:

1. **Montar el juego** (`game/bootstrap.ts`): es la *composition root*. Crea los adaptadores concretos
   (repositorio que lee los JSON por `fetch`, guardado en IndexedDB, azar del navegador, Phaser) y se
   los pasa a `createGameApplication` del núcleo.
2. **Mando táctil**: una capa semitransparente sobre el juego, solo en pantallas táctiles. Todo lo demás
   (título, menú START, equipo, mochila, Pokédex, guardar…) está dentro del canvas (`adapters-phaser/src/menus`).
3. **Persistencia**: guardado en IndexedDB con respaldo en LocalStorage, con varias ranuras.

Por qué Astro: la página es casi toda estática (HTML y CSS) con una sola parte interactiva, el juego.
Astro genera HTML estático sin un framework de componentes cargado en el cliente, así que el único
JavaScript pesado es el del juego. Además genera un sitio estático que GitHub Pages sirve sin servidor.

Por qué Tailwind: la página es una pantalla completa con el mando táctil encima; Tailwind lo resuelve sin
hojas de estilo aparte.

Por qué la UI de equipo, mochila y guardado está en HTML y no dentro de Phaser: el HTML ya resuelve
texto, scroll, accesibilidad y diseño responsivo; hacerlo en el canvas sería reinventarlo.

### Arquitectura hexagonal dentro de `core`

`core` está organizado en puertos y adaptadores (arquitectura hexagonal):

```
domain/           reglas puras: entidades, value objects, mecánicas y servicios de dominio
  world/ pokemon/ items/ trainer/ player/ battle/ scripting/ audio/ events/ mechanics/ services/
application/      orquestación: qué pasa cuando el jugador hace algo
  commands/       GameCommand: todo lo que se puede pedir al juego
  ports/          driving: IGameCommandBus
                  driven: IRendererPort, IScriptPresenterPort, IAudioPort, IDataRepositoryPort,
                          ISaveStoragePort, IEventPublisherPort, IRandomPort, IClockPort
  use-cases/      MovePlayer, StartWildBattle, StartTrainerBattle, ExecuteBattleTurn, UseItem,
                  NewGame, SaveGame, LoadGame, ManageSaves, ReorderParty, UpdateWorld
  scripting/      ScriptRunner: ejecuta los efectos de los scripts contra los puertos
  session/        GameSession: estado vivo de la partida (mapa actual, objetos, clima…)
  createGameApplication.ts   ensambla el hexágono a partir de los adaptadores que se le pasen
infrastructure/in-memory/    adaptadores sin dependencias (bus de eventos, PRNG de la GBA,
                             guardado en memoria, reloj) para tests y para Node
shared/           utilidades genéricas (Result, tipos "branded", inmutabilidad)
```

**Dominio**: las reglas, sin efectos secundarios. Ejemplos: `TurnBasedBattleEngine` recibe un estado de
combate y unas acciones y devuelve el nuevo estado más una lista de eventos; `GridOverworldEngine` dice
si un paso es posible y qué dispara; `ScriptEngine` es una máquina virtual que avanza un script hasta su
siguiente efecto ("muestra este mensaje", "mueve a este NPC") sin ejecutarlo.

**Aplicación**: los casos de uso. Toman un comando ("mover a la izquierda", "usar Poción en Mudkip"),
llaman al dominio y ejecutan las consecuencias a través de los puertos: dibujar, sonar, guardar, publicar
eventos.

**Puertos**: interfaces que el núcleo define y otros implementan.

- *De entrada* (driving): `IGameCommandBus`. Teclado, mando táctil y botones de la web solo pueden
  hablar con el juego enviando comandos.
- *De salida* (driven): lo que el núcleo necesita del mundo exterior (dibujar, sonar, leer datos,
  guardar, azar, reloj), expresado en términos del juego y no de la tecnología.

**Adaptadores**: implementaciones concretas, fuera del núcleo. Phaser implementa los puertos de
presentación y audio; la web implementa los de datos, guardado y azar; `infrastructure/in-memory`
tiene versiones simples para tests.

Por qué esta arquitectura para un juego, que no es lo habitual:

- **El dominio es complejo y hay que probarlo mucho.** Una fórmula de daño mal portada o un script de la
  historia que no avanza son errores fáciles de cometer y difíciles de ver jugando. Con el dominio aislado
  se prueba directamente.
- **Hay varios "clientes" del mismo juego.** Phaser y la UI HTML reaccionan a los mismos hechos (por
  ejemplo, un Pokémon que sube de nivel actualiza la barra de combate y el panel de equipo). Con eventos
  de dominio y un bus de comandos, ninguno de los dos depende del otro.
- **Separa "qué pasa" de "cómo se ve".** El núcleo decide; los adaptadores muestran. Esto es lo que
  permitió, por ejemplo, verificar la historia entera sin navegador sustituyendo Phaser por un
  presentador falso que solo escribe en consola.

### Decisiones de diseño concretas

- **Bus de comandos con cola.** Los comandos se ejecutan de uno en uno y en orden. Así, pulsar
  "Guardar" en mitad de un paso no se pierde ni deja el estado a medias, y el núcleo nunca procesa dos
  cosas a la vez.
- **El núcleo espera a las animaciones.** Los puertos de presentación devuelven promesas: el caso de uso
  de mover espera a que termine el paso antes de aceptar el siguiente. Así se consigue movimiento fluido
  manteniendo la tecla sin que la lógica y el dibujo se desincronicen.
- **Scripts: máquina virtual pura + ejecutor.** Los scripts del original se exportan tal cual (como datos)
  y los interpreta `ScriptEngine` en el dominio; `ScriptRunner` en la aplicación convierte cada efecto en
  llamadas a los puertos. De esta forma se reutilizan los scripts reales de la historia en vez de
  reescribir cada escena a mano, y el intérprete se prueba sin pantalla.
- **Eventos de dominio.** Todo lo relevante (paso dado, cambio de mapa, combate ganado, objeto obtenido…)
  se publica por `IEventPublisherPort`. La UI web se actualiza escuchándolos, sin consultar a Phaser.
- **Datos como JSON precalculado, mapas en formato Tiled.** Tiled es el estándar de facto para mapas 2D,
  Phaser lo carga de serie y se pueden abrir y revisar los mapas con su editor.
- **Gráficos propios donde hace falta.** El jugador, los NPC, el fondo de combate y la interfaz se dibujan
  por código; los sprites de Pokémon, tilesets, música y textos salen de tu copia local del original vía
  pipeline.
- **`core` no sabe a qué juego pertenece.** Lo propio de Esmeralda (iniciales, nombre del rival, casa, flags del
  sistema, músicas del motor, puertas del gimnasio de Petalburg, menús del PC, tutorial de Wally…) llega como datos en
  `data/game_config.json` (`GameConfig`), que genera el extractor `gameConfig.ts` del pipeline. El intérprete
  resuelve esos `special` con tablas genéricas (textos por género, menús, tablas de casillas, escenas narradas).
- **TypeScript estricto en todo el repo** (`strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`…). En un proyecto con tantos datos y tantos tipos de evento, el compilador
  atrapa la mayoría de errores antes de ejecutar nada.
- **Vitest para todos los tests**, configurado una vez en la raíz (`vitest.config.ts`): misma herramienta,
  mismos comandos y misma sintaxis en todos los paquetes, y entiende TypeScript sin compilar.

### Lo que cuesta esta arquitectura

- **Más código de "fontanería".** Cada capacidad nueva (por ejemplo, el clima) necesita un método en un
  puerto, su implementación en Phaser y en los presentadores falsos de los tests. Es el precio de poder
  probar y sustituir cada parte.
- **Hay que pensar dónde va cada cosa.** La regla general: si es una regla del juego, va en `core/domain`;
  si coordina reglas con el exterior, en `core/application`; si se ve o se oye, en `adapters-phaser`; si es
  la página o el navegador, en `apps/web`; si lee el juego original, en `data-pipeline`.
- **Los datos generados hay que regenerarlos.** Si se amplía el alcance (más mapas, más especies), hay
  que ejecutar `npm run data:extract` con la copia de `pokeemerald-expansion` y subir los ficheros nuevos.

## Preguntas frecuentes

### ¿Qué diferencia hay entre `data-pipeline` y `adapters-phaser`?

Nunca se ejecutan a la vez y hacen cosas distintas:

- **`data-pipeline`** es una herramienta que se ejecuta en tu máquina con Node (`npm run data:extract`) cuando
  quieres regenerar los datos. Lee `pokeemerald-expansion` y escribe JSON, PNG y audio en `apps/web/public`.
  No forma parte del juego: no se despliega ni llega al navegador.
- **`adapters-phaser`** sí es parte del juego y se ejecuta en el navegador de quien juega. Dibuja, anima, suena
  y lee el teclado usando los ficheros que ya generó el pipeline y lo que le dice `core`. No sabe nada del
  juego original ni de C.

### Si el repositorio original se actualiza, ¿se pueden extraer esas actualizaciones con `data-pipeline`?

**Sí, para cambios de contenido; no siempre para cambios de estructura.**

El pipeline lee el código fuente directamente (no tiene datos copiados a mano) y respeta la configuración de
`include/config/*.h`, así que basta con actualizar la copia de `pokeemerald-expansion` y ejecutar
`npm run data:extract`. Se recogen sin tocar nada:

- cambios de stats, tipos, habilidades, movimientos, aprendizajes o efectividades;
- especies o movimientos nuevos (si entran en el alcance configurado);
- cambios en mapas, eventos, encuentros, equipos de entrenadores, textos y scripts de los mapas exportados;
- cambios en gráficos, paletas, música y gritos.

Lo que puede romperlo es que expansion cambie la **forma** de sus ficheros: rutas renombradas, otro formato de
`trainers.party`, macros nuevas en las tablas o comandos de script nuevos. En ese caso hay que adaptar el
extractor afectado. Para detectarlo pronto:

- `npm run extract -w @pokejs/data-pipeline -- --verify` comprueba que las rutas que se leen siguen existiendo;
- `npm run validate -w @pokejs/data-pipeline` comprueba referencias cruzadas, assets y valores de referencia;
- el pipeline lista avisos (por ejemplo, comandos de script desconocidos) al terminar.

Además hay dos límites a tener en cuenta:

- **Alcance**: solo se exportan los mapas de `INITIAL_SCOPE` (`packages/data-pipeline/src/config.ts`) y los
  datos que necesitan (las especies van todas). Una actualización que afecte a otras zonas no aparece hasta ampliar el alcance.
- **Comportamiento**: el pipeline extrae *datos*, no *lógica*. Si expansion cambia una regla (una fórmula de
  combate, el efecto de una habilidad, un `special` usado por un script), eso hay que reimplementarlo a mano
  en `core`.

### Con `core` y `adapters-phaser`, ¿puedo montar el juego en otra web distinta?

**Sí, eso es justo lo que permite la arquitectura**, pero hoy hay que aportar tres piezas que ahora mismo
viven en `apps/web`:

1. **Adaptadores del navegador** (`apps/web/src/game/adapters`): leer los JSON por `fetch`
   (`FetchDataRepository`), guardar partida (`IndexedDbSaveStorage` / `LocalStorageSaveStorage`) y azar
   (`BrowserRandom`). Son ficheros pequeños que se pueden copiar o reescribir.
2. **El montaje** (`apps/web/src/game/bootstrap.ts`): crea esos adaptadores, llama a `createGameApplication`
   y a `createPhaserGame`, y elige partida nueva o cargada. Unas 150 líneas.
3. **Los datos generados** (`apps/web/public/data` y `assets`), servidos desde tu web.

Los menús del juego van dentro del canvas (pásale `app` a `createPhaserGame`); `apps/web` solo añade el mando
táctil. Tu web puede añadir lo que quiera enviando comandos al bus y escuchando eventos de dominio.

Además, `core` por sí solo no depende de nada, así que se podría usar con otro motor gráfico en lugar de
Phaser implementando sus puertos (`IRendererPort`, `IScriptPresenterPort`, `IAudioPort`).

> Mejora posible: mover los adaptadores del navegador y el montaje a un paquete reutilizable (por ejemplo
> `packages/adapters-browser`), para que una web nueva solo tenga que importar y llamar a una función. Forma
> parte de la reorganización del repositorio que quedó aplazada.

### ¿Sirve este repositorio como motor para crear mi propio juego de Pokémon?

**Hoy no del todo. La base está preparada, pero no es todavía un motor completo.**

Lo que ya se puede reutilizar:

- **Datos**: especies, movimientos, habilidades, tabla de tipos, objetos, entrenadores, mapas, textos, sprites,
  tilesets y música salen del original, y ampliar la cantidad es cuestión de configurar el alcance.
- **Reglas implementadas** en `core`, independientes de la historia: cálculo de daño, combates individuales
  (estados, clima, cambios, objetos, captura, huida, experiencia), mecánicas de stats y experiencia,
  movimiento por casillas con colisiones, desniveles, warps, conexiones y encuentros, entrenadores que te ven,
  NPC que se mueven, guardado y carga.
- **Historia por datos**: el intérprete de scripts ejecuta el lenguaje de scripts de pokeemerald, así que
  muchas escenas nuevas se pueden escribir como scripts sin tocar TypeScript.

La forma realista de hacer tu propio juego hoy sería trabajar sobre **tu propio fork de
`pokeemerald-expansion`**: editar mapas con Porymap, y entrenadores, textos y scripts en sus ficheros, y
pasarlo por el pipeline. Es decir, pokeemerald es el "editor" y pokejs el "reproductor" en el navegador.

Lo que falta para que sea un motor general:

- **El multijugador** (Club de Cable, Salón Unión, mezcla de registros, Regalo Misterioso…): la FASE MULTIJUGADOR de
  `CLAUDE.md`. Todo lo demás de Esmeralda, historia y sistemas, está hecho (fases 1 a 26).
- **Partes específicas de Esmeralda en el código.** El arranque, la presentación del profesor, la pantalla de
  inicial y el camión ya se pasan al motor desde `emerald/` (ver "Crear un juego con el motor"). Quedan `special` de
  los scripts con lógica propia (el tutorial de Wally, las puertas del gimnasio de Petalburg…) y el vocabulario del
  intérprete, que es el lenguaje de scripts de pokeemerald; un juego con otros `special` tendría que añadirlos.
- **El intérprete de scripts no cubre todo el lenguaje**: solo los comandos que usan los mapas exportados
  hasta ahora. Cada zona nueva puede necesitar comandos nuevos.
- **No hay herramientas de autor propias** ni documentación para crear contenido sin pokeemerald.

El primer objetivo es migrar Esmeralda. Al terminar, `adapters-phaser` se dividirá en **`pokeengine`** (lo que
tiene cualquier juego de Pokémon: overworld, combates, Pokédex, PC, tiendas, papeles comunes como rival, profesor o
líderes…) y **`pokeemerald`** (mapas, historia y personajes de Esmeralda, que dependerá de `core` y `pokeengine`), de
forma que un juego propio pueda construirse solo con `core` + `pokeengine`. Mientras tanto, el código nuevo ya se
escribe con esa separación en mente (ver la sección 5 de `CLAUDE.md`).

## Crear un juego con el motor: la carpeta `emerald/`

`core` + `adapters-phaser` forman el **motor**; **`packages/adapters-phaser/src/emerald/`** es el proyecto de ejemplo
que lo usa para hacer Pokémon Esmeralda. Al terminar la migración será su propio paquete (`pokeemerald`); mientras
tanto vive aquí, pero ya se comporta como un proyecto aparte:

- **Solo usa la API pública del motor** (`../index`), `@pokejs/core` y Phaser, y el motor **nunca importa** de
  `emerald/`. Lo comprueba `packages/adapters-phaser/test/architecture.test.ts` (que también vigila que `core` no use
  Phaser ni el DOM).
- Tiene su propio punto de entrada: `@pokejs/adapters-phaser/emerald` (`loadEmeraldGame`, `emeraldGame`).
- `apps/web/src/game/bootstrap.ts` monta el juego: `createPhaserGame({ …, game: await loadEmeraldGame(dataUrl) })`.

Lo que un juego le pasa al motor es una **`GameDefinition`** (`adapters-phaser/src/game/GameDefinition.ts`); todo es
opcional:

| Campo | Qué hace el motor | Lo que pone Esmeralda (`emerald/`) |
|---|---|---|
| `title.intro` / `title.screen` / `title.mainMenuBackground` | bucle de arranque: intro → título → menú principal (CONTINUAR, NUEVA PARTIDA, OPCIONES); si el título acaba sin pulsar, vuelve a la intro | copyright, película de introducción (`IntroMovie.ts`) y título con Rayquaza (`EmeraldTitle.ts`) |
| `professor` (`ProfessorIntroData`) | `runProfessorIntro`: el profesor en su plataforma, el Pokémon de muestra, la pregunta de personaje (cualquier número de opciones, el sprite cambia con el cursor), el nombre (vacío = uno de los propuestos al azar) y la confirmación | Birch, Lotad, BRENDAN/MAY con sus sprites y nombres propuestos, y los textos del original (`EmeraldNewGame.ts`) |
| `starterScreen` (`StarterScreenData`) | pantalla de elegir inicial (`ChooseStarter`) | la mochila de Birch |
| `afterNewGame` | se llama ya en el mapa tras crear la partida | el camión de la mudanza (`EmeraldTruck.ts`) con `runOverworldCutscene` |

`runOverworldCutscene(game, play)` es la API de escenas en el mapa: bloquea al jugador y da a `play` la cámara,
`setMetatiles`, los objetos del mapa por local id, sonidos y un bucle por fotogramas; al acabar devuelve la cámara al
jugador. Las utilidades de pantallas a pantalla completa (fundidos, esperas por fotogramas, imágenes) están en
`menus/screenFx.ts` y se exportan para los juegos. Los datos de presentación de Esmeralda (`data/intro.json`) los
genera el pipeline y solo los lee `emerald/` (`EmeraldIntroData`); `core` no los conoce.

En `core`, lo de un lugar concreto no lleva su nombre: son funcionalidades genéricas que reciben lo del juego en
`GameConfig`. Por ejemplo:
- **Personaje que cambia de papel** (`RotatingNpc`, `RotatingNpcService`): bardo, hipster, comerciante,
  cuentacuentos o Giddy según el ID del jugador. Es el anciano de Mauville (`GameConfig.rotatingNpc`).
- **Frase de moda** (`TrendyPhrase`): la de Dewford (`GameConfig.easyChat.trendyPhrase`).

Cada una trae una tabla `specials` que asocia los `special` de los scripts del juego a acciones genéricas
(`current_role`, `bard_play_song`, `phrase_variant`…). Las partidas guardadas antiguas (`oldMan`, `dewfordTrends`)
se migran al cargar (`migrateLegacyFields`). El título del mapa de pared también llega como dato
(`RegionMapData.title`).

**Los `special` de los scripts** (FASE 15, tanda 5): `core` no conoce ningún nombre de función del original. Tiene un
catálogo de acciones genéricas (`SpecialAction` en `domain/scripting/SpecialActions.ts`: `party.count`,
`daycare.state`, `tv.show`, `bike.current`, `pokedex.regional_complete`…) y el juego dice en
`GameConfig.specials.actions` qué acción hace cada `special` de sus scripts. La tabla de Esmeralda está en el
pipeline (`data-pipeline/src/extractors/emeraldSpecials.ts`) y sale en `game_config.json`. Lo que solo necesita datos
sigue en las demás tablas de `GameConfig.specials` (textos por género, menús, casillas, escenas narradas…).
`data-pipeline/test/specialsCoverage.test.ts` comprueba que todo `special` de los scripts exportados tiene acción,
tabla, está ignorado o está en la lista de pendientes de su fase (revanchas, entrevistas, Salón de la Fama, Frente
Batalla, multijugador), y que la tabla solo usa acciones que existen. **Regla:** un `special` nuevo se hace con una
acción genérica en `core` y su nombre en `emeraldSpecials.ts`.

## Comandos

```bash
npm install              # una vez (regenera package-lock.json para el monorepo)
npm run dev              # Astro en apps/web
npm run typecheck        # tsc --noEmit en cada paquete + astro check
npm test                 # Vitest: tests de todos los paquetes (core y data-pipeline)
npm run data:extract     # pipeline (FASE 2); --verify comprueba rutas del repo original
```

`POKEEMERALD_PATH` permite apuntar a otra copia de pokeemerald-expansion.

## Data pipeline (FASE 2)

`npm run data:extract` lee pokeemerald-expansion respetando `include/config/*.h`
(resuelve `#if`, ternarios `GEN_*` y macros locales) y escribe en `apps/web/public`:

| Salida | Origen |
|---|---|
| `data/species.json` | `species_info/*_families.h` + `level_up_learnsets/gen_N.h` + `form_species_tables.h` + `form_change_tables.h` (las 1025 especies y sus 546 formas) |
| `data/moves.json` | `moves_info.h` (solo los movimientos que aprenden esas especies) |
| `data/abilities.json` | `abilities.h` |
| `data/type_chart.json` | `types_info.h` (`gTypeEffectivenessTable`, solo celdas ≠ x1) |
| `data/maps/<Mapa>.json` | `map.json` + `map.bin` + atributos de metatile + `wild_encounters.json` |
| `assets/maps/<Mapa>.tmj` | Tilemap de Tiled (capas `below`, `above`, `events`) |
| `assets/tilesets/<primario>-<secundario>.png` | Metatiles compuestos con sus paletas (2 huecos por metatile: bajo/sobre el jugador) |
| `assets/pokemon/<id>/*.png` | Sprites frontal/trasero (normal y shiny) e icono, con índice 0 transparente |

`npm run validate -w @pokejs/data-pipeline` comprueba referencias cruzadas,
assets y valores de referencia (stats, movimientos, efectividades).
Los mapas a exportar se configuran en `packages/data-pipeline/src/config.ts` (`INITIAL_SCOPE`).

## Motor de dominio (FASE 3)

Implementaciones en `packages/core/src/domain`:

- `mechanics/`: stats, experiencia y EV, etapas, punto fijo 4.12, captura y huida.
- `services/impl/DefaultDamageCalculator`: fórmula de daño de expansion (gen 9 por defecto).
- `services/impl/GridOverworldEngine`: giro, colisiones, elevación, bordillos, warps, conexiones, disparadores, encuentros y repelente.
- `services/impl/battle/TurnBasedBattleEngine`: combates individuales por turnos (orden por prioridad/Velocidad, estados, clima, retroceso, absorción, cambios, objetos, captura, huida, experiencia, subida de nivel, IA básica).
- `createDomainServices(catalog, random)` crea los tres servicios listos para `createGameApplication`.

Los tests están en `packages/*/test` y se ejecutan todos con `npm test` (Vitest, configurado en `vitest.config.ts` de la raíz).

## Overworld en Phaser (FASE 4)

- `OverworldScene` carga bajo demanda el `.tmj` y el tileset de cada mapa (capas `below` / `above`),
  pinta NPCs y objetos, y anima lo que decide el dominio: pasos interpolados (andar/correr),
  giros, choques, saltos de bordillo, destello de encuentro y textos de scripts.
- El jugador y los NPCs son sprites originales dibujados por código (`graphics/CharacterSprites.ts`).
- Controles (`input/KeyMap.ts`): flechas o WASD = cruceta · Z / Intro / Espacio = A · X / Esc = B (mantener B o
  Mayús = correr) · Retroceso / Q = START · C = SELECT.
- `MovePlayerUseCase` espera a la animación de cada paso: mantener la tecla pulsada da un movimiento fluido.
- Warps (puertas y alfombras de salida), conexiones entre mapas y fundidos. Si el mapa de destino
  aún no está exportado, se muestra un aviso y el jugador no se mueve.

## Combate en Phaser (FASE 5)

- `BattleScene` reproduce los eventos del `BattleEngine`: entrada de Pokémon, ataques, parpadeo al recibir daño,
  barras de PS y EXP animadas, estados, cambios de características, clima, debilitados, subidas de nivel y captura.
- Menús con teclado (los botones del mando, ver «Teclado y opciones») o ratón/dedo: LUCHAR, MOCHILA, POKéMON, HUIR,
  movimientos con PP y tipo, objetos de la mochila y cambio de Pokémon (también el obligatorio al debilitarse).
- Textos de combate en español (`battle/battleTexts.ts`); los nombres de Pokémon, movimientos y objetos salen de los datos.
- Los sprites de Pokémon salen de tu copia de pokeemerald (vía pipeline); fondo, recuadros y la Ball son originales.
- `items.json` (Poké Balls, Pociones, curas de estado, Revivir, Repelentes) lo genera el pipeline.
- Partida nueva: 5 Poké Balls y 3 Pociones. Derrota (provisional): el equipo se recupera al volver al mapa.

## Web: Astro + Tailwind (FASE 6)

- **Pantalla de inicio** sobre el canvas: continuar (la última ranura usada primero), cargar otra o empezar de cero.
- **Guardado** en IndexedDB (respaldo en LocalStorage) con 3 ranuras; muestra jugador, mapa, tiempo de juego y fecha.
  Se puede guardar, cargar y borrar desde el panel "Partida". El tiempo de juego se acumula al guardar.
- **Panel de juego** (al lado de la consola en escritorio; cajón inferior en móvil, se abre con "Menú", Start o Select):
  - *Equipo*: PS, estado e icono; flechas para cambiar el orden (el primero sale a combatir).
  - *Mochila*: objetos con descripción; "Usar" (Pociones, curas, Revivir, Repelentes) eligiendo el Pokémon.
  - *Partida*: ranuras de guardado y "Nueva partida".
  Mientras el cajón está abierto el jugador no se mueve.
- **Mando táctil** (cruceta, A, B, Start, Select) conectado a un `VirtualPad` compartido con el teclado:
  funciona igual en el mapa, en los menús de combate y en la pantalla de inicio. Mantener B = correr.
- El bus de comandos ejecuta las órdenes en cola: pulsar "Guardar" durante un paso no se pierde.

## Scripts y diálogos (FASE 7)

- **Pipeline** (`extractors/scripts.ts`): convierte los `scripts.inc` de los mapas incluidos y los comunes
  (`data/scripts/*.inc`, `data/text/*.inc`) a `public/data/scripts.json`: etiquetas de script (`{op, args}`),
  textos y movimientos, más las tablas de cada mapa (ON_TRANSITION, ON_FRAME, ON_WARP_INTO…). Respeta
  `.if/.else/.endif`, evalúa constantes y traduce `MAP_*` al id de carpeta del mapa.
- **Núcleo** (`domain/scripting`): `ScriptEngine` es una máquina virtual pura que avanza un script hasta el
  siguiente efecto visible (mensaje, movimiento, warp, dar Pokémon/objeto, elegir inicial…). Soporta saltos y
  llamadas condicionales, flags y variables (incluidas las temporales), textos con `{PLAYER}`, `{RIVAL}` y
  `{STR_VAR_n}`, y las macros de movimiento de `movement.inc`.
- **Aplicación** (`application/scripting/ScriptRunner`): ejecuta los efectos con el puerto
  `IScriptPresenterPort` y mantiene el estado de los objetos del mapa (posición, orientación, visibilidad).
  Lanza los scripts al hablar, al pisar disparadores, al entrar en un mapa (tablas ON_FRAME / ON_WARP_INTO) y
  reanuda el script que quedó en pausa tras un combate scriptado.
- **Phaser**: cuadro de diálogo con máquina de escribir, páginas, pregunta Sí/No y menú de elección; NPC por
  `localId`, movimientos scriptados (andar a varias velocidades, saltar, girarse, "!" encima de la cabeza).
  Mientras hay un diálogo abierto, la entrada va al diálogo y no al bus.
- **Partida nueva**: empieza en Littleroot, delante de casa, justo después de conocer a la rival. La gemela pide
  ir a ver qué pasa, en la Ruta 101 se rescata a Birch, se elige Treecko, Torchic o Mudkip (combate sin huida
  contra el Zigzagoon) y se continúa en el laboratorio. Sin Pokémon no hay encuentros salvajes.

### Nombres, chica o chico, y audio (FASE 7, segunda parte)

- **Partida nueva**: se elige chico o chica y el nombre. Con chico la casa propia es la de Brendan y el rival es
  May; con chica, al revés (cambian el punto de salida, las flags de quién está en cada casa y los textos).
- **Motes**: `special ChangePokemonNickname` abre una pantalla para escribir el nombre (rejilla con la cruceta y
  A/B/Start, toque, o escribiendo directamente con el teclado físico; Intro acepta).
- **Audio** (`extractors/audio.ts` → `public/assets/audio/`): la música y los efectos del original son MIDI con
  instrumentos del motor m4a (voicegroups). El pipeline convierte cada canción usada (música de los mapas, las de
  los scripts y las del motor) a JSON con su línea de `midi.cfg` (voicegroup, volumen, prioridad) y sus bucles
  (`[`/`]`), exporta los voicegroups que necesitan (con keysplits y baterías), las muestras WAV con su bucle y los
  gritos de las especies. En el navegador, `M4aSynth` (adapters-phaser) las toca con Web Audio: muestras con
  envolvente ADSR del m4a, canales del Game Boy (pulso con su ciclo de trabajo, onda programable y ruido LFSR),
  volumen, panorama, pitch bend y vibrato por pista.
- Suena la música de cada mapa, la de los scripts (`playbgm`, `fadedefaultbgm`), efectos (`playse`), fanfarrias
  que pausan la música (`playfanfare`/`waitfanfare`, también al recibir objetos), gritos, la música de combate y
  de victoria, y efectos de combate (golpes según eficacia, debilitado, Poké Ball, huida, subir de nivel), de
  menú y de chocar con paredes o saltar salientes. El audio arranca con la primera pulsación (norma del navegador).

## Entrenadores (FASE 8)

- **Mundo**: se añaden Oldale (pueblo, casas, Centro Pokémon y tienda) y las Rutas 102 y 103.
- **Pipeline** (`extractors/trainers.ts`): los entrenadores que usan los scripts de los mapas incluidos salen de
  `src/data/trainers.party` a `trainers.json` (equipo, clase, dinero base de `gTrainerClasses`, IA, música de
  acercamiento y de combate) con su sprite frontal en `assets/trainers/`. También exporta `heal_locations.json`
  (dónde se reaparece tras perder). El extractor de mapas anota qué entrenador es cada objeto con visión.
- **Visión** (`OverworldEngine.findSpottingTrainer`): tras cada paso, un entrenador no derrotado que mira hacia el
  jugador, dentro de su alcance y sin obstáculos en medio, lo ve: "!", música de encuentro, se acerca hasta
  quedar al lado y empieza su script. Tienen prioridad sobre los Pokémon salvajes.
- **Scripts**: `trainerbattle_single/double/no_intro/rematch/earlyrival` con la semántica del original (si ya está
  derrotado, sigue la charla de después; al ganar, termina, continúa o salta al script de victoria),
  `checktrainerflag`/`settrainerflag`, `switch`/`case`, `finditem` (Poké Balls del suelo), `checkitem`,
  `removeitem`, `setrespawn`, `VAR_FACING` y `VAR_LAST_TALKED`, y la sintonía de la máquina del Centro Pokémon.
- **Combate**: el equipo del entrenador sale de sus plantillas; no se puede huir ni capturar; experiencia ×1,5;
  premio = 4 × nivel del último Pokémon × dinero de la clase; música por clase (rival, líder…) y de victoria.
  En pantalla: el entrenador entra, se ven sus Poké Balls, "¡X sacó a Y!", y al final vuelve con su frase de derrota.
- **Derrota** (contra quien sea): se pierde la mitad del dinero y se reaparece con el equipo curado en el último
  Centro Pokémon visitado (o en casa).
- Los combates dobles (gemelas de la Ruta 103) se juegan de momento uno contra uno.

## Mundo hasta Dewford (FASE 9)

- **Mapas** (39): Petalburg (gimnasio, Centro Pokémon, tienda, casas, casa de Wally), Ruta 104 (casa del señor
  Briney, floristería), Bosque Petalia, Rustboro (gimnasio, Centro Pokémon, tienda, escuela, Devon, casas) y Ruta
  116. Se exportan también los objetos que dan o esconden los scripts (MTs, objetos clave…) y el nombre de cada zona.
- **NPC con vida** (`domain/world/NpcMovement.ts`): los `movement_type` del original se agrupan en deambular
  dentro de su rango, mirar alrededor y girar. La escena envía `world.tick` cada 250 ms (solo si el bus está libre);
  el núcleo decide con `IRandomPort` y el reloj, y la animación no bloquea al jugador. Un entrenador que mira a su
  alrededor puede descubrirte al girarse. Los objetos `INVISIBLE` (anclas de scripts) no se dibujan.
- **Cartel de zona** al entrar en una zona nueva (`show_map_name`), y línea de resumen en el panel: nombre, dinero
  y medallas.
- **Historia**: Norman y Wally en el gimnasio de Petalburg (la captura de Ralts se narra), Scott, el Team Aqua en el
  Bosque Petalia, los gimnasios y la medalla Piedra de Roxanne (con la MT39).
- **Scripts**: `goto_if_defeated`/`not_defeated`, `call_if_*_defeated`, `getplayerxy`, `setorcopyvar`; las flags
  de medalla también se guardan en la lista de medallas.
- **Arreglo**: al cruzar a un mapa conectado se comprueba la casilla de llegada (antes se podía aparecer dentro de
  un muro del mapa vecino, como al llegar a Rustboro por la Ruta 104).
- **Hasta Dewford (segunda medalla)**: Túnel Fervegal (soldado Aqua, Peeko, Briney), presidente de Devon (Carta,
  PokéNav y tutorial de Match Call), combate con el rival en Rustboro, el barco de Briney (Rutas 105 y 106, llamada
  de papá) y el gimnasio de Brawly, a oscuras hasta que lo vences (medalla Puño y MT08). Los movimientos de script
  pueden cruzar el borde del mapa y seguir en el conectado. 52 mapas en total.
- **`setmetatile`** y las puertas del gimnasio de Petalburg (`PetalburgGymUnlockRoomDoors`/`SlideOpenRoomDoors`).
- **Menús de elección reales** (`multichoice`, `multichoicedefault`, `multichoicegrid`) con las opciones del original.
- **Oscuridad** (`setflashlevel`/`animateflash`) y **clima**: `setweather`/`doweather`/`resetweather`, casillas de
  clima, el clima del mapa y el clima inicial de los combates (`battleWeatherFor`). Un `setweather` de ON_TRANSITION
  se aplica al cargar el mapa, como en pokeemerald.
- **Constantes**: el pipeline resuelve las de `weather.h`, `script_menu.h`, `berry.h` y `PC_LOCATION_*`; `LOCALID_*`
  usados como valor se resuelven con el mapa actual, y una constante desconocida ya no vale 0: nunca coincide en una
  comparación (antes se lanzaban por error los scripts de clima anómalo de la Ruta 105).

## Sistemas de apoyo (FASE 10)

- **Tiendas** (`pokemart`): COMPRAR / VENDER / SALIR con lista desplazable, cantidad y ventana de dinero. Reglas en
  `domain/shop/Mart.ts` (venta a 1/4 del precio, objetos clave no se venden, una Premier Ball por cada 10 Balls, como
  en la configuración GEN_LATEST de expansion); el diálogo en `application/shop/MartFlow.ts`. Las listas salen de los
  `.2byte ITEM_…` de los scripts (el pipeline los guarda como pseudo-comando `hword`). Las tiendas de decoración
  (floristería) llegan con las bases secretas (FASE 17).
- **PC** (`data/scripts/pc.inc`): la pantalla se enciende y apaga (`DoPCTurnOnEffect`), menú del original y:
  - *Almacenamiento de Pokémon* (`domain/storage/PokemonStorage.ts`): 14 cajas de 30; sacar, dejar (no el último que
    puede luchar), mover entre cajas, liberar, ver datos y quitar o dar objetos. Al guardarlos se curan (como en la GBA).
  - *PC del jugador*: almacén de objetos (sacar, dejar, tirar; empieza con una Poción) y buzón.
  - Con el equipo lleno, las capturas y los Pokémon regalados van a la caja actual (antes se perdían).
- **Casillas con script** (`BEHAVIOR_SCRIPTS`): PC, televisión, mapa de pared, estanterías, jarrones, papeleras,
  carteles de tienda y Centro Pokémon…, como `GetInteractedMetatileScript`.
- **POKéNAV** (pestaña del panel, visible al recibirlo): mapa de Hoenn con la posición del jugador (los interiores se
  sitúan por su entrada) y MATCH CALL con los contactos del original (mamá, papá, el rival, el Sr. Stone, líderes,
  entrenadores registrados con `register_matchcall`…). Cada llamada elige el texto según la historia
  (`domain/pokenav/MatchCall.ts`); el PROF. BIRCH valora la Pokédex. El tutorial abre el panel. Los mapas de pared
  muestran el mismo mapa a pantalla completa.
- **Bayas** (`domain/berries/BerryTree.ts`, `application/berries/BerryService.ts`): árboles iniciales con bayas,
  crecimiento con el reloj real (4 etapas, GEN_3), riego con la Regadera, cosecha según lo regado, replantar, y
  árboles que se secan si se abandonan. Sprites del original por etapa. Oran, Cheri, Chesto, Pecha, Rawst, Aspear y
  Lum se pueden usar desde la mochila.
- **Pipeline**: `pokenav.ts` (mapa de Hoenn compuesto desde el fondo afín de 8 bpp, iconos, `region_map.json` y
  `match_call.json`) y `berries.ts` (`berries.json` y hojas de sprites de los árboles con sus paletas de NPC).
- **Arreglo**: los menús de los scripts (Sí/No, multichoice) se dibujaban con la cámara y podían quedar fuera de la
  pantalla en mapas grandes; ahora están fijos a la pantalla.

## Movimientos de campo (FASE 11)

- **Agua** (`domain/world/FieldInteraction.ts`, `GridOverworldEngine`): pulsar A delante del agua lanza el script de
  Surf del juego si hay medalla y un Pokémon que lo sepa (`GetInteractedWaterScript`); el jugador salta a la tabla y
  suena la música de Surf. Al nadar hacia tierra de elevación 3 se baja (`CanStopSurfing`). Las cascadas solo se suben
  con Cascada; Buceo y emerger usan las conexiones `dive`/`emerge` de `map.json` y el tipo de mapa `underwater`.
- **Obstáculos**: árboles cortables, rocas rompibles y cantos rodados se dibujan con su sprite del original
  (extractor `fieldProps`, hojas en `assets/field_props/`) y sus scripts (`EventScript_CutTree`, `EventScript_RockSmash`,
  `EventScript_StrengthBoulder`) funcionan tal cual: `checkfieldmove`, `dofieldeffect` (sale el Pokémon con su grito),
  animación del árbol o la roca, y el encuentro salvaje de Golpe Roca. Con Fuerza activa, chocar con un canto rodado lo
  empuja si detrás hay sitio. El túnel Fervegal avanza su estado al romper sus rocas (special condicional en `GameConfig`).
- **Desde el equipo** (botones en el panel, comando `party.field_move`): Corte (árbol de delante o hierba alrededor),
  Golpe Roca, Fuerza, Destello (cuevas con `requires_flash`), Vuelo (ciudades visitadas, desde exteriores),
  Teletransporte (al último Centro Pokémon), Excavar (a la entrada de la cueva, mapas con `allow_escaping`),
  Dulce Aroma (encuentro seguro) y Ovoescudo/Batido (cede 1/5 de los PS).
- **MT y MO**: se enseñan desde la mochila; las MO (y las MT reutilizables) no se gastan y sus movimientos no se pueden
  olvidar. Cada especie lleva sus `teachableMoves` (de `all_learnables.json`).
- **Al cambiar de mapa** se borran las flags temporales (`FLAG_TEMP_*`, Fuerza…), como `ClearTempFieldEventData`;
  Vuelo, Teletransporte y Excavar quitan también Destello.
- **Pipeline**: comportamientos de agua (`dive_water`, `seaweed`, `no_surfacing`), hierba que siega Corte
  (`SetCutGrassMetatile`), destinos de Vuelo (`region_map.c`), lugares de llegada al volar, y el *fallthrough* de los
  scripts: una etiqueta que no termina en `end`/`return`/`goto` sigue en la siguiente, como en el ensamblador.
- Todo lo propio de Esmeralda (scripts, flags, medallas, sonidos, gráficos empujables) llega en `game_config.json`
  (`field`); el core no lo conoce.

## Interfaz del jugador (FASE 12)

- **Pokédex** (`domain/pokedex/Pokedex.ts`): vistos al aparecer en combate y capturados al atrapar o recibir;
  cuentas regional y nacional, valoración del profesor (`ShowPokedexRatingMessage`) y los `special` de los scripts
  (`ScriptGetPokedexInfo`, `HasAllHoennMons`, `EnableNationalPokedex`). La pantalla está en
  `adapters-phaser/src/menus/pokedex/` y la lista y la búsqueda en `domain/pokedex/PokedexList.ts`. El orden regional sale de
  `HOENN_DEX_IF`/`FOREACH` del original; las familias evolutivas se exportan completas.
- **Ficha de entrenador y resumen**: estrellas (`config.trainerCard.starFlags` + Pokédex regional), estadísticas de
  partida (`GAME_STAT_*`: pasos, combates, capturas…) y el resumen de cada Pokémon (pestaña Ficha y clic en el equipo).
- **Evolución** (`domain/pokemon/Evolution.ts`, `application/pokemon/EvolutionService.ts`): por nivel, piedra,
  intercambio o fin de combate, con todas las condiciones `IF_*` (amistad, hora, región, personalidad, objeto, movimiento
  conocido…), la Piedra Eterna, la escena que B cancela y los movimientos nuevos. Shedinja aparece al evolucionar Nincada.
  Caramelo Raro, vitaminas y Más PP/PP Máximos se usan desde la mochila.
- **Amistad y Pokérus** (`Friendship.ts`, `Pokerus.ts`): la tabla de `AdjustFriendship` (subir de nivel, debilitarse,
  vitaminas, MT, caminar cada 128 pasos) y el Pokérus que se contagia tras los combates y dobla los EV.
- **Sistema de frases** (`domain/easychat`, extractor `easyChat`): grupos y palabras con sus reglas de desbloqueo,
  perfil, cuestionario (frase del Regalo Misterioso) y la frase de moda de Dewford con su evolución diaria. En la web, una
  ventana de la página para elegir palabras.
- **Televisión** (`application/tv/TvService.ts`): pantallas encendidas o apagadas, noticias de casa, el mensaje de
  "a mamá/papá le gustaría este programa" y el registro de programas (cada fase añade los suyos).
- **Sucesos diarios**: flags `FLAG_DAILY_*`, frases de moda, Pokérus y televisión avanzan con los días reales
  (`dotimebasedevents`); el reloj de pared muestra la hora del dispositivo (la del juego es siempre esa: no se puede cambiar).
- **Pesca** (`domain/world/Fishing.ts`): las cañas se usan mirando al agua; el dominio decide las rondas de puntos y si
  pican (probabilidades de `include/config/fishing.h`, Ventosas/Viscosidad), la vista juega el minijuego (A antes de
  tiempo la recoge; al picar hay que pulsar A a tiempo) y se lucha con un Pokémon del grupo de esa caña.
- **Cuerda Huida**: como Excavar, en mapas de los que se puede escapar; se gasta y lleva a la entrada.

## Historia I, hasta la 3ª medalla (FASE 13)

- **Mapas**: Cueva Granito, Rutas 107–110, Slateport (museo, astillero, casas, tienda de Evaluanombres), Mauville
  (gimnasio de Erico con sus barreras, Casino, tienda de bicis, casas), Ruta 117, Verdanturf, el Túnel Fervegal hasta su
  final, la Casa Trampa (entrada, primer acertijo y la sala final), el Barco Abandonado y Nuevo Mauville (entrada).
- **Bicis** (`GridOverworldEngine`): la Bici Carrera acelera hasta 3 niveles y frena al girar; la Acrobática sube por
  los raíles y los saltos. Rampas de barro, suelo agrietado (caída a la planta de abajo con `setholewarp`), el reto del
  Camino Bici con récord y la bici registrada en SELECT.
- **Dinero, fichas y adornos** en los scripts (`checkmoney`, `addcoins`, `adddecoration`…), con sus cuadros.
- **Evaluanombres** (cambia el mote y emite su programa de TV), **intercambios con personajes**, **tutor de movimientos**
  y **el anciano del Centro Pokémon de Mauville** (bardo, hipster, comerciante, cuentacuentos y Giddy).
- **Casino de Mauville** (`domain/gamecorner`): la tragaperras con las reglas de `slot_machine.c` (sesgos hacia los 7,
  REEL TIME, rayos, repetición, la máquina que añade hasta 4 casillas al parar y la suerte de cada máquina) y la ruleta
  de `roulette.c` (multiplicadores por fila y columna, 6 bolas por ronda, Shroomish y Taillow que sacan la bola atascada
  y ayudan si van en el equipo). Las reglas y los textos los extrae el pipeline (`gameConfig.gameCorner`); los gráficos de
  los símbolos y los iconos de la ruleta van a `assets/gamecorner/`. Mostradores de fichas, muñecos y MT
  (`BufferTMHMMoveName`).
- **Fondos de las cajas del PC y Walda** (`domain/storage/Wallpaper.ts`): opción CAJAS del PC para cambiar el fondo y el
  nombre de cada caja; la frase de Walda (Rustboro) se valida con el algoritmo de `walda_phrase.c` contra el ID del
  jugador y desbloquea el grupo FRIENDS.
- **Otros `special`**: listas con desplazamiento (`ShowScrollableMultichoice`), el vendedor de polvo de bayas de
  Slateport y los récords del Machaca Bayas (el polvo sale del Machaca Bayas, que es un juego por cable), y los
  `special` que solo ponen, quitan o miran una flag (pepita de la Casa Trampa, llaves del Barco Abandonado).


## Web a pantalla completa y menús dentro del juego

- La página (`apps/web`) muestra solo la pantalla del juego, escalada a toda la ventana con píxeles nítidos. En
  pantallas táctiles aparece encima el mando (cruceta, A, B, START, SELECT); en ordenador se juega con el teclado
  (ver «Teclado y opciones» más abajo y `input/KeyMap.ts`).
- Todo lo demás está dentro del canvas, en `MenuScene` y `adapters-phaser/src/menus`, como en Esmeralda:
  - **Arranque** (`menus/TitleScreen.ts`, datos de `data/intro.json` y `assets/intro/` del extractor `intro`):
    pantalla de copyright; pantalla de título como `title_screen.c` (el logo sobre blanco con sus brillos, baja
    "EMERALD VERSION", sube el logo, Rayquaza con las marcas que laten, las nubes que se desplazan, PRESS START
    parpadeando, `mus_title`); menú principal como `main_menu.c` (fondo azul, una ventana por opción, lo no elegido
    oscurecido; CONTINUAR con jugador, tiempo, POKéDEX y medallas; B vuelve al título; con varias ranuras se elige
    cuál, o se borra).
  - **Presentación de Birch**: plataforma que se ilumina y se desplaza, Birch, Lotad saliendo de su Poké Ball,
    `mus_route122`, chico/chica (el sprite cambia al mover el cursor), nombre (por defecto uno de la lista del
    original), confirmación y el protagonista encogiendo.
  - **Camión** (`OverworldScene.playTruckIntro`, como `ExecuteTruckSequence`): la partida nueva empieza dentro del
    camión (`InsideOfTruck`, 3000 de dinero, mochila vacía); puerta cerrada, negro, arranca, la imagen y las cajas
    botan, frena, descargan y se abre la puerta. Al salir, `setdynamicwarp` + los warps `MAP_DYNAMIC` llevan a Villa
    Raíz delante de la casa propia, y siguen los scripts originales (mamá, la casa, el reloj, la tele…).
  - **Menú START**: POKéDEX, POKéMON, MOCHILA, POKéNAV (cuando se tienen), la ficha del jugador, GUARDAR, OPCIONES
    y SALIR.
  - **Equipo**: el primero en grande y los demás en filas; DATOS (tres páginas), movimientos de campo y CAMBIAR.
  - **Mochila**: bolsillos con izquierda/derecha; USAR (eligiendo Pokémon, MT con APTO/NO APTO y olvidar un
    movimiento), REGISTRAR para SELECT y TIRAR (comando `item.toss`).
  - **Pokédex** (lista, fichas con área, grito y tamaño, y búsqueda), **ficha de entrenador** (anverso y reverso), **guardar** (en una de
    tres ranuras), **opciones** (velocidad del texto, música, efectos, avance rápido, teclas y exportar/importar partida, ver
    abajo), **POKéNAV**
    (mapa y MATCH CALL) y el **sistema de frases**.
- Cuando se usa algo que pasa en el mundo (un movimiento de campo, la bici, una piedra evolutiva), el menú se aparta
  mientras dura y vuelve después.

## Antes de la FASE 14: personajes, inicial, mando y película de introducción

- **Personajes del original**: el extractor `characters` saca de `graphics/object_events/pics` una hoja por cada
  persona o Pokémon que aparece en los mapas (y los que ponen los scripts en `VAR_OBJ_GFX_ID_n`, como el rival),
  más los avatares del jugador (andar, correr, bici de carrera y acrobática, surf) y la tabla de surf. Todas con el
  mismo formato (3 columnas: quieto y los dos pasos; 4 filas: abajo, arriba, izquierda y derecha en espejo) en
  `assets/characters/` con su `index.json`. El overworld las usa en lugar de los muñecos generados por código, y
  los Pokémon que andan por el mapa (Zigzagoon, Wingull…) ya salen como tales.
- **Elección del inicial** (`menus/StarterScreen.ts`, como `starter_choose.c`): la mochila de Birch sobre la
  hierba con las tres Poké Balls, la mano que flota, la bola elegida que se mueve, la etiqueta con categoría y
  nombre, y al elegir el Pokémon sale en su círculo blanco, suena su grito y se confirma. Llega por el puerto
  `chooseStarter` del presentador de scripts (sin él, se elige con un menú).
- **Mando táctil**: los botones A y B ya no están girados, y hay botones L y R.
- **Película de introducción** (`menus/IntroMovie.ts`, como `intro.c`): entre el copyright y el título. Escena 1
  (gotas sobre las hojas, el logo de GAME FREAK, destellos y la silueta de Flygon), escena 2 (el protagonista en
  bici con Manectric, Torchic, Volbeat y Flygon) y escena 3 (la Poké Ball, Groudon con sus rocas, Kyogre con sus
  burbujas, la tormenta, los rayos y Rayquaza). Sigue los tiempos `TIMER_*` del original (se leen de `intro.c`);
  cualquier botón la corta. Los gráficos los compone el extractor `intro` en `assets/intro/movie/`.

- **Correcciones de la historia**:
  - Diálogos: cada página se parte en líneas que caben en el recuadro y avanza de dos en dos, como el original.
  - Llegar por una puerta o escalera da un paso hacia abajo (`Task_ExitDoor`), así el jugador queda delante de la
    tele y no encima.
  - `VAR_FACING` se fija al empezar el script (`gSpecialVar_Facing`): la escena de May en su casa ocurre una sola vez
    y ella vuelve a su sitio; en el laboratorio el jugador mira a Birch de frente.
  - Los warps hechos por scripts ejecutan `ON_WARP_INTO_MAP_TABLE` del mapa de destino, y sus giros se ven en la
    escena (al volver al laboratorio tras salvar a Birch el jugador mira al frente).
  - La cámara siempre centra al jugador y dibuja los mapas conectados alrededor (Birch y el Zigzagoon ya no se ven
    sobre la valla de la Ruta 101 antes de tiempo).
  - Antes de elegir inicial ya no se ve un fogonazo del mapa con el jugador en otro sitio.
  - Al acabar la presentación de Birch el mapa del camión no se ve hasta que empieza su secuencia
    (`holdOverworldBlack`).
  - Nombres por defecto: BRENDAN (chico) y MAY (chica).
  - La hora del juego es siempre la del ordenador o del móvil (no se puede cambiar).

### Todas las especies y sus formas

- El extractor `species` exporta las **1025 especies** de la Pokédex nacional y sus **546 formas alternativas**
  (1571 entradas, todas las de `gSpeciesInfo`), cada una con sus tipos, estadísticas, habilidades, movimientos,
  evoluciones, sprites (normal y variocolor, frente, espalda e icono) y grito.
- Cada forma lleva `baseSpecies` (su especie base) y `formKind`: `alola`, `galar`, `hisui`, `paldea`, `mega`,
  `primal`, `gigantamax`, `ultra_burst`, `tera`, `totem` u `other` (Unown, Vivillon, Alcremie, Deoxys…). La base
  lleva `forms` (en el orden de `form_species_tables.h`) y, si puede cambiar de forma, `formChanges` con el método
  del original (`battle_mega_evolution_item`, `battle_weather`, `item_use`…), la forma de destino y sus parámetros.
- Las entradas escritas con macros del propio fichero (`[SPECIES_UNOWN_B] = UNOWN_MISC_INFO(B, …)`,
  `[SPECIES_MOTHIM_SANDY] = MOTHIM_SPECIES_INFO`) se expanden como haría el preprocesador (`lib/c/macros.ts`).
- **Pokédex**: cuenta una vez por especie; ver o capturar una forma (Rattata de Alola, una Mega…) la apunta como
  su especie base, igual que en el original.
- **Gritos**: las formas usan el de su `cryId` (normalmente el de su base); `bank.json` lleva `cryAliases`.
- **Regenerar por tandas**: con `PIPELINE_RESUME=1` el extractor no reescribe los sprites que ya existen y, con
  `PIPELINE_BUDGET_MS`, deja para la siguiente pasada los que no le dé tiempo a escribir.

### Cambios de forma de Hoenn

Las reglas salen de las tablas del original (`formChanges`), en `core/src/domain/pokemon/FormChanges.ts`:

- **Castform (Predicción)**: en combate toma la forma del clima (Soleado, Lluvia, Nieve) al salir y cada vez que
  cambia el clima, con el texto "¡X se ha transformado!", y vuelve a su forma normal al retirarse, al debilitarse o
  al acabar el combate (`battle/FormRules.ts`). La misma regla sirve para Cherrim (Don Floral).
- **Deoxys (Meteorito)**: desde la MOCHILA cambia de forma en ciclo (Normal → Ataque → Defensa → Velocidad), con las
  estadísticas de la forma nueva. El Meteorito no se gasta. Con la misma regla funcionan los néctares de Oricorio y el
  Espejo Veraz (Tornadus, Thundurus, Landorus y Enamorus).
- **Unown**: sigue siendo Unown, pero se dibuja con su letra (A-Z, ! y ?), que sale de su personalidad igual que en
  el original (`GET_UNOWN_LETTER`): en combate, en el equipo y en sus datos.
- El resto de mecánicas de formas (Megas, Dinamax, Teracristal, etc.) están en la **FASE 24** (hecha).

### Teclado y opciones

- Teclas por defecto (`input/KeyMap.ts`, por código físico de tecla):

  | Botón | Tecla |
  |---|---|
  | Cruceta | WASD y flechas |
  | A | Espacio |
  | B (mantener para correr) | C |
  | L / R | Q / E |
  | START / SELECT | Intro / Retroceso |
  | Avance rápido (mientras se mantiene) | Mayúsculas izquierda |
  | Avance rápido (activar/desactivar) | Bloq Mayús (y el botón FF del mando táctil) |

  Las teclas se pueden cambiar en OPCIONES. Si se asigna Control a un botón, Ctrl+W cerraría la pestaña al moverse
  con WASD y el navegador no deja bloquearlo: en ese caso pide confirmación antes de cerrar.
- **OPCIONES** (`menus/OptionsScreen.ts`, guardadas en el navegador): las 6 del original y las propias de pokejs en una
  sola lista; si no caben, se paginan (6 por página) y **R**/**L** pasan a la página siguiente/anterior (la
  cabecera muestra `L/R 1/2`). La última línea tiene los botones PREVIOUS, NEXT y, a la derecha, CONTINUE (salir). La
  paginación y el reparto de los valores están en `menus/optionsLayout.ts` (puro, con tests).
  - VEL. TEXTO, ESCENA, ESTILO, SONIDO y MARCO (original); MÚSICA y EFECTOS. MODO BOTONES no se migra (ver
    "Excepciones").
  - **AVANCE RÁP.**: x1 (desactivado), x2, x4, x10 o x20 (por defecto x20). Se usa manteniendo Mayús izq. o
    activándolo con Bloq Mayús / el botón FF táctil (`input/fastForwardToggle.ts`, que también funciona con el Bloq
    Mayús de macOS). Los pasos de más no se dibujan, así que x20 no multiplica el coste de pintar.
  - **KEYBOARD**: elegir un botón y pulsar la tecla nueva; con el mismo aspecto que OPCIONES, en dos páginas; en la
    última línea, RESET vuelve a las de fábrica y CONFIRM sale.
  - **EXPORTAR PARTIDA**: se elige la ranura y se descarga un `.json` (`pokejs-ranura-N-nombre.json`).
  - **IMPORTAR PARTIDA**: se elige la ranura (pide confirmación si tiene partida) y se escoge un `.json`; se
    comprueba que sea una partida válida (comando `game.import_save`).
  - Tests de estos extras: `packages/adapters-phaser/test/optionsExtras.test.ts`.

## Crianza y guardería (FASE 14) — hecha

- **Guardería de la Ruta 117** (`application/breeding/DaycareService.ts`, como `daycare.c`): dejar y recoger Pokémon
  (un punto de experiencia por paso; cuesta 100 + 100 por nivel ganado), compatibilidad
  (`GetDaycareCompatibilityScore`), el huevo cada 256 pasos, y `getdaycaregfx` para los Pokémon del jardín.
- **Huevos** (`_GiveEggFromDaycare`): primera especie de la línea de la madre, movimientos heredados, Piedra Eterna
  (naturaleza), Lazo Destino (5 IV), Placaje Eléctrico de Pichu con Bola Luminosa; los ciclos bajan cada 128 pasos (dos
  con Cuerpo Llama) y al acabar se ve la eclosión del original.
- **Cajas con huecos** (como el original): cada caja tiene sus 30 huecos; un Pokémon se queda en el hueco donde se
  deja y al sacarlo queda el hueco libre. Dejar, capturar o recibir con el equipo lleno ocupa el primer hueco libre.
  Las partidas antiguas (cajas guardadas sin huecos) se cargan igual.
- **Elegir del equipo o del PC** (`chooseboxmon`, con `OW_CHOOSE_FROM_PC_AND_PARTY` de expansion): se abren las cajas en
  modo ELEGIR (ELEGIR / DATOS / CANCELAR); los que no valen salen translúcidos y, en la guardería, no se pueden elegir
  (los huevos). Si el elegido está en una caja, `VAR_0x8004 = PC_MON_CHOSEN` (0xFE) con la caja y el hueco en
  `VAR_MON_BOX_ID` / `VAR_MON_BOX_POS`; lo entienden la guardería, el tutor de movimientos, los intercambios con
  personajes, el Evaluanombres y la pantalla de mote (también el mote de un regalo que va al PC).
- **Pantalla de nombre del original** (`naming_screen.c`) y el **título que vuelve al copyright** cuando acaba su música.
- **Textos fuera del código**: todo el texto que ve el jugador está en ficheros `-en.json` (núcleo, menús y combate),
  preparados para su versión en español.
- **Menús como el original**: menú principal, START, equipo, ficha, mochila, Pokédex, tienda (comprar con la ventana del
  dinero y el bono de Superball; vender desde la mochila), cuadro de diálogo, menús del combate (caja de acciones,
  movimientos con PP y tipo, equipo y mochila en combate, barras de PS y EXP del original y el fondo según el terreno o el
  líder), el PC de Pokémon (cajas, mover, sacar, dejar, mover objetos, fondos y nombres), opciones (la pantalla del
  original y los extras con SELECT), el cartel con el nombre del mapa, el mapa de la región y el de Vuelo, las
  burbujas de emoción y la animación de pesca.

Las opciones ESTILO DE COMBATE y ESCENA DE COMBATE funcionan desde la FASE 15, y los concursos de tamaño, desde la 21.

## Combate avanzado (FASE 15) — hecha

Se hace por tandas (plan en `CLAUDE.md`). Hecho hasta ahora:

- **Motor de combates dobles**: dos Pokémon por lado (o uno si no hay más), una acción por cada uno del jugador, la IA
  elige movimiento y objetivo para cada rival, objetivos según el movimiento (el elegido, si ya no está otro rival;
  ambos rivales; todos menos el usuario, como Terremoto; uno al azar; el aliado), daño reducido en los de área, no se
  puede cambiar por uno que ya está en el campo ni dos veces por el mismo, y sustitutos hueco a hueco.
- **`trainerbattle_double`** y los entrenadores de combate doble de `trainers.party`; con menos de dos Pokémon que
  puedan luchar, el entrenador dice su frase de "no tienes bastantes" y no hay combate.
- **Escena 2 contra 2** como el original: posiciones de `sBattlerCoords` para dobles, recuadros de PS de dobles
  (`healthbox_doubles_*`), "¡Adelante, X e Y!" y "¡Z sacó a X e Y!", "¿Qué hará X?" para cada uno (B en el segundo
  vuelve al primero), elección de objetivo (el elegido parpadea y su recuadro bota; izquierda/derecha lo cambian), los
  de área enseñan a quién darán antes de confirmar, START cambia los PS del jugador de barra a números, y el equipo
  en combate con la disposición de dobles (dos cajas grandes a la izquierda; "ya está elegido").
- En individuales y dobles: el recuadro y el Pokémon que está eligiendo botan (`DoBounceEffect`), y junto a "PP" sale
  el símbolo de eficacia contra el objetivo (`B_SHOW_EFFECTIVENESS`).
- **Dos entrenadores a la vez**: si te ven dos entrenadores normales a la vez y tienes dos Pokémon que puedan luchar,
  se acercan y hablan uno detrás de otro y el combate es doble contra los dos (BATTLE_TYPE_TWO_OPPONENTS): sus dos
  fotos (en 200 y 152), "X sacó a A" / "Y sacó a B", cada uno saca a los suyos en su hueco, "¡Has vencido a X e
  Y!", sus dos frases de derrota y la suma de sus premios. El premio de un entrenador de combate doble es el doble
  (GetTrainerMoneyToGive) y "sacó a" lleva la clase del entrenador, como en el original.
- **Objetos equipados en combate** (tanda 2): `items.json` trae ahora todos los objetos con efecto al llevarlos, con su
  parámetro, tipo y sabor (`holdParam`, `holdType`, `holdFlavor`). En combate: potenciadores de tipo, tablas, gemas,
  Cinta Fuerte, Gafas Especiales, orbes de Dialga/Palkia/Giratina y Rocío Bondad; Cinta/Gafas/Pañuelo Elegido (y
  obligan a repetir movimiento); Hueso Grueso, Diente/Escama Marina, Bolaluminosa, Polvo Metálico, Mineral Evolutivo
  y Chaleco Asalto; Cinta Experto, Vidasfera y las bayas que reducen un golpe supereficaz; Periscopio, Puño Suerte y
  Puerro; Lupa, Telescopio y Polvo Brillo; Garra Rápida y Cola Plúmbea; Bola Férrea, Brazal Firme y los Recios;
  Cinta y Banda Focus; Roca del Rey; Concha Campana; Restos, Lodo Negro, Toxiestrella, Llamasorbe y Toxiorbe; las
  bayas de PS (Aranja, Zidra, las que confunden según el sabor), las de estado, Zanama, las de pellizco, Zonlan y
  Arabol, Jaboca/Magost, Biglia/Maranga y Enigma; Casco Dentado, Seguro Debilidad, Tubérculo, Pila, Musgo Brillante
  y Bola de Nieve; Hierba Blanca; Bola Humo para huir; Huevo Suerte y Repartir Exp.; Moneda Amuleto. Los textos son
  los del original (STRINGID_*). Al acabar el combate vuelven los objetos gastados que no son bayas (Gen 9).
- Experiencia como en expansion: ×1,5 a los intercambiados, ×4915/4096 a los que pasan del nivel de evolución, y sin
  el ×1,5 de los combates de entrenador (B_TRAINER_EXP_MULTIPLIER Gen 8+).
- **Efectos de movimientos** (tanda 3): el orden de comprobaciones antes de atacar (recarga, sueño —Ronquido y
  Sonámbulo sí—, congelación —los que descongelan—, retroceso, Anulación, Mofa, confusión de 2-5 turnos con 1/3 de
  autogolpe, parálisis, enamoramiento); varios golpes (2-5 con 35/35/15/15 %, Doble Patada, Triple Patada) con "¡Golpeó
  N veces!"; dos turnos (Rayo Solar —al instante con sol, mitad de potencia con otro clima—, Cabezazo, Ataque Aéreo…) y
  semiinvulnerables (Vuelo, Bote, Excavar, Buceo, Golpe Fantasma: desaparece el sprite y solo les dan Trueno/Tornado,
  Terremoto/Magnitud o Surf, algunos al doble) con Hierba Única; Golpe/Enfado (2-3 turnos y luego confusión), Alboroto
  (nadie duerme), Rodar/Bola Hielo (×2 por golpe, ×2 con Rizo Defensa), Venganza (Bide); Protección/Detección/Aguante
  con 1/3ⁿ seguidos y Amago que la rompe; Sustituto (1/4 de PS, recibe los golpes, bloquea estados; el muñeco
  `substitute_front/back` en la escena); Drenadoras, Atadura y compañía (4-5 turnos, 1/8, Garra Garfio/Banda Atadura),
  Mal de Ojo/Bloqueo, Arraigo, Acua Aro, Maldición, Pesadilla, Canto Mortal, Bostezo, Deseo, Premonición/Deseo Oculto,
  Mismo Destino; Reflejo, Pantalla de Luz, Velo Aurora (Refleluz 8 turnos), Velo Sagrado, Neblina, Viento Afín (×2
  Velocidad); Púas, Púas Tóxicas, Trampa Rocas y Red Viscosa al entrar (y Giro Rápido las quita); rocas de clima;
  potencia variable (Imagen, Infortunio, Salmuera, Vendetta, Desquite, Buena Baza, Poder Reserva, Acróbata, Bola
  Clima, Magnitud, Presente, Corte Furia, Azote/Inversión, Estallido, Estrujón, Patada Baja, Golpe Calor, Bola Giro,
  Bola Voltio, Castigo, As Oculto, Poder Oculto, Desarme, Persecución…); daño fijo (Bomba Sónica, Furia Dragón,
  Movimiento Sísmico, Tinieblas, Superdiente, Psicoonda, Esfuerzo, Sacrificio, fulminantes); Contraataque, Manto
  Espejo y Repr. Metal; Golpe Bajo, Sorpresa, Puño Certero ("se concentra"); Explosión; Ladrón, Antojo, Truco,
  Desarme, Picadura, Calcinación; Rugido/Remolino y Cola Dragón (en salvajes acaba el combate); Metrónomo,
  Sonámbulo, Espejo, Copión, Naturaleza (Triataque); y los de estado (Descanso, Niebla, Tambor, Contoneo, Camelo,
  Rizo Defensa, Reducción, Desarrollo, Carga, Reserva/Escupir/Tragar, Atracción, Otra Vez, Anulación, Tormento,
  Rencor, Divide Dolor, Legado, Campana Cura, Alivio, Profecía, Fijar Blanco, Más Psique, Conversión, Camuflaje,
  Refuerzo, Señuelo, Mimético, Pulso Cura…). Fin de turno en el orden de `ENDTURN_*` con sus textos. La escena no deja
  elegir lo que no se puede (sin PP, anulado, Mofa, Tormento, objeto de elección: con el texto del original), salta el
  menú cuando el movimiento es obligado y no deja cambiar ni huir si está atrapado. Día de Pago se cobra al ganar.
- Partidas de prueba `04d-route104-twins` (las gemelas de la Ruta 104), `05b-gym-roxanne-pair` (Tommy y Marc en el
  gimnasio de Férrica) y `15c-route117-grass` (hierba de la Ruta 117 con Vuelo, Sustituto, Drenadoras, Golpe…).
- **Tanda 3b**: cambios a mitad de turno (Ida y Vuelta, Voltiocambio, Viraje, Relevo —pasa subidas, confusión,
  sustituto, Drenadoras…—, Última Palabra, Fría Acogida, Autotomía de cola, Teletransporte): el turno se para, eliges
  quién entra en el equipo y sigue; el rival entrenador saca al siguiente ("X retiró a Y"). Campos (Eléctrico, Hierba,
  Niebla, Psíquico: potencia, curación, estados y prioridad; Extensor de Campo), Espacio Raro, Zona Extraña, Zona
  Mágica, Gravedad, Chapoteo Lodo, Hidrochorro, Cerrojo Feérico, Conjuro; protecciones especiales (Barrera Espinosa,
  Escudo Real, Búnker, Obstrucción, Telatrampa, Muralla Ardiente, Vasta Guardia, Anticipo, Truco Defensa);
  Transformación (con su sprite; vuelve a ser él al retirarse) y Mimético temporal, Esquema; Capa Mágica, Robo, Cede
  Paso, Último Lugar, Mandato, Cambio Banda, Yo Primero, Ayuda; habilidades cambiadas (Imitación, Danza Amiga,
  Intercambio, Bilis, Onda Simple, Abatidoras, Núcleo Castigo, Garabato); estadísticas cambiadas (Truco Fuerza,
  Isoguardia, Isofuerza, Cambiavelocidad, Cambia Defensa/Fuerza/Almas, Voltereta); tipos (Anegar, Polvo Mágico,
  Halloween, Condena Silvana, Clonatipo, Conversión 2, Llama Final, Electrocañón); Plancha Corporal, Juego Sucio,
  Psicocarga, Liofilización, Plancha Voladora, Géiser Fotónico, Moluscañón, Sentencia/Tecno Shock/Multiataque,
  Lanzamiento y Don Natural (con `flingPower` y los datos de baya de `items.json`), Homenaje Póstumo, Ira Puño,
  Represalia, Canon, Llama/Rayo Fusión, Eco Voz, Rayo Veleta, Pico Cañón, Trampa Coraza, Polinización, Sincrorruido,
  Asalto Espadón, Salazón, Bomba Caramelo, Pulpoceración, Presa Maxilar, Golpe Garganta, Anticura, Sellar, Rencor,
  Deseo Cura, Danza Lunar, Plegaria Vital, Absorbefuerza, Atiborramiento, Hora del Té, Eructo… Las bayas que
  confunden y Ziuela/Zanama ya cuentan la confusión del motor. Los movimientos de estado que fallaban con "(This move
  has no effect…)" ya tienen todos su efecto.
- **Tanda 4 (habilidades)**: `Abilities.ts` reúne las habilidades de combate con su recuadro (`battle.ability_popup`,
  `ability_pop_up.png` deslizándose como `B_ABILITY_POP_UP`). Al salir (Intimidación, Llovizna/Sequía/Chorro Arena/
  Nevada, Electrogénesis y demás campos, Rastro, Descarga, Impostor, Cacheo, Anticipación, Alerta, Gas Reactivo,
  Paleosíntesis/Carga Cuark con Energía Potenciadora, Espada/Escudo Indómito…), al recibir golpes (Elec. Estática,
  Cuerpo Llama, Piel Tosca, Momia, Cuerpo Maldito, Armadura Frágil, Justiciero, Huida/Retirada…), al debilitar (Autoestima,
  Ultraimpulso…), al final del turno (Impulso, Veleta, Mudar, Hidratación, Cura Lluvia, Recogida, Cosecha…), absorciones e
  inmunidades (Absorbe Elec/Agua, Pararrayos, Colector, Herbívoro, Levitación, Insonorizar, Antibalas, Funda…),
  prioridad (Bromista, Alas Vendaval, Primer Auxilio), velocidad (Nado Rápido, Clorofila…), daño (Experto, Fuerza Bruta,
  Adaptable, Garra Dura, Filtro, Multiescamas, Paleosíntesis, habilidades de ruina, auras…), Rompemoldes y sus
  variantes, Robustez, Muro Mágico, Sombratrampa, Insomnio y demás inmunidades a estados, Sincronía, Simple/Respondón…
  Objetos que dependían de habilidades o mecánicas: Globo Helio, Tarjeta Roja, Botón Escape, Hierba Mental/Blanca/Copia,
  Gafas Protectoras, Parasol Multiusos, Botas Gruesas, Seguro Debilidad, Mochila Escape, Escudo Habilidad, Bayas Lagro y
  Chiri, Gen Berserker… La IA de los entrenadores usa los objetos de su mochila (pociones, Restaurar Todo, curas de
  estado, objetos X, Directo, Protección X) y elige a quién sacar por tipos; se retira si no puede hacer nada. Desde la
  mochila del jugador se usan también Restaurar Todo, Éter/Elixir (eligiendo movimiento), Ceniza Sagrada, objetos X,
  Muñeco Poké… Las habilidades que cambian de forma (Modo Daruma, Banco, Disfraz…) son de la FASE 24.
- **Tanda 5 — aprender un movimiento nuevo** (en combate y fuera): un solo flujo en `core`
  (`application/pokemon/MoveLearnFlow.ts`, `chooseMoveToReplace`) con los textos de cada sitio: en combate y en la
  evolución los de `BattleScript_AskToLearnMove` ("X quiere aprender Y. / Pero ya sabe cuatro. / ¿Olvidar otro?",
  "Uno… dos… y… ¡ta-da!", "X olvidó Z…", "Y…", "¡X aprendió Y!" con la fanfarria), y en el equipo (MT/MO desde la
  mochila, tutores, Caramelo Raro) los de `party_menu.c` ("¿Qué movimiento olvidar?", "1, 2 y… ¡Puf!"). Las MO no se
  pueden olvidar (`CannotForgetMove`, salvo `P_CAN_FORGET_HIDDEN_MOVE`). Al decir que no o salir de la ficha, con
  `P_ASK_MOVE_CONFIRMATION` (`GameConfig.moveLearning`) se pregunta "¿Dejar de aprenderlo?"; en expansion está a
  `FALSE` y se renuncia sin preguntar, como el original. En combate, el caso de uso del turno se para en cada
  `battle.move_learn_prompt` (en su sitio dentro de la secuencia), pregunta con el cuadro SÍ/NO del combate (con el
  marco elegido en OPCIONES) y aplica el cambio con `BattleEngine.learnMove` (si está transformado, lo aprende su forma
  de verdad).
- **La ficha en modo olvidar movimiento** (`SummaryScreen.ts`, `SUMMARY_MODE_SELECT_MOVE`): empieza en MOVIMIENTOS (y
  deja ir a concursos), no cambia de Pokémon, la lista tiene un quinto hueco con el movimiento nuevo (nombre, PP y
  tipo; `TilemapFiveMovesDisplay`), arriba/abajo recorren los cinco dando la vuelta, se ve siempre el elegido con la
  ventana EFFECT (POTENCIA, PRECISIÓN, icono de categoría de `B_SHOW_CATEGORY_ICON` y descripción) y arriba sale
  "Ⓐ CAMBIAR". A sobre una MO dice "No se pueden olvidar las MO." y B sale sin elegir. Se abre como menú encima del
  mapa o del combate, o dentro del menú que ya esté abierto (la mochila, `MenuScene.runNested`).
- **Arreglos de la ficha** que salieron al hacerla: las páginas HABILIDADES y MOVIMIENTOS ya dejan ver la columna del
  retrato de la página INFO (antes se veía verde liso) y el cuadro EFFECT de MOVIMIENTOS solo sale al mirar un
  movimiento (y tapa la especie, el nivel y la Poké Ball, como en el original).
- **Combate con pareja** (`multi_2_vs_2` / `multi_2_vs_1` con `PARTNER_*`, `BATTLE_TYPE_INGAME_PARTNER`): el pipeline
  exporta `battle_partners.json` (Steven con sus 3 Pokémon, su sprite frontal y el de espaldas) y "Multi Party: Half"
  de los entrenadores. El jugador elige la mitad de su equipo (`ChooseHalfPartyForBattle`: el menú del equipo con
  APTO / NO APTO / PRIMERO…, ENTRAR / NO ENTRAR, DATOS, CONFIRMAR y CANCELAR); en el combate maneja el hueco 0 con
  los suyos y la IA el 1 con los del compañero (elige movimiento, saca al siguiente y se retira con Ida y Vuelta por
  su cuenta); los del compañero no se pueden sacar ("¡No puedes cambiar…!"), no ganan experiencia y al acabar vuelven
  solo los del jugador a su sitio en el equipo entero. El script sigue con `VAR_RESULT` = resultado. "X sacó a Z.
  ¡Adelante, N!" (`sText_InGamePartnerSentOutZGoN`). El único combate así de Esmeralda (Máximo en el Centro Espacial)
  llega con su mapa en la FASE 21; hasta entonces se prueba con `packages/core/test/partnerBattle.test.ts`.
- **Tanda 6 — revanchas** (`domain/trainer/Rematch.ts`, `GameConfig.rematch` con la `gRematchTable` en el orden de
  `REMATCH_*`): con 5 medallas (`OW_REMATCH_BADGE_COUNT`) cada paso suma al contador (hasta 255); al entrar en un
  mapa con el contador lleno, cada entrenador de ese mapa registrado en el MATCH CALL tiene un 31 % de querer revancha
  (o basta con que ya la quiera) y el contador vuelve a 0. `ShouldTryRematchBattle`, `IsTrainerReadyForRematch` e
  `IsTrainerRegistered` son acciones (`trainer.*`) del último `trainerbattle` (o de `VAR_0x8004`);
  `trainerbattle_rematch` lucha contra su siguiente equipo sin vencer (los 120 equipos de revancha salen en
  `trainers.json`) o, si no la quiere, sigue el script; al acabar ya no la quiere. Como en expansion con
  `I_VS_SEEKER_CHARGING = 0`, los que quieren revancha no vienen a buscarte: hay que hablarles.
- **Llamadas del MATCH CALL** (`TryStartMatchCall`, `ScriptRunner.matchCallStep`): con el MATCH CALL, cada 10 pasos,
  cada 10 minutos y 3 de cada 10 veces (6 con Pararrayos en cabeza), en una ruta, pueblo o ciudad (no la Zona Safari,
  ni Sootopolis con Rayquaza, ni el Monte Cenizo con el Team Magma) llama un entrenador registrado al azar (suena
  `se_pokenav_call`). Si está en su ruta y quiere revancha, la pide (`REQ_TOPIC_SAME_ROUTE`); desde otra ruta puede
  pedirla (`ShouldTrainerRequestBattle`: depende del día, la frase de moda, los combates ganados y el ID) y entonces la
  quiere; si no, habla de un combate o de otra cosa. Lo mismo al llamarle desde el POKéNAV. La llamada sale en el
  cuadro de mensajes normal (el recuadro propio del MATCH CALL con el icono del POKéNAV, hecho en la FASE 25 de
  pulido). Las revanchas de los líderes de gimnasio son tras terminar el juego (FASE 22).
- **Tanda 8 — opciones de combate y animaciones**:
  - **ESCENA DE COMBATE**: con las animaciones activadas, cada movimiento se anima con lo que el pipeline saca de su
    script de `data/battle_anim_scripts.s` (`battleAnims`: `battle_anims.json`, los gráficos de cada `ANIM_TAG_*` en
    `assets/battle_anims/` y sus efectos de sonido en el audio): los sprites del original (golpes sobre el objetivo,
    proyectiles del atacante al objetivo, los de estado sobre quien los usa), sus sonidos, el atacante que se lanza
    y el objetivo que tiembla (`battle/MoveAnimation.ts`). Desactivadas, solo el texto y el daño. **Es una
    aproximación**: el original tiene el código de cada animación en C (cientos de funciones de sprite y tareas
    visuales); el intérprete fiel de los scripts queda para la FASE 26.
  - **ESTILO DE COMBATE CAMBIO** (por defecto): contra un entrenador en individuales, cuando el rival va a sacar al
    siguiente y el Pokémon del jugador sigue en pie con otro que puede luchar, "X va a sacar a Y. ¿Cambias de
    Pokémon?" (`STRINGID_ENEMYABOUTTOSWITCHPKMN`); con SÍ se elige del equipo y se cambia gratis antes de que salga
    el rival (fase `awaiting_shift`, `BattleEngine.submitShift`, comando `battle.shift`). FIJO no pregunta. La opción
    llega al motor por `GameSession.battleStyle`.
  - **Plegaria Vital**: el jugador elige a qué debilitado revive (el equipo en modo
    `PARTY_ACTION_CHOOSE_FAINTED_MON`: no deja elegir a uno en pie, un huevo ni los del compañero, ni salir sin
    elegir; `battle.revive_choice` y `BattleEngine.revive`); el rival revive al primero.
- **Tanda 7 — cartas y BUZÓN** (`application/mail/MailService.ts`, `GameConfig.mail` con las 12 cartas de
  `IS_ITEM_MAIL`): al DAR una carta (desde la mochila o desde OBJETO > DAR del equipo) se escribe su mensaje de 9
  palabras con el sistema de frases (`EASY_CHAT_TYPE_MAIL`) y el Pokémon la lleva con el mensaje, el autor y su especie
  (`PokemonData.mail`); si ya lleva un objeto, "no puede llevar la carta", y con una carta puesta no se le puede dar
  otro objeto. En el equipo, el menú dice CARTA (LEER / QUITAR): al quitarla se pregunta si mandarla al PC (con su
  mensaje; "el BUZÓN está lleno" con 10) o, si no, "se perderá el mensaje" y vuelve a la MOCHILA. El BUZÓN del PC del
  jugador lista las cartas por quien las escribió: LEER, A LA MOCHILA (sin mensaje) o DAR a un Pokémon sin objeto.
  USAR una carta desde la mochila enseña el papel en blanco.
- **Leer una carta** (`menus/MailScreen.ts`, mail.c): el pipeline exporta `mail.json` y el fondo de cada carta
  (`assets/mail/<tipo>_male.png` / `_female.png`: las barras de `sBgColors` del color del jugador con el dibujo
  encima); el mensaje sale en sus líneas (`sMailLayouts_Tall`: 2, 2, 2, 2 y 1 palabras) con el color de cada carta,
  la firma "From NOMBRE" centrada y el icono del Pokémon en las cartas Bead y Dream. Se cierra con A o B.
- **Tanda 5 — pantalla de nombre** (`overworld/NameEntry.ts`): el cursor rojo se coloca como `SetCursorPos` (centro
  en `sPageColumnXPos + 38`, `fila × 16 + 88`; antes salía 4 px arriba porque `cursor.png` mide 16×24 y se recortaba
  con el origen en el centro de la imagen entera); las teclas se escriben con los textos del original
  (`gText_NamingScreenKeyboard_*` con sus `{CLEAR n}`, en `naming_screen-en.json`, `namingLayout.ts`); y la cabecera
  ✚MOVE ⒶOK ⒷBACK va a la izquierda en (2, 1) como `PrintControls`. **Iconos de botones en todos los textos**:
  `{A_BUTTON}`, `{B_BUTTON}`, `{L_BUTTON}`, `{START_BUTTON}`, `{DPAD_*}`… (`CHAR_KEYPAD_ICON`) ya no salen como
  "?": el pipeline exporta `ui/keypad_icons.png` y `ui.json → keypadIcons` (`sKeypadIcons` de `text.c`) y `GbaText`
  los dibuja con sus colores sobre un hueco de su ancho. Test: `adapters-phaser/test/namingScreen.test.ts`.

## Historia II, hasta la 5ª medalla (FASE 16) — hecha

Por tandas (plan en `CLAUDE.md`). Hecho hasta ahora:

- **Tanda 1**: los 38 mapas de la FASE 16 en el pipeline (Rutas 111–114 y sus casas, Fallarbor, Senda Ígnea, Cascada
  Meteoro, Monte Cenizo, Camino Abrupto, Lavacalda, Torre Espejismo y el gimnasio de Petalburg). `IsSelectedMonEgg`
  (`chosen_mon.is_egg`), `ShakeCamera` (`camera.shake`: la cámara va de un lado a otro como `Task_ShakeCamera`, con
  `SE_M_STRENGTH`) y `ShouldTryGetTrainerScript` (siempre FALSE: los combates contra dos entrenadores ya lanzan sus dos
  scripts). Los `special` que faltan están por tanda en `data-pipeline/test/specialsCoverage.test.ts`.
- **Tanda 2**: la hierba con ceniza (`MB_ASHGRASS` → `ash_grass`) tiene encuentros (antes la Ruta 113 no tenía) y, con
  el paso `STEP_CB_ASH` (`AshGrassPerStepCallback`), al pisarla queda limpia y, con el Saco Hollín, suma ceniza a
  `VAR_ASH_GATHER_COUNT` (hasta 9999; `GameConfig.field.ashGrass`). El desierto (Gafas Aislantes y tormenta de arena),
  la ceniza de la Ruta 113 y las aguas termales ya funcionan con sus scripts y las casillas de clima.
  Probado en el navegador: el pipeline dejaba `setstepcallback` como número (`STEP_CB_*` ahora se conserva por
  nombre; también arregla el suelo agrietado de la Cueva Granito y la Torre Espejismo). Al pisar sale la nube de
  ceniza (`FLDEFF_ASH`: `field_effects/ash.png` y su animación en `field_effects/index.json`, efecto genérico
  `playFieldEffect` del presentador) y la casilla cambia cuando aparece, como `UpdateAshFieldEffect`.
- **Tanda 3**: el teleférico (`CableCar` → `cable_car.ride`, `CableCarWarp` → `cable_car.warp`; `GameConfig.cableCar`):
  fundido, la cabina cruzando en diagonal durante los 570 fotogramas del original (subiendo o bajando según
  `VAR_0x8004`) y la llegada a la otra estación. Los fondos son los cuatro del original (`overworld/GbaBgLayer.ts`:
  fondos de texto de 32×32 casillas que se repiten, con `CopyToBgTilemapBufferRect`/`FillBgTilemapBufferRect` y
  HOFS/VOFS; `overworld/CableCarBackground.ts`): montañas fijas, árboles que se desplazan en diagonal, el suelo que se
  redibuja a trozos (`DrawNextGroundSegmentGoing*`) y la torre del cable, ordenados con la cabina por sus prioridades.
  El pipeline exporta las casillas por paleta (`cable_car/tiles.png`) y los tilemaps en crudo (`cable_car/tilemaps.json`).
  Los sprites (`overworld/CableCarSprites.ts`, `CreateCableCarSprites`): la cabina, su puerta y el jugador dentro
  (su sprite de rival, botando), los nueve trozos de cable, el excursionista que pasa por abajo 1 de cada 64 viajes
  (excursionista, campista o chica de picnic, andando en un sentido u otro) y la ceniza (al subir empieza a caer en el
  fotograma 350; al bajar parpadea y se va desde el 265). La historia del Monte
  Cenizo y de la Cascada Meteoro va con sus scripts, sin `special` nuevos.
- **Tanda 4**: el Recordador de Movimientos de Fallarbor (`Special_HasMoveToRelearn` → `move_relearner.has_move`,
  `TeachMoveRelearnerMove` → `move_relearner.teach`; `setmoverelearnerstate` se ignora porque Esmeralda solo enseña los
  de subir de nivel): los movimientos de subir de nivel de su especie hasta su nivel que no sabe
  (`GetRelearnerLevelUpMoves` con `P_PRE_EVO_MOVES` y `P_ENABLE_ALL_LEVEL_UP_MOVES` a FALSE), "¿Enseñarle X?" y el
  flujo común de aprender (con la ficha para olvidar); salir pregunta "¿Dejar de enseñarle…?". La pantalla es la de
  `move_relearner.c` (`menus/MoveRelearnerScreen.ts`, puerto `runMoveRelearner`): fondo negro, ventana BATTLE MOVES
  (tipo con su nombre de `gTypesInfo`, icono de categoría, PP, potencia, precisión y descripción), la lista con
  CANCEL y flechas, y los mensajes y el sí/no en su propia ventana. El aprendizaje es el `LearnMove` de
  `chooseboxmon.c` (estilo `box` de `MoveLearnFlow`, también el de los tutores): textos del equipo, siempre pregunta si
  dejar de enseñarlo y la ficha para olvidar sustituye a la pantalla mientras se elige. Los nombres salen como en
  expansion (Marshtomp, Rock Smash), sin pasarlos a mayúsculas. La vista de concurso (izquierda/derecha, con los
  corazones de atractivo e interferencia) se hizo con los concursos (FASE 20).
- **Tanda 5 (Torre Espejismo)**: con datos en `GameConfig.specials`, sin nombres en `core`: `randomFlags` (la torre
  aparece 1 de cada 2 veces, siempre con `FLAG_FORCE_MIRAGE_TOWER_VISIBLE`, y deja de salir al coger el fósil),
  `cameraShakes` (los temblores de la torre y del techo con los parámetros del original) y una tabla de casillas para
  que desaparezca (`sInvisibleMirageTowerMetatiles`). `objectDescents`: la copia del jugador baja con la torre (4 píxeles
  por fotograma hasta donde está el jugador, `PlayerDescendMirageTower`); `fallingSprites`: el fósil cae desde arriba de
  la pantalla y se deshace en la arena píxel a píxel, en orden aleatorio (`Task_FossilFallAndSink`). La nube de polvo
  del techo que se desmorona (`CreateCeilingCrumbleSprites`) y el fundido de la torre en el fondo no se dibujan.
- **Tanda 6 (Gabby y Ty)**: los reporteros de la televisión (`domain/tv/Interviewers.ts`, acciones `interviewers.*`,
  `GameConfig.interviewers`): el motor apunta cómo fue el último combate (`GameSession.battleSummary`, como
  `gBattleResults`: los dos primeros Pokémon, el último movimiento, si recibió daño, si se le debilitó alguno, si usó
  objetos y si lanzó Balls); la entrevista lo guarda y cuenta (`GabbyAndTyBeforeInterview`), la frase se escribe con el
  sistema de frases (`EASY_CHAT_TYPE_GABBY_AND_TY`), el programa queda en antena (`GabbyAndTyAfterInterview`,
  `IsGabbyAndTyShowOnTheAir`) y los scripts preguntan el número de entrevista, la última frase, la curiosidad del
  combate y dónde están los reporteros (`GetGabbyAndTyLocalIds`). Su programa sale en la televisión ("En busca de
  entrenadores", `DoTVShowInSearchOfTrainers`): dónde fue la entrevista, cómo fue el combate (de un turno, con Balls, con
  curas, perdiendo a uno o con los dos Pokémon y el último movimiento, de lo copiado al acabar la entrevista) y la
  frase; después sale de antena. Las teles del mapa se encienden también cuando está en antena (`UpdateTVScreensOnMap`).
- Comandos de script nuevos de estos mapas: `trainerbattle_lavaridge` (un combate individual con el local id delante y
  su script de después),
  `giveegg` (el huevo de Wynaut de Lavacalda: `CreateEgg`, al nivel de eclosión y sin contar en la Pokédex) y
  `fadenewbgm` (cambia la música).
- **Entrenadores que ven en todas direcciones** (`TRAINER_TYPE_SEE_ALL_DIRECTIONS` y `TRAINER_TYPE_BURIED`,
  `seesAllDirections` en el mapa): miran al sur, al norte, al oeste y al este, en ese orden. Los del gimnasio de Lavacalda
  quedan enterrados (`setobjectmovementtype … MOVEMENT_TYPE_BURIED`: no se ven) y, al ver al jugador, salen de la arena
  con un salto en el sitio (`SE_M_DIG`) antes de acercarse (la nube de ceniza del original no se dibuja).
  Siguen en el mapa aunque no se dibujen (ven al jugador y ocupan su casilla). El pipeline reconoce
  `trainerbattle_lavaridge` (local id delante) al sacar el entrenador de cada objeto y al elegir qué entrenadores
  exportar, y busca el script en los ficheros de otros mapas (los del sótano están en el del 1F).
- `setobjectxyperm` como el original (`SetObjEventTemplateCoords`): con el objeto en pantalla solo cambia dónde
  aparecerá (`addobject` o al volver al mapa); al cargar el mapa o con el objeto oculto lo coloca ya (la encargada del
  teleférico ya no acaba encima del jugador al bajar).
- `hideobjectat` / `showobjectat LOCALID_PLAYER` esconden y muestran al jugador (la llegada a la Ruta 111 tras la
  Torre Espejismo). Las animaciones por fotograma (el jugador que baja, el fósil) cuentan los fotogramas de 1/60 s
  que pasan de verdad, para durar lo mismo que en el original.

## Arreglos del principio del juego (2026-12-16)

- **La madre con las Deportivas**: no salía a la calle a darlas. Los objetos del mapa se ocultaban según los flags
  antes de `ON_TRANSITION`; en el original se crean después, y ese script es el que la pone delante de casa. Ahora la
  visibilidad se recalcula tras `ON_TRANSITION` (`GameSession.refreshObjectVisibility`).
- **Mote al capturar**: tras la captura se pregunta "¿Quieres ponerle un mote a X?" y se abre la pantalla de nombre
  (también si va al PC, antes del aviso de que se ha enviado).
- **Poké Ball lanzada**: se ve el sprite de la bola que se lanza (`assets/balls/<bola>.png`, cerrada y abierta al
  atrapar o al escaparse el Pokémon) en vez de un círculo dibujado.
- **Borde de los mapas**: fuera del mapa ya no se ve negro, sino el borde de su layout (`border.bin`, los 2×2
  metatiles repetidos como en `GetBorderBlockAt`), por debajo de los mapas conectados.

## Opciones de pokeemerald-expansion (revisión del 2026-12-21)

Se compararon las opciones de `include/config/*.h` con lo que hace el motor y se hicieron las que estaban activadas
por defecto y faltaban (todas llegan por `GameConfig` o por los datos del pipeline, no escritas en el motor):

- **Tinte del mapa según la hora** (`OW_ENABLE_DNS`): `timeTint` (core) sigue `UpdateTimeOfDay` y mezcla los tintes
  de `gTimeOfDayBlend`; el mapa con luz natural se multiplica por ese color (capa con mezcla MULTIPLY).
- **Sprites de hembra** (`P_GENDER_DIFFERENCES`): 101 especies con `sprites.female` (`front_f.png`, `back_f.png`,
  `icon_f.png`), usados en menús y combate (`monSprites`).
- **Gritos de ambiente** (`OW_AMBIENT_CRIES`): `AmbientCries` (core) elige un salvaje del mapa y lo hace sonar cada
  20-40 s con volumen y paneo al azar (solo los de agua en la Ruta 130 sin la isla Espejismo).
- **Derrota de la Gen 4+** (`OW_WHITEOUT_CUTSCENE`): el texto sobre negro y la enfermera (o la madre) que cura;
  también se lanza `EventScript_WhiteOut` (recoloca al señor Briney y reinicia el Alto Mando).
- **Ficha**: A en INFO cambia el mote (si el EO es el jugador) y START en las páginas de movimientos abre el
  Recordador (`P_SUMMARY_SCREEN_RENAME` / `_MOVE_RELEARNER`).
- **Teclado** que pasa a minúsculas tras la primera letra (`AUTO_LOWERCASE_KEYBOARD`), **intro de RHH** tras el
  copyright (`EXPANSION_INTRO`), **aviso de fin del Repelente** con su menú (`I_REPEL_LURE_MENU`), **cajas del PC
  curadas** (`OW_PC_HEAL`) y la **máquina del Centro Pokémon** con sus bolas, el monitor y sin contar los huevos
  (`OW_IGNORE_EGGS_ON_HEAL`).
- **Sombras** bajo todos los objetos (`OW_OBJECT_VANILLA_SHADOWS` a FALSE; no en cuevas, hierba alta, charcos, agua ni
  arena profunda), sprite de hembra en la eclosión y el grito de la intro de RHH.
- **Falta**: nada de esta fase (las opciones de combate que faltaban se hicieron en la FASE 26).

## Calidad y publicación (FASE 26) — hecha

- **Tanda 1**: los objetos escondidos se recogen y el Zahorí los señala (partida `26-hidden-items`); los salvajes llevan
  objetos; la habilidad y el objeto del primero del equipo cambian los encuentros (Sincronía, Gran Encanto, Imán, Presión,
  Vista Lince, Amuleto…); flautas Blanca y Negra, bayas que quitan EV, Monedero y Bote de Polvo.
- **Tanda 2**: la captura como en el original (partida `26b-catch`): cada Poké Ball con su efecto (Malla, Nido, Turno, Acopio,
  Buceo…), captura crítica, la bola que absorbe, rebota y se agita con sus partículas, la ficha de la Pokédex, el mote y
  cambiarlo por uno del equipo; los Pokémon salen y vuelven a su bola.
- **Tanda 3**: lanzar la última bola con R, los datos del movimiento con L, el afecto, rendirse contra un entrenador y el
  dinero que se pierde según las medallas, la tormenta y la niebla que crean campo (con su fondo), los recuadros ocultos en
  las animaciones y los objetos X sobre el compañero.
- **Tanda 4**: la entrada en escena del combate (el fondo que se desliza, la hierba o el agua por delante, los entrenadores y
  salvajes que llegan con él), el jugador de espaldas que lanza la primera bola, los destellos de los variocolor y la animación
  de cada especie al salir, en la ficha, al nacer y en el Salón de la Fama.
- **Tanda 5**: las transiciones de entrada al combate del original, según el sitio, el nivel y el rival: los equipos Aqua y Magma,
  los legendarios, los retratos del Alto Mando (partida `26c-elite-four`) y las del Frente Batalla.
- **Tanda 6 (FASE 26)**: el combate en el que Wally captura a su Ralts se ve entero (partida `26d-wally-catch`); las barras
  de PS y experiencia van a la velocidad de la configuración; los objetos perdidos o cambiados en combate vuelven, y lo
  robado a un salvaje va a la mochila (o vuelve con él si se le captura).
- **Tanda 7 (FASE 26)**: la escena de evolución del original (destellos, fondo que gira, siluetas que se alternan, B la
  para; partida `26e-evolution`) y la de intercambio (la bola, la luz que viaja entre consolas y el cruce; `26f-trade`).
- **Tanda 8 (FASE 26)**: la pose del jugador y la franja con el Pokémon al usar un movimiento de campo, Vuelo, Teletransporte,
  Excavar y la Cuerda Huida con sus animaciones, y las caídas por agujeros y las arenas de Lavacalda (partidas
  `26g-field-moves` y `26h-lavaridge`).
- **Tanda 9 (FASE 26)**: la Pokédex entera: la lista con la rueda de sprites y su menú START, las fichas con huella, ÁREA, GRITO
  (con su onda) y TAMAÑO, y con SELECT la búsqueda y los órdenes de la lista (partida `26i-pokedex`).
- **Tanda 10 (FASE 26)**: el POKéNAV entero: el menú, el mapa con zoom, planos de ciudades y monumentos, MATCH CALL (lista con
  las revanchas, llamar y página de datos), CONDICIÓN (gráfico del equipo y BUSCAR por condición) y CINTAS. También las marcas
  de los Pokémon (círculo, cuadrado, triángulo y corazón), que se ponen en el PC o al BUSCAR, y SACAR/DEJAR al mover en el PC.
  Partida `26j-pokenav`.
- **Tanda 11 (FASE 26)**: pruebas de extremo a extremo en `apps/web/test` (`npm test`; solo estas: `npx vitest run --project
  e2e`): el juego con sus datos y sin navegador. Se cargan todas las partidas de `saves`, se habla con todo lo que hay en todos
  los mapas y se juega la historia (gimnasios, Alto Mando, créditos, Vuelo, caídas, captura, derrota…). Arreglado gracias a
  ellas: el bloqueo al chocar en el hielo, el Castform del Instituto Meteorológico y los combates de Gabby y Ty.
- **Tanda 12 (FASE 26)**: en MOVER del PC, el menú con un Pokémon en la mano, la mano amarilla (SELECT: A actúa sin menú) y,
  con ella, mover varios a la vez manteniendo A.
- **Tanda 13 (FASE 26)**: la ficha de entrenador original, con sus estrellas y su reverso; la Mochila de la Pirámide y su modo de tirar; en
  la mochila, SELECT mueve un objeto y START ordena el bolsillo; todos los objetos del juego (antes faltaban muchos de los que
  se encuentran en el suelo) y los de expansion en uso: mentas, Cápsula y Parche Habilidad, Caramelos Exp., cebos, Miel, Poké
  Flauta… Partida `26k-bag`.
- **Tanda 14 (FASE 26)**: la entrada de los combates con compañero del Frente, los colores del clima exactos (con un shader) y el clima ya
  empezado al entrar en un mapa, Groudon y Kyogre ladeándose al andar, las mezclas de la escena de Rayquaza, y los concursos:
  el salón con su público, su juez y sus participantes (antes salía vacío), el ojo del juez, el turno siguiente, el público que
  salta y el confeti de los resultados.
- **Tanda 15 (FASE 26)**: las animaciones de combate del original, las de verdad: el pipeline compila sus scripts y su código en C a
  JavaScript (`packages/data-pipeline/src/cc`) y el juego los ejecuta en una pequeña máquina con la memoria y el chip de vídeo del
  GBA (`packages/adapters-phaser/src/battle/anims`). Valen para los movimientos, los estados, los objetos, el clima, los cambios de
  características, la Megaevolución y los concursos. Los rivales tienen su sombra y el clima avisa cada turno de que sigue.
- **Tanda 16 (FASE 26)**: los entrenadores piensan como en el original: puntúan cada movimiento contra cada objetivo según lo listos que sean
  (los novatos solo evitan lo que no sirve; los líderes y el Alto Mando comparan golpes, estados, subidas y clima), en dobles cuentan
  con su compañero, cambian de Pokémon y usan objetos cuando les conviene, y solo saben de los tuyos lo que les has enseñado.
- **Tanda 17 (FASE 26)**: rendimiento, revisión general y cierre: las animaciones de combate gastan menos de la mitad, los tests largos ya no pueden dar
  por fallido el despliegue, y si el juego no puede cargar sus datos la página lo dice y deja reintentar.
- **Falta**: nada de esta fase; lo que necesita a otro jugador es de la FASE MULTIJUGADOR.

## Actualización a pokeemerald-expansion 1.18 (2026-12-23)

De `0c7181b26` a `7d5c5cbbe` (225 commits). Datos extraídos otra vez y reglas portadas: qué habilidades se pueden copiar,
cambiar o ignorar, PP de Presión, curaciones, Lanzamiento, Don Natural, Ausente, evoluciones con condición (Feebas ya
evoluciona por belleza), Recogida tras el combate, la IA de entrenadores y el indicador del clima al elegir acción. El
detalle, y lo que queda (menú de información del combate, Comandar: FASE 27), en `CLAUDE.md`.

## Audio (FASE 25) — hecha

- **Sintetizador**: los reproductores de efectos del original (la lluvia no corta el sonido del menú), bucles, reverberación,
  paneo, mono o estéreo, y los modos de grito (débil, al caer, eco…) con la música más baja mientras suenan.
- **Mapa**: la lluvia suena mientras llueve y se calla en los menús; la música se apaga antes de cambiar; las llamadas del
  POKéNAV tienen su ventana con el icono que gira; el bardo de Mauville canta (partida `25-mauville-bard`).
- **Combate**: el aviso de pocos PS, los sonidos de cada lado, la experiencia, los botes de la bola y la música de victoria a su
  tiempo.
- **Falta**: nada de esta fase.

## Formas y mecánicas de expansion (FASE 24) — hecha

- **Tanda 1 (cambios de forma en combate):** las tablas FORM_CHANGE_BATTLE_* y sus habilidades (Modo Daruma, Banco,
  Agrupamiento, Escudo Limitado, Cambio Táctico, Disfraz, Cara de Hielo, Tragamisil, Mutapetito, Cambio Heroico,
  Teracambio, Vínculo), Zacian y Zamazenta coronados y Canto Arcaico.
- **Tanda 2 (Megaevolución y regresión primigenia):** el botón en el menú de movimientos (START), la piedra y el Mega
  Aro, el orden del turno recalculado, los textos, la IA, el indicador junto al nivel y la vuelta al acabar; Groudon y
  Kyogre primigenios y los climas primigenios (también el de Mega-Rayquaza). Partida `24-mega`.
- **Movimientos Z** (Pulsera Z y su cristal): el menú enseña el movimiento Z y su potencia o su efecto; los de estado hacen
  antes su efecto Z. También los de firma y la Ultraexplosión de Necrozma.
- **Dinamax y Gigamax**: tres turnos con más PS y los movimientos Dinamax con sus efectos de campo. **Teracristalización**:
  el teratipo, su bonificación, Teraexplosión, el Teratipo Astral y las formas de Terapagos y Ogerpon. Con la configuración
  de expansion, el jugador no tiene ninguna de las dos en Esmeralda (sus flags valen 0); sí el motor (`GameConfig.gimmicks`).
- **Fuera del combate**: formas por objeto equipado, objetos (Gracídea, Vasija Castigo, néctares…), el Catálogo Rotom y el Cubo
  Zygarde, el PC, la hora y los días; y las fusiones de Kyurem, Necrozma y Calyrex. Partidas `24b-z-moves` y `24c-field-forms`.
- **Falta**: nada de esta fase.

## Frente Batalla (FASE 23) — hecha

- **Tanda 1 (mapas y datos):** los 56 mapas del Frente Batalla (sus siete instalaciones, la recepción, las zonas de
  fuera, el Centro Pokémon, la tienda, los salones, el Salón de Clasificación, el servicio de canje y la casa de Scott)
  y las Carpas de Slateport, Verdanturf y Fallarbor; `frontier.json` con los 300 entrenadores y 882 Pokémon del Frente
  y los de las Carpas (lector `lib/frontier.ts`); las macros de las instalaciones se expanden en el pipeline. Partida
  `23-battle-frontier` (la recepción y el Pase del Frente funcionan).
- **Tanda 2 (lo común):** el reto, el modo de nivel, el equipo elegido (con las reglas del Frente), las rachas y
  récords, los Puntos de Batalla y su ventana, los símbolos y cuándo sale cada Ás.
- **Tanda 3 (Torre Batalla):** retos individuales y dobles: el rival de cada combate (del rango de su
  desafío, sin repetir), su equipo al azar al nivel de la instalación con sus IV, EV, naturaleza y objeto, su frase al
  entrar y al perder, el ascensor, la sala de combate, curar, seguir / descansar / retirarse, rachas, récords y el
  final del reto en el vestíbulo (guardado como SaveGameFrontier: con el equipo entero y en el vestíbulo). Partida
  `23b-battle-tower`. Arreglado de paso: las tablas ON_FRAME / ON_WARP_INTO de los mapas con una constante de valor
  no se cumplían nunca (321 entradas, entre ellas la escena de Scott en el S.S. Tidal) y los alias de variables de
  vars.h (`VAR_TEMP_CHALLENGE_STATUS` = `VAR_TEMP_0`); `set_invisible` en un script silencioso; 18 entrenadores del
  Frente sin Pokémon (macros con parámetros).
- **Tanda 3 terminada:** también los múltiples con compañero de la consola (sala de candidatos, combate dos contra dos),
  el Ás Anabel (equipo de plata y oro, símbolos), la ventana de resultados de las siete instalaciones y la entrevista
  del reportero con su programa de TV. Partida `23c-battle-tower-anabel`.
- **Tanda 4 (Palacio Batalla y Carpa de Verdanturf, en curso):** el estilo del Palacio en combate (los Pokémon eligen
  según su naturaleza), sus funciones y premios, las Carpas (su lista, nivel e IV) y guardar y retomar. Partidas
  `23d-battle-palace` y `23e-verdanturf-tent`. Arreglado de paso: las condiciones de las macros del Frente, los
  movimientos que siguen en la etiqueta siguiente, el resultado del combate en VAR_RESULT y `waitstate` tras un warp.
- **Tanda 5 (Arena Batalla y Carpa de Fallarbor, en curso):** tres turnos por enfrentamiento, puntos de mente y
  técnica, el juicio con el cuerpo y su ventana, sin cambios; las funciones de la Arena y su Carpa. Partidas
  `23f-battle-arena` y `23g-fallarbor-tent`.
- **Tanda 6 (Fábrica Batalla y Carpa de Slateport):** alquiler y cambio con las pantallas del original, el rival y sus
  tres, las pistas de tipo y estilo, IV por desafío. Partidas `23h-battle-factory` y `23i-slateport-tent`.
- **Tanda 7 (Domo Batalla):** el torneo de 16 con su cuadro, las fichas de participantes y combates, los combates
  de la consola, elegir dos de tres, el público y el confeti. Partida `23j-battle-dome`.
- **Tanda 8 (Pirámide Batalla):** pisos de 16 cuadros al azar con su paleta, entrenadores y bolas, pistas, salvajes por
  ronda, oscuridad, su mochila y su menú START. Partida `23k-battle-pyramid`.
- **Tanda 9 (Pike Batalla):** las salas de tres caminos con la pista de la dama, las nueve clases de sala (combate,
  difícil con cura, doble contra dos, curar todo o uno o dos, el estado de Kirlia o Dusclops con su destello gris,
  NPC con sus frases, salvajes por racha y Lucy con su cura previa), la cortina y los objetos equipados que vuelven.
  Partida `23l-battle-pike`. Arreglado de paso: tras un script que lleva a otro mapa (una coordenada, un objeto) corre
  el ON_FRAME del nuevo, y las noticias de la TV (`getpokenewsactive`) estaban tapadas por un caso antiguo.
- **Tanda 10 (el resto):** el servicio de canje de PB y los tutores (listas con su ventana, descripción e icono), el
  Salón de Clasificación, los salones (maníaco, jugador de apuestas, niña de las naturalezas, medidor de IV), el
  Aprendiz (preguntas, mochila MOSTRAR, su frase y su combate en la Torre), el Pase del Frente con su mapa y rendirse
  con HUIR en los combates de instalación. Arreglados de paso: el gráfico de los objetos `var_N` al crearlos y los
  sprites sobre la capa de arriba según la elevación (puentes, cima de la Pirámide).
- **Falta**: nada de esta fase.

## Historia V: Liga y post-game (FASE 22) — hecha

Por tandas: 1) mapas; 2) la Liga (Alto Mando, campeón, Salón de la Fama, créditos); 3) los Regi y el braille; 4) el
resto del post-game (errantes, tiempo anormal, cuevas Terra y Marina, S.S. Tidal, diploma, revanchas de líderes,
lotería, Casa Trampa y Colina Entrenador); 5) el clima con los gráficos del original; 6) las noticias de la TV; 7)
pruebas y documentación.

- **Tanda 1 (mapas, 2026-12-22)**: Calle Victoria, Ever Grande y las salas de la Liga, la Cámara Sellada y las cuevas
  de los Regi, las cuevas Terra y Marina, la Cueva de Máximo, el Pasadizo del Desierto, las cuevas Alterada y
  Artesana, el S.S. Tidal, la Colina Entrenador y los puzles 2–8 de la Casa Trampa (55 mapas). Las fuentes
  `narrower` del original y la elección de fuente que cabe (`fontToFit`, GetFontIdToFit) en el cartel del nombre del
  mapa. Partida `22-ever-grande`.
- **Tanda 2 (Liga, hecha)**: el fin del juego (`GameClear`: cinta de campeón, el equipo al Salón de la Fama y
  continuar en el cuarto del jugador), el club de fans al terminar, la máquina de grabar del Salón con sus monitores
  (`field.ballMachines`) y la pantalla del Salón de la Fama de `hall_of_fame.c` (guarda, los Pokémon uno a uno, el
  confeti y el jugador); después los créditos de `credits.c` (la bici con el rival por el mar, el bosque y la ciudad,
  las páginas de nombres, los Pokémon capturados y "THE END") y vuelta al título. El Salón de la Fama del PC de los
  Centros Pokémon (los equipos guardados, con el efecto de encender la pantalla). Partidas `22b-pokemon-league`,
  `22c-hall-of-fame` y `22d-hall-of-fame-pc`.
- **Tanda 3 (los Regi y el braille, hecha y probada)**: el texto en braille con su fuente y su
  ventana, los puzles de Excavar, Golpe Roca y Destello de la Cámara Sellada, las Ruinas del Desierto y la Tumba Antigua,
  la vuelta de Regice, Wailord y Relicanth en la sala interior con sus temblores y el combate de los Regi con su música.
  Partidas `22e-sealed-chamber-outer` a `22i-ancient-tomb`.
- **Tanda 4 (post-game, en curso)**: el S.S. Tidal (el menú de destinos del puerto con los billetes, el viaje por
  pasos y el ojo de buey con el barco; probado, partida `22k-ss-tidal`), el diploma de la Pokédex (Hoenn o nacional; partida `22j-diploma`) y Latios o
  Latias errantes (cambian de ruta, salen en la hierba de su ruta, huyen, guardan sus PS y se ven en el mapa de zonas de
  la Pokédex) y el tiempo anormal (el Instituto Meteorológico avisa, la sequía o el aguacero en su ruta y la entrada a
  las cuevas Terra o Marina; partidas `22l` y `22m`), las revanchas de los líderes (partida `22n-roxanne-rematch`), la
  Casa Trampa (`22o`) y la Colina Entrenador: pisos generados por modo, entrenadores de instalación, reloj, premios,
  tablón de tiempos y guardar desde el script (partidas `22p`–`22r`). Probado todo en el navegador.
- **Clima (tanda 5):** la lluvia, la tormenta (relámpagos y truenos), el aguacero, la nieve, las nieblas, la ceniza, la
  arena con sus remolinos, las burbujas, las nubes, la sombra, la sequía y el tiempo anormal de Arrecípolis con los
  sprites y la lógica de `field_weather_effect.c` (extractor `weather`).
- **Noticias y brotes (tanda 6):** las noticias Pokémon con sus días especiales (rebajas de Slateport, día de servicio
  del Casino) y los brotes masivos que anuncia la tele (partidas `22s` y `22t`).
- **Falta** (apuntado en CLAUDE.md): nada de esta fase; los programas de TV que solo salen con otros jugadores o por la mezcla
  de registros van a la FASE MULTIJUGADOR; el sonido de la lluvia (FASE 25) y las tablas de color exactas con un shader (FASE 26); rendirse en los combates de instalación va a la FASE 23. Las islas de evento (Isla Sur, Isla Ombligo, Isla Lejana e Isla
  Origen) van con el Regalo Misterioso (FASE MULTIJUGADOR).

## Historia IV (FASE 21) — hecha

- **Tanda 1 (mapas)**: Rutas 124–134 (y su fondo marino), Mossdeep, Centro Espacial, Cueva Cardumen, Cueva Submarina,
  Arrecípolis, Cueva Abisal, Pilar Celeste y Pacifidlog (85 mapas). Los `special` que faltan están en
  `specialsCoverage.test.ts`, por tanda.
- **Tanda 2 (Mossdeep)**: el gimnasio de Tate y Liza con el puzle de casillas giratorias (`rotating_tile_puzzle.c`:
  los objetos de las flechas del color pisado avanzan sin animar el sprite y giran en sentido antihorario) y las
  baldosas de teletransporte (`DoMossdeepGymWarp`: el mapa vuelve con los objetos donde estaban, con `se_warp_in` /
  `se_warp_out`). `setmaplayoutindex`: el pipeline exporta los layouts alternativos que usan los scripts de cada mapa
  (`WorldMapData.layouts`) y el motor los aplica al cargarlo; de paso se arreglan el laboratorio de Birch con la mesa y
  la Ruta 111 sin la Torre Espejismo, que antes se ignoraban. Mareas de la Cueva Cardumen (`UpdateShoalTideFlag`, por
  horas), `GetWeekCount` (semanas desde que empezó el reloj del juego), `SetCB2WhiteOut` y
  `GetPokeblockNameByMonNature`. Arreglado de paso: el extractor de gráficos lee `obj_frame_tiles` (salen la sombra
  del submarino, Rayquaza quieto y el S.S. Tidal).

- **Tanda 3 (Buceo y Cueva Submarina)**: `setdivewarp` (sFixedDiveWarp: adónde se bucea o emerge en un mapa sin
  conexión de buceo, como la Cueva Submarina o Arrecípolis); encuentros buceando en las algas (`MB_SEAWEED` y
  `MB_SEAWEED_NO_SURFACING`, que antes se trataba como fondo sin encuentros) y sin encuentros en el agua de Arrecípolis
  (`MB_SOOTOPOLIS_DEEP_WATER`, como en `metatile_behavior.c`). La escena del despertar de Kyogre: el efecto de los
  orbes (`DoOrbEffect`/`FadeOutOrbEffect`: el círculo de color que crece, la cámara que tiembla y la mezcla que se
  apaga), `dofieldeffectsparkle`, `Script_FadeOutMapMusic`, `fadescreenspeed`, fundido a blanco (`FADE_TO_WHITE`,
  `warpwhitefade`) y `fadeoutbgm`/`fadeinbgm`. Arreglado de paso: en el desierto de la Ruta 111 no salían Pokémon
  (`MB_DEEP_SAND` tiene encuentros) y `setescapewarp` con tres argumentos leía mal la casilla.

- **Tanda 4 (crisis de Arrecípolis y Rayquaza)**: la cámara como objeto (`SpawnCameraObject` / `RemoveCameraObject`:
  la vista se mueve por los pasos del objeto y, al quitarlo, se queda donde está y sigue al jugador desde ahí, como en
  el original), pasos en diagonal, `slide_*`, `lock_facing_direction`, el combate legendario
  (`BattleSetup_StartLegendaryBattle` con la música de cada especie) y `StorePlayerCoordsInVars`. La escena de Rayquaza
  (`rayquaza_scene.c`, extractor `rayquazaScene`): la pelea de Groudon y Kyogre con las nubes en franjas (scanlines),
  la lluvia y los relámpagos (`BlendPalettesGradually`), Rayquaza volando (fondo afín que se acerca y flota) con el
  humo, el rayo de luz que se abre y Rayquaza bajando, la carga con las estelas y el temblor, y la persecución con los
  anillos del grito y Groudon y Kyogre retirándose. Arreglado de paso: `ShakeCamera` y el temblor de los orbes
  borraban el encuadre de la cámara al terminar.

- **Tanda 5 (Arrecípolis después)**: el hielo fino del gimnasio de Plubio (`STEP_CB_SOOTOPOLIS_ICE`: se agrieta a los 4
  fotogramas de pisarlo, el agrietado se rompe y hace caer al sótano; cada casilla pisada se apunta en la variable de
  su fila y `SetSootopolisGymCrackedIceMetatiles` la restaura al cargar el mapa; las escaleras se abren con los pasos).
  Los concursos de tamaño de Seedot y Lotad (`pokemon_size_record.c` portado: el número de 16 bits de personalidad e
  IV, la tabla de tamaños con sus cuentas en u64 y la altura en pies y pulgadas como `ConvertMonHeightToImperialString`;
  el récord de partida es el de Marco). Arreglado de paso: tras caer por un agujero el jugador seguía invisible.

- **Tanda 6 (Rutas 129–134 y Pacifidlog)**: los movimientos forzados (`sForcedMovementTestFuncs` de
  `field_player_avatar.c`): las corrientes arrastran al jugador (6 fotogramas por casilla) hasta que choca, el hielo
  de la Cueva Cardumen lo hace resbalar sin mover los pies, y las flechas de andar y de deslizarse. Los troncos
  flotantes de Pacifidlog (`PacifidlogBridgePerStepCallback`: se hunden al pisarlos, el de atrás sube y suena el
  chapoteo) y, que faltaban de la FASE 18, los puentes de Fortree (`FortreeBridgePerStepCallback`, con su rebote y
  sin el BUGFIX, como el original). El regalo semanal de Pacifidlog, la isla Espejismo (`IsMirageIslandPresent`, con
  el número que avanza cada día con `ISO_RANDOMIZE2`) y `SetShoalItemFlag` (la sal y las conchas vuelven cada día).

- **Tanda 7 (pruebas)**: el extractor de scripts lee todos los `enum` de `include/constants` (las comparaciones con
  `COMPARE_SIZE_*` nunca coincidían) y avisa de las constantes que se quedan sin resolver en una comparación. Partidas
  de cada zona (`21-route124` a `21o-fortree-bridge`). Probado en el navegador: el gimnasio de Mossdeep (puzle y
  teletransporte), las mareas, el buceo hasta la Cueva Submarina, la escena de Kyogre con el orbe, la cámara de
  Arrecípolis y el Pilar Celeste, la escena de Rayquaza entera, el hielo del gimnasio de Plubio, las corrientes, los
  troncos de Pacifidlog, el hielo de la Cueva Cardumen, el concurso de Seedot y los puentes de Fortree.
- **Casino de Mossdeep** (añadido el 2026-12-21): sus dos plantas, los carteles de récords de Pokémon Salto y Dodrio
  Bayas (`specials.recordBoards`) y el anciano, que sin adaptador inalámbrico lo dice. Partida
  `21p-mossdeep-game-corner`. Arreglado de paso que los menús `multichoice` no salían desde la tanda 7.
- **Pruebas en el navegador (2026-12-21)**: intro de RHH, tinte por hora, sombras, ficha, aviso del Repelente, derrota
  de la Gen 4+, Plubio, Cascada y bucear. Arreglados de paso: `compare` de un argumento, el cursor de movimientos (fondo
  oscuro), el resumen del equipo al empezar (barra y bolas del original), el sprite bajo el agua y el compañero de los
  combates `multi_2_vs_*`. Probados el 2026-12-22: el Centro Espacial con Máximo, la casa de Máximo (Buceo y Beldum),
  la Cueva Abisal con Plubio y los encuentros en las algas.
- **Ruta 115 y Guarida Magma** (huecos de fases anteriores, hechos el 2026-12-21): la ruta al norte de Rustboro y las siete
  salas de la guarida, con la entrada que abre el Emblema Magma y la escena de Maxie y Groudon. Partidas `04e-route115`,
  `18e-jagged-pass-hideout` y `18f-magma-hideout-4f`.
- **Falta** (apuntado en CLAUDE.md): el entrenador del e-Reader y los minijuegos del Casino de Mossdeep (FASE MULTIJUGADOR).

## Concursos (FASE 20) — hecha

- **Pokécubos y licuadora**: `BerryBlenderGame` (`berry_blender.c`: velocidad, flecha, aciertos y la IA de los rivales con
  sus fallos), `calculatePokeblock` y la pantalla completa; USAR desde el estuche (darle el Pokécubo a un Pokémon: la
  pantalla de condiciones con su gráfica, `feedPokeblock` con naturaleza y brillo); CONDICIÓN y CINTAS en el POKéNAV.
- **Motor de concursos** (`ContestGame`, `ContestAi`): primera ronda por condición, las 5 actuaciones con los 48 efectos,
  combos, repeticiones, nervios, público y juez, y la IA de `contest_ai_scripts` interpretada sobre los datos.
- **Inscripción y salas**: `TryEnterContestMon` con el menú del equipo (`ChooseContestMon`), rivales por rango y
  categoría, `DoContestHallWarp` a la sala, `SetContestTrainerGfxIds`, la presentación del MC y la entrega de la cinta.
  Arreglado de paso: las categorías `CONTEST_CATEGORY_*` (enum de `global.h`) no se resolvían en los `switch` de los
  scripts, y `specialvar` con un `special` de concursos devolvía siempre 0.
- **Escena del concurso** (`ContestScreen.ts`): público, interfaz y juez, recuadros en el orden de turno (el del jugador
  en verde), corazones de BG0 (rojos y negros, 8 por línea), estrellas de condición y símbolos de estado (círculo,
  onda, X), medidor de aplausos que entra y sale, corazones deslizantes con los puntos totales, el telón al empezar y en
  cada ronda, elegir movimiento con su descripción y los corazones de APPEAL/JAM, mensajes del original y la animación
  del movimiento (la misma aproximación que en combate).
- **Resultados** (`ContestResultsScreen.ts`): cabecera de rango y categoría, iconos, estrellas y corazones, el recuadro
  que entra deslizándose, las barras que crecen casilla a casilla, los puestos, el icono del ganador que salta, el
  estandarte con el ganador y "{entrenador}'s {Pokémon} won!"; al pulsar A los cuatro quedan vistos en la Pokédex.
- **Cuadros** (`ContestPaintingScreen.ts`, `domain/painting/ImageProcessing.ts`): los 13 ganadores guardados
  (`PlayerStateData.contestWinners`: salón con `gDefaultContestWinners` y museo), el del artista, `showcontestpainting`
  con su marco (salón, museo o artista), leyendas, mosaico y los filtros de `image_processing_effects.c` portados tal
  cual. Como expansion, el efecto sale de `gContestCategoryInfo[].stdString` (solo DULZURA lleva filtro: puntillismo).
  `SaveMuseumContestPainting`, `CountPlayerMuseumPaintings` y la cinta del artista (`GiveMonArtistRibbon`).
- **Dama de Lilycove de concursos**: su Pokémon según la categoría, darle Pokécubos desde el estuche (modo DAR),
  quién dio el de más brillo y su programa de TV. **Entrevista "Bravo Trainer"** del vestíbulo (dos palabras) y su
  programa (`bravo_trainer_pokemon_profile`).
- **CONTEST MOVES** en la ficha (iconos de categoría, corazones y descripción) y la vista de concurso del Recordador de
  Movimientos (izquierda/derecha o L/R).
- Partidas `20-contest-lobby` y `20b-contest-reception`. Probado en el navegador: inscripción, las 5 rondas, resultados,
  premio, ganadores guardados y la ficha.
- **Falta**: los programas de TV Contest Live Updates,
  Spot the Cuties y 3 Cheers for Pokéblocks, que solo salen con otros jugadores (FASE MULTIJUGADOR). Sin probar en el navegador: cuadros, dama de concursos,
  entrevista y vista de concurso del Recordador (cubiertos por tests).

## Zona Safari (FASE 19) — hecha

- **Tanda 1 (mapas y entrada)**: las zonas sur, suroeste, norte, noroeste, sureste y noreste y la casa de descanso.
  `EnterSafariMode` / `ExitSafariMode` (`GameConfig.safari`, `PlayerStateData.safari`: 30 Safari Balls y 500 pasos),
  cada paso descuenta (`SafariZoneTakeStep`, y a cero "¡Se acabó el tiempo!"), el menú START de la Zona (RETIRARSE
  primero, sin POKéNAV ni GUARDAR, con la ventana "SAFARI BALLS / Stock") y `ScriptCheckFreePokemonStorageSpace`.
  `ExitSafariMode` deja el programa del club de fans de la Zona (sale por mezcla de registros, FASE MULTIJUGADOR).
  Arreglado de paso: los scripts `ON_FRAME` no se comprobaban tras un script lanzado desde el menú START.
- **Tanda 2 (combate safari)**: BALL / POKéCUBO / ACERCARSE / HUIR (`gText_SafariZoneMenu`, "What will {jugador} do?"),
  el recuadro `healthbox_safari` con las bolas que quedan, `safariCatchFactor` (ratio × 100 / 1275) y `safariEscapeFactor`
  (3), ACERCARSE (+4/+3/+2/+1 de captura, +4 de huida), POKéCUBO (`sPkblToEscapeFactor`, con el fallo del original), el
  salvaje que observa o huye (`AI_Safari`: huida × 5 %), HUIR siempre escapa, la Safari Ball (×1 con
  `B_SAFARI_BALL_MODIFIER = GEN_LATEST`) y `CB2_EndSafariBattle` (sin bolas a mitad de combate: `setwarp` a la entrada;
  tras capturar con la última: "Your SAFARI Game is over"). El lanzamiento de cualquier Ball dice ya "You used X!"
  (`STRINGID_PLAYERUSEDITEM`), como el original.
- **Tanda 3 (comederos de Pokécubos)**: `MB_POKEBLOCK_FEEDER` con su script, `GetPokeblockFeederInFront`,
  `OpenPokeblockCaseOnFeeder` (el estuche llega con la FASE 20), 10 comederos de 100 pasos y `PickWildMonNature` (80 %
  una naturaleza a la que le gusta el Pokécubo del comedero cercano; `PokeblockGetGain`). Nombres de los Pokécubos en
  `strings-en.json` (`gPokeblockNames_*`).
- **Estuche de Pokécubos** (`pokeblock.c`, hecho después para cerrar la fase): fondo, estuche que se agita, lista con
  "Lv" y "Stow CASE.", iconos de sabores y suavidad, SELECT para cambiar de sitio (resaltado rojo y línea de
  intercambio), TIRAR con sí/no; se abre desde la MOCHILA (objeto clave), con POKéCUBO en el combate safari
  (`PokeblockAction_UseInBattle`: el salvaje reacciona según su naturaleza; animación `gBattleAnimGeneral_PokeblockThrow`)
  y en el comedero (`OpenPokeblockCaseOnFeeder`). `PlayerStateData.pokeblocks` (40 huecos) y `PokeblockService`.
  Arreglado de paso: `waitbuttonpress` no esperaba (los `message` + `waitbuttonpress` se cerraban solos).
- **Tanda 4**: partida `19b-safari-zone` y pruebas en el navegador (capturar, quedarse sin bolas, comedero).
- **Modo desarrollo**: `PUBLIC_DEV_MODE` (`apps/web/.env`, `.env.example`) decide si `?save=<nombre>` carga las partidas
  de prueba y si la consola tiene `window.pokejs`; GitHub Pages se despliega con él activado.

## Historia III: hasta la 6ª medalla (FASE 18) — hecha

- **Tanda 1 (mapas y datos)**: 64 mapas nuevos en `INITIAL_SCOPE`: Rutas 118–123 (la 122 para llegar al Monte Pírico
  surfeando y la 123 que la une con la 118, con la casa del Maestro de Bayas), Instituto Meteorológico, Losa Ardiente,
  Fortree con su gimnasio, Monte Pírico, Lilycove (grandes almacenes, museo, motel, club de fans, Olvida-movimientos,
  puerto y vestíbulo de concursos) y la Guarida Aqua. Sin la Zona Safari (FASE 19) ni el Salón de Concursos (FASE 20).
  Los `special` que faltan están en `specialsCoverage.test.ts` por fase y tanda (los de concursos, licuadora y la dama
  de concursos a la FASE 20; el S.S. Tidal, el diploma y el tiempo anormal a la FASE 22; los de cable a la FASE
  MULTIJUGADOR). Nuevo comando `random` (VAR_RESULT al azar). Partida `18-route118`.
- **Tanda 2 (Rutas 118–123 e Instituto Meteorológico)**: tiempo que cambia cada día en las Rutas 119 y 123
  (`GameConfig.weatherCycles` sacado de `sWeatherCycleRoute119/123`, `weatherCycleStage` que avanza con los días como
  `UpdateWeatherPerDay`, y los `special` en la tabla `specials.weatherCycles`); `IsGrassTypeInParty` con la tabla genérica
  `specials.partyHasType` (la chica de la MT Gigadrenado de la Ruta 123). Los Kecleon invisibles de las Rutas 119 y 120
  (Detector Devon), el Instituto Meteorológico (Castform), la Losa Ardiente y el rival de la Ruta 119 funcionan con lo
  que ya había (objetos invisibles, `set_visible`, `ON_RESUME` tras el combate).
  Música: la Ruta 118 suena como la 110 al oeste y como la 119 al este (`field.splitMusic`, `MUS_ROUTE118`) y el
  Instituto Meteorológico tomado por el Team Aqua suena como el Monte Cenizo (`field.locationMusic`).
- **Tanda 3 (Fortree y el gimnasio de Alana)**: puertas giratorias (`rotating_gate.c`): las tablas (puzles, brazos,
  giros y barridos) en `GameConfig.rotatingGates`, las reglas en `domain/world/RotatingGates.ts` (empujar un brazo la
  hace girar si no choca con la pared; si no, bloquea), su orientación en la sesión (`RotatingGate_InitPuzzle`), y el
  adaptador las dibuja (`RotatingGate_InitPuzzleAndGraphics`, sprites de `graphics/rotating_gates`) y las gira 90°
  con su sonido. La tienda de adornos de Fortree y el Kecleon que corta el paso funcionan con lo que ya había.
- **Tanda 4 (Ruta 121 y Monte Pírico)**: sin código nuevo: los orbes, el Team Magma y el Team Aqua, la anciana de la
  cima y la niebla funcionan con lo que había.
- **Tanda 5 (Lilycove)**: el Olvida-movimientos (la ficha en modo elegir movimiento, Surf protegido si nadie más lo
  sabe), el ascensor de los grandes almacenes (`specials.dynamicWarpVars` para la planta, sacudida al moverse), la
  lotería (número del día en `VAR_LOTTERY_RND_L/H`, premio por cifras del ID que coinciden: `GameConfig.lottery`),
  `bufferstdstring` (los textos de `gStdStrings`), el último dígito del ID (las bayas de la Ruta 120) y el club de fans
  (`GameConfig.fanClub`: quién es fan, cuántos hay, perderlos con el tiempo y de quién hablan los demás). Las
  entrevistas de TV (`InterviewBefore/After`, el reportero del club de fans de Slateport y el de Lilycove tras la Liga)
  y la dama de Lilycove: hechas después (ver abajo).
- **Entrevistas de la tele** (`InterviewBefore/After`): el reportero del club de fans de Slateport (carta al club u
  opiniones, según el mote) y el del museo (lo que pasó hace poco) graban un programa con la frase del jugador
  (`session.interviewDraft`, pantallas de frases `EASY_CHAT_TYPE_INTERVIEW` y `_FAN_CLUB`), y sus guiones salen en la tele
  con el mismo azar que el original. El especial del club de fans de Lilycove y el programa del club pasan por los
  registros de cable (FASE MULTIJUGADOR), como en el original.
- **La dama de Lilycove** (`LilycoveLadyService`, `GameConfig.lilycoveLady`): su tipo sale del ID del jugador; la de
  favores pide un objeto de un tipo (la mochila en modo dama: DAR) y al quinto (o con el mejor) da su premio; la de
  preguntas hace las suyas o las del jugador (la pantalla de frases en modo pregunta: la pregunta fija y el hueco de la
  respuesta, o escribir pregunta y respuesta con los avisos del original; la mochila en modo CONFIRMAR para el premio).
  La de concursos es de la FASE 20.
- **Igual que el original** (antes eran simplificaciones): la ventana "Now on:" del ascensor y su viaje (la cámara
  vibra, las luces de la ventanilla, sus sonidos), el parpadeo del ordenador de la lotería y el azar al perder fans.
- **Tanda 6 (Guarida Aqua)**: sin código nuevo (casillas de teletransporte como warps, entrenadores, Electrode).
- **Tanda 7 (partidas)**: `18b-fortree`, `18c-gym-winona` y `18d-lilycove`. Sin probar en el navegador (el servidor
  de desarrollo estaba parado).

## Bases secretas (FASE 17) — hecha

- **Tanda 1 (datos)**: los 24 mapas de base (`SecretBase_*`, con los scripts compartidos de `SecretBase`); los huecos de
  las rutas como eventos `secret_base` con su `baseId`; comportamientos de casilla propios (`secret_base_spot`,
  `secret_base_door`, `secret_base_pc` y los de los adornos; `MB_SECRET_BASE_BREAKABLE_DOOR` ya no se toma por una
  puerta); dentro de una base se exportan todos los metatiles de su tileset con su tipo de capa. `decorations.json`
  completo: permiso (suelo, suelo pisable, detrás, pared o sprite), tamaño, metatiles o gráfico (con su número para
  `VAR_OBJ_GFX_ID_*`), elevaciones de la tarima y el tobogán, y los 42 iconos propios (`assets/decorations`).
- **Tanda 2 (Poder Secreto y la base)**: `SecretBaseService` y `GameConfig.secretBases` (grupos, entradas, metatiles,
  scripts y animaciones): mirar un hueco hacia arriba lanza `SecretBase_EventScript_CheckEntrance`; Poder Secreto (desde
  el script o desde el equipo) muestra al Pokémon, su animación (roca, enredadera —invertida a la derecha del árbol— o
  arbusto, con su sonido) y abre la entrada; se entra, se avanza y "¿Hacer aquí tu base?": sí deja al jugador delante
  del PC, no la deshace. La entrada queda abierta en el mapa y se entra empujando hacia arriba contra ella; se sale por
  la alfombra. El PC de la base parpadea al encenderse y su menú: PACK UP (mudarse: sin base y fuera, con la entrada
  cerrada) y DECORATION. El warp de la base espera al `waitstate` como el original. `GameConfig.behaviorScripts`
  da los scripts de las casillas que el motor no conoce (el PC de la base). Lo de otros jugadores (sus bases, combates y
  REGISTRO) llega por mezcla de registros (FASE MULTIJUGADOR).
- **Tanda 3 (decorar)**: el PC de adornos de `decoration.c` (`DecorationService` en `core`, `DecorationScreen` en el
  adaptador): DECORAR / GUARDAR / TIRAR / CANCELAR con su descripción en el cuadro, las categorías con "tenidos/caben"
  (en la habitación solo MUÑECO y COJÍN en color), la lista de cada una con la bola roja (en la base) o azul (en la
  habitación), el resumen y la descripción. Colocar se hace en el mapa: el adorno parpadea donde va, con el jugador
  decorando al lado y la cámara siguiéndolo; las reglas de `CanPlaceDecoration` (suelo, detrás con la fila de arriba en
  la pared, pared, muñecos solo sobre lo que los aguanta y con objetos libres, nada de capa alta donde estaba el
  jugador) están en `domain/decoration/Decorating.ts`, con "¿Ponerlo aquí?" y "¿Dejar de decorar?". GUARDAR usa el
  cursor de caja (devolver al PC lo que hay debajo, con los muñecos que tenga encima un mueble; sobre el PC o con B,
  "¿Dejar de guardar?"); TIRAR pide confirmación y no deja tirar lo que está puesto. Al cerrar el menú de la base se
  vuelve al menú del PC (`SecretBase_EventScript_PCCancel`). El PC de la habitación (DECORACIÓN) abre el mismo menú
  y los muñecos y cojines de la habitación se ven al entrar. Los muñecos, cojines y el jugador decorando se exportan
  como `field_props`; las bolas y el cursor de caja en `assets/decorations/ui`.
- **Tanda 4 (usar los adornos)**: `GameConfig.secretBases.decorationEffects` y `SecretBaseService.afterStep`
  (`STEP_CB_SECRET_BASE`): los globos y la bola de barro revientan al pisarlos (tres metatiles cada 7 fotogramas, con su
  sonido), la puerta rompible se abre al entrar de frente o de espaldas, las alfombras musicales tocan su nota, la de
  purpurina brilla, la de salto hace saltar dos veces y la de giro hace girar al jugador y lo devuelve a la casilla de
  la que venía (que cuenta como pisada: si es otra alfombra o un globo, también actúa). Mirar el adorno de arena lo derrumba (`FLDEFF_SAND_PILLAR`, columna de arena y base rota); los escudos
  y televisores (`InteractWithShieldOrTVDecoration`) dicen su texto. Los `CheckInteractedWithFriends*` solo cuentan
  para el programa de TV de la base de un amigo (FASE MULTIJUGADOR) y se ignoran. Partida `17b-secret-base`.
- **Tanda 5 (tiendas de adornos)**: `pokemartdecoration` y `pokemartdecoration2` (`MartFlow.runDecorations`): COMPRAR /
  SALIR, la pantalla de compra con el precio, la descripción y el icono de cada adorno, uno cada vez ("¿Es este?" /
  "¿Querías…?", según la tienda), y lo comprado va al PC de casa si cabe en su categoría ("El sitio para … está lleno").
  Los adornos sin icono propio lo tienen ahora: sus metatiles con el tileset de la cueva roja (como el original) o el
  sprite de los muñecos y cojines. Probado en los puestos de Slateport; las de Fortree, Lilycove y la floristería de la
  Ruta 104 usan lo mismo cuando se exporten sus mapas (FASE 18).
- De paso: los `dofieldeffect` se exportaban como número (`FLDEFF_*` se conserva ahora por nombre), y Corte, Golpe Roca,
  Fuerza, Surf, Cascada, Buceo y la cura del Centro no hacían su efecto desde los scripts.

## Revisión de arquitectura y extras (2026-12-09)

- **Extras de OPCIONES** revisados (paginación con L/R, avance rápido x1–x20 con Mayús izq. y Bloq Mayús —también
  en macOS—, KEYBOARD con las flechas de la fuente GBA, exportar/importar partida y el botón FF táctil), con tests en
  `packages/adapters-phaser/test/optionsExtras.test.ts`. Se quitó MODO BOTONES (ver "Excepciones").
- **Carpeta `emerald/`** y `GameDefinition` (ver "Crear un juego con el motor"): título, presentación del profesor,
  inicial y camión salen del motor; `IntroData` salió de `core`.
- **`core` sin Mauville ni Dewford**: `RotatingNpc` y `TrendyPhrase` genéricos con su tabla de `specials` en
  `GameConfig`; partidas antiguas migradas al cargar.
- Arreglos: texto del reloj de pared pasado a `core-en.json` (`clock.set`, `clock.shows`); `case 'bufferboxname'`
  duplicado y muerto en `ScriptEngine`; nombre del jugador vacío = uno de los propuestos al azar, como el original;
  nombre de respaldo del motor neutro (`title.default_name`); dos errores de tipos de `data-pipeline`
  (`items.ts`, `battleInterface.ts`).
