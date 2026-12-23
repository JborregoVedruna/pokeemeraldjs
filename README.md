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

## Teclado y opciones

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

## Histórico

Lo que se hizo en cada fase de la migración está en [`docs/historico.md`](docs/historico.md), y lo que queda por hacer, en
`CLAUDE.md`.
