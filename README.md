
# pokejs

Motor RPG 2D estilo Pokémon para navegador, con datos y reglas migrados desde
`pokeemerald-expansion` (carpeta hermana `../pokeemerald-expansion`).

## Extras propios del juego (prohibido borrar o sobrescribir)

**Regla:** Todas las funcionalidades extra añadidas por el usuario en el juego que no estén en `pokeemerald-expansion` **no se van a borrar ni a sobrescribir nunca y estarán ahí siempre**: en cualquier fase, refactor o reorganización del proyecto, al regenerar los datos y en todos los juegos del motor (la intro de créditos es de Esmeralda).

Lista de extras que deben conservarse siempre:

- **Paginación del menú de opciones:** Si hay más opciones y no caben todas en pantalla, se usará **R** para ir a la siguiente página y **L** para ir a la anterior. La última línea tiene los botones **PREVIOUS**, **NEXT** y **CONTINUE**, que guarda y sale (sustituye a CANCEL).
- **Fast forward en el menú de opciones:** Poder elegir el fast forward entre **x1 (desactivado), x2, x4, x10 y x20** (por defecto x20; `FAST_FORWARD_SPEEDS` en `input/fastForwardToggle.ts`). El fast forward se activará manteniendo pulsada la tecla **Mayús izquierda**, y el botón **Bloq Mayús** funcionará como activador/desactivador (toggle) del fast forward sin necesidad de mantenerlo pulsado.
- **Submenú BATTLE RULES en el menú de opciones:** las reglas de combate de cada generación (GAME, de GEN 1 a GEN 9 y CHAMP.), todas a la vez o una a una.
- **AUDIO en el menú de opciones:** silencia todo el juego sin tocar MÚSICA ni EFECTOS.
- **Submenú Keyboard en el menú de opciones:** Habrá una opción **Keyboard** que, al entrar, abrirá un submenú para cambiar todas las teclas del juego.
- **Exportar e importar save en el menú de opciones:** Habrá dos opciones para importar o exportar partidas guardadas: una para **exportar save** (que descargará el JSON completo) y otra para **importar save** (que importará el JSON completo).
- **Intro de créditos propia:** PRET x RHH x JUAKYLC, POKEEMERALD EXPANSION JS y un Metagross variocolor, antes de la película de Esmeralda.
- **Botón FF en el mando táctil:** en móvil, un botón FF arriba en el centro activa/desactiva el avance rápido (igual que Bloq Mayús).
- **Una partida por juego**, como en el original.
- **EVENTOS en el menú principal**: la lista de los eventos del juego, todos apagados de fábrica; el que se enciende pasa en la partida (ver «Eventos especiales»).
- **La hora es siempre la del dispositivo:** no se puede poner a mano.
- **Sin MODO BOTONES** (ver «Excepciones»).
- Sus tests están en `apps/web/test/ownExtras.test.ts` y `packages/pokeengine/test/optionsExtras.test.ts` y deben pasar siempre.

## Excepciones: lo que no se migra

Cosas del original que no se van a migrar a propósito (no son tareas pendientes de ninguna fase):

- **MODO BOTONES** (OPCIONES: NORMAL / LR / L=A): choca con los controles propios (L/R cambian de página en
  OPCIONES y las teclas se reasignan en KEYBOARD) y no aporta en navegador.

## Arquitectura y por qué

Esta sección explica cómo está organizado el proyecto y la razón de cada decisión. La separación en
paquetes y la arquitectura hexagonal del núcleo venían marcadas en el encargo inicial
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

Los proyectos se desarrollan a la vez y están muy acoplados en el tiempo: casi cualquier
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
herramientas que instalar ni aprender, y para seis paquetes no hace falta caché de builds ni
orquestación. Si el proyecto creciera mucho, se podría añadir Turborepo encima sin reorganizar nada.

**Por qué los paquetes exportan el código fuente** (`"exports": "./src/index.ts"`) en vez de una
versión compilada: nadie consume estos paquetes fuera del monorepo, así que compilarlos por separado
solo añadiría un paso más y la posibilidad de usar una versión vieja. Vite (vía Astro), Vitest y `tsx`
leen TypeScript directamente.

### Los proyectos

| Paquete | Qué hace | Depende de | Se ejecuta en |
|---|---|---|---|
| `packages/core` | Reglas del juego y casos de uso. TypeScript puro | nada | navegador, Node y tests |
| `packages/pokeengine` | **El motor**: dibuja, anima, suena, lee el teclado, guarda y arranca, con Phaser 3. Trae el catálogo de Pokémon y los gráficos y sonidos comunes. No sabe de ningún juego | core, phaser | navegador |
| `packages/pokeemerald` | **Esmeralda**, hecho con el motor: lo suyo, sus mapas, su historia y sus partidas de prueba | pokeengine | navegador |
| `packages/pokefirered` | **Rojo Fuego**, hecho con el mismo motor: sus 417 mapas de Kanto y las Islas Sete, su historia y sus partidas de prueba | pokeengine | navegador |
| `packages/pokeheartgold` | **HeartGold**, el de Nintendo DS hecho con el mismo motor y con aspecto de GBA: sus 518 mapas de Johto y Kanto, su historia y sus partidas de prueba | pokeengine | navegador |
| `packages/data-pipeline` | Convierte `pokeemerald-expansion` (y HeartGold) en JSON, PNG y audio | core (solo tipos) | Node, en tu máquina |
| `apps/web` | Página Astro + Tailwind: sirve el juego y pone el mando táctil | pokeengine y los juegos | navegador |

Las flechas de dependencia van siempre hacia abajo, nunca al revés:

```
                 apps/web
             /      |       \
  pokeemerald  pokefirered  pokeheartgold
             \      |       /
                pokeengine
                 |
   data-pipeline ─▶ core
```

Lo comprueba `packages/pokeengine/test/architecture.test.ts`; `names.test.ts` comprueba además que ni `core` ni `pokeengine` llevan
nombres propios, mapas, flags ni variables de un juego.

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
mapas `map.json`/`map.bin`, gráficos con paletas, MIDI y muestras de sonido) y genera
ficheros listos para usar: JSON de datos, tilemaps de Tiled, PNG y el banco de audio. Escribe en `packages/data-pipeline/out` y al
acabar lo reparte (`lib/distribute.ts`): lo común, a `packages/pokeengine/public`, y lo del juego, al `public` de su paquete.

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

#### `packages/pokeengine`: dibujar y sonar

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

1. **Elegir el juego y arrancarlo** (`game/bootstrap.ts`): le pasa la definición de Esmeralda a `runGame`, del motor.
2. **Mando táctil**: una capa semitransparente sobre el juego, solo en pantallas táctiles. Todo lo demás
   (título, menú START, equipo, mochila, Pokédex, guardar…) está dentro del canvas (`pokeengine/src/menus`).
3. **Servir los ficheros**: `gameFiles` (`@pokejs/pokeengine/files`) junta los comunes del motor con los del juego.

Por qué Astro: la página es casi toda estática (HTML y CSS) con una sola parte interactiva, el juego.
Astro genera HTML estático sin un framework de componentes cargado en el cliente, así que el único
JavaScript pesado es el del juego. Además genera un sitio estático que GitHub Pages sirve sin servidor.

Por qué Tailwind: la página es una pantalla completa con el mando táctil encima; Tailwind lo resuelve sin
hojas de estilo aparte.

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
  si coordina reglas con el exterior, en `core/application`; si se ve o se oye, en `pokeengine`; si es
  de un juego concreto, en su paquete; si es la página, en `apps/web`; si lee el juego original, en `data-pipeline`.
- **Los datos generados hay que regenerarlos.** Si se amplía el alcance (más mapas, más especies), hay
  que ejecutar `npm run data:extract` con la copia de `pokeemerald-expansion` y subir los ficheros nuevos.

## Preguntas frecuentes

### ¿Qué diferencia hay entre `data-pipeline` y `pokeengine`?

Nunca se ejecutan a la vez y hacen cosas distintas:

- **`data-pipeline`** es una herramienta que se ejecuta en tu máquina con Node (`npm run data:extract`) cuando
  quieres regenerar los datos. Lee `pokeemerald-expansion` y escribe JSON, PNG y audio.
  No forma parte del juego: no se despliega ni llega al navegador.
- **`pokeengine`** sí es parte del juego y se ejecuta en el navegador de quien juega. Dibuja, anima, suena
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

### ¿Puedo montar el juego en otra web distinta?

**Sí.** Hacen falta dos cosas:

1. Servir los ficheros: los de `packages/pokeengine/public` y, encima, los del `public` del juego. Con Astro lo hace `gameFiles`; con otro
   servidor basta con copiar las dos carpetas, una sobre otra (sin tocar el catálogo).
2. Llamar a `runGame`:

```ts
import { runGame } from '@pokejs/pokeengine';
import { loadEmeraldGame } from '@pokejs/pokeemerald';

await runGame({ parent: document.getElementById('game')!, baseUrl: '/', game: loadEmeraldGame });
```

`runGame` crea la pantalla, el sonido, el guardado (IndexedDB o, si no hay, LocalStorage) y el azar, y lo une todo con `core`. Nada de los
paquetes depende de Astro. `core` tampoco depende de Phaser: se podría usar con otro motor gráfico implementando sus puertos
(`IRendererPort`, `IScriptPresenterPort`, `IAudioPort`).

### ¿Sirve este repositorio como motor para crear mi propio juego de Pokémon?

**Sí, con `core` y `pokeengine`**; ver «Crear un juego con el motor». Lo que hay que saber:

- **Los Pokémon son los de verdad.** Las especies con sus estadísticas, los tipos, los movimientos, las habilidades y sus cambios por
  generación son del motor (`CATALOG` en `pokeengine/files/layers.mjs`). Un juego elige cuáles usa y dónde salen, pero no puede cambiarlos ni
  inventar otros: si trae su propio catálogo, no arranca ni compila.
- **La historia va por scripts**, en el lenguaje de pokeemerald. No hay editor propio: lo práctico es editar mapas, entrenadores, textos y
  scripts en un fork de `pokeemerald-expansion` (con Porymap) y pasarlo por el extractor.
- **El intérprete cubre las órdenes que usan los dos juegos extraídos**; un juego con otros `special` tiene que añadirlos.
- **Falta el multijugador** (FASE MULTIJUGADOR de `CLAUDE.md`).

## Crear un juego con el motor

`packages/pokeemerald` es el ejemplo completo. Un juego nuevo (`packages/pokecustom`) tiene esto:

```
packages/pokecustom/
  package.json       depende solo de @pokejs/pokeengine
  src/index.ts       su GameDefinition
  public/data/       sus mapas, scripts, entrenadores, textos y game_config.json
  public/assets/     sus tilesets y los dibujos que cambie
```

1. **El paquete** depende de `@pokejs/pokeengine`, que ya reexporta `core` y Phaser. El motor nunca importa del juego.
2. **Su definición** (`GameDefinition`, tabla de abajo). Lo único que hace falta para empezar partida es `start`.
3. **Sus datos.** Los obligatorios son `data/game_config.json`, `data/scripts.json`, `data/trainers.json`, `data/new_game.json`,
   `data/heal_locations.json`, `data/region_map.json` y `data/maps/*.json`, con los tilesets que usen. Todo lo demás lo pone el motor.
4. **Cambiar algo común** (el jugador, un menú, una canción…): poner en `public/` un fichero con la misma ruta que el del motor. Vale el del
   juego, salvo en el catálogo de Pokémon.
5. **Servirlo**: añadirlo a `gameFiles([...])` en `apps/web/astro.config.mjs` y llamar a `runGame` con su definición.

Lo que un juego le pasa al motor (`pokeengine/src/game/GameDefinition.ts`); todo es opcional:

| Campo | Qué hace el motor | Lo que pone Esmeralda |
|---|---|---|
| `title.intro` / `title.screen` / `title.mainMenuBackground` | bucle de arranque: intro → título → menú principal (CONTINUAR, NUEVA PARTIDA, OPCIONES); si el título acaba sin pulsar, vuelve a la intro | copyright, película (`IntroMovie.ts`) y título con Rayquaza (`EmeraldTitle.ts`) |
| `professor` (`ProfessorIntroData`) | `runProfessorIntro`: el profesor, el Pokémon de muestra, la pregunta de personaje (cualquier número de opciones), el nombre y la confirmación | Birch, Lotad, BRENDAN y MAY con sus dibujos y nombres, y los textos (`EmeraldNewGame.ts`) |
| `saves` | el nombre con el que se guardan sus partidas, para que dos juegos de la misma web no compartan partida | no lo usa: la de siempre (Rojo Fuego sí: `firered`) |
| `newGame` | la presentación entera, si no es como la de `professor` | no lo usa (Rojo Fuego sí: la de Oak) |
| `start` (`NewGameStart`) | dónde empieza la partida, con cuánto dinero y qué flags | dentro del camión, con 3000 |
| `starterScreen` (`StarterScreenData`) | pantalla de elegir inicial (`ChooseStarter`) | la mochila de Birch |
| `scenes` | escenas de la historia a pantalla completa, por su nombre; las pide la acción `scene.play` y el nombre va en `GameConfig.specials.storyScene` | la de Rayquaza (`RayquazaScene.ts`) |
| `battleAi` | cómo decide la IA en combates concretos (los puntos de cada movimiento, cuándo se retira y a quién saca), por el nombre con el que la pide un guion (`setdynamicaifunc jefe`); vale para un solo combate | no lo usa |
| `credits` | los créditos, si no son los del motor | no lo usa (Rojo Fuego sí) |
| `exhibits` | los dibujos de una exposición, por su especie (`{ kabutops, aerodactyl }`, de 64×64); sin ellos, solo el texto | no lo usa (es para el museo de Rojo Fuego, cuyos dibujos no están en expansion) |
| `afterNewGame` | se llama ya en el mapa tras crear la partida | el camión de la mudanza (`EmeraldTruck.ts`) con `runOverworldCutscene` |

`runOverworldCutscene(game, play)` es la API de escenas en el mapa: bloquea al jugador y da a `play` la cámara, `setMetatiles`, los
personajes del mapa, los sonidos y un bucle por fotogramas; al acabar devuelve la cámara al jugador. Los fundidos y esperas de las pantallas
completas están en `menus/screenFx.ts`.

**`GameConfig`** (`data/game_config.json`) lleva el resto de lo propio: iniciales, rival, medallas, músicas, transiciones y fondos de
combate, funciones opcionales encendidas… Un `special` de los scripts se asocia ahí a una acción genérica (`GameConfig.specials.actions`,
con el catálogo en `core/src/domain/scripting/SpecialActions.ts`). La tabla de Esmeralda está en
`data-pipeline/src/extractors/emeraldSpecials.ts`, y `specialsCoverage.test.ts` comprueba que no falte ninguno. **Regla:** un `special`
nuevo se hace con una acción genérica en `core` y su nombre en esa tabla.

En `core`, lo de un lugar concreto no lleva su nombre: el personaje que cambia de papel (`RotatingNpc`), la frase de moda (`TrendyPhrase`), la
señora de los favores (`Lady`)… Las partidas guardadas con los nombres antiguos se convierten al cargar (`migrateLegacyFields`).

### Eventos especiales

Lo que en los originales solo se repartía fuera del juego. Si el juego trae alguno, en el menú principal sale **EVENTS** (entre NEW GAME y OPTION) con su lista, todos en OFF. El
que se pone en ON pasa en la partida en la que se entre, hasta que ya haya pasado; lo elegido se recuerda en el navegador, por juego. El motor pone el menú
(`menus/EventsScreen.ts`) y las reglas (`core/src/domain/specialEvents`); el juego, solo la lista, en `specialEvents` de `game_config.json`:

| Campo | Qué es |
|---|---|
| `id` | con qué nombre se recuerda que está encendido |
| `name`, `hint` | claves de texto: cómo se llama en la lista y qué se dice al encenderlo (dónde ir a buscarlo) |
| `script` | el guion que lo entrega: lo corre la orden `trywondercardscript` del personaje que reparte. Si hay varios encendidos, de uno en uno |
| `flags` | flags que se ponen al entrar en cada mapa mientras no haya pasado, si no lo entrega nadie sino que pasa en su sitio |
| `doneFlags`, `doneItems` | con alguna de estas flags o de estos objetos, ya ha pasado. Sin ninguna, se repite |

Si el juego tiene **contraseñas** (`passwords` de `game_config.json`; `core/src/domain/passwords`), van al final de la lista: cuatro palabras del chat fácil por premio, que cambian con el número
del entrenador, así que hace falta una partida guardada. En HeartGold se le dicen a Primo, en el Centro Pokémon de Ciudad Malva, y dan ocho fondos de caja y los huevos de Mareep, Wooper y Slugma.
Los guiones las usan con `password write <resultado> <variables…>`, `password check <resultado> <las cuatro> <primer premio> <último>` y `password wallpaper <resultado> <fondo>`.

El personaje que reparte sabe si tiene algo con la acción `special_event.waiting`. En Esmeralda y Rojo Fuego es el repartidor de la planta de arriba de los Centros Pokémon, y en HeartGold, el de las tiendas:

| Evento | Esmeralda | Rojo Fuego | HeartGold |
|---|---|---|---|
| Ticket Eón (Isla del Sur: Latias o Latios) | sí | | |
| Ticket Misti (Roca Ombligo: Ho-Oh y Lugia) | sí | sí | |
| Ticket Aurora (Isla Origen: Deoxys) | sí | sí | |
| Mapa Viejo (Isla Suprema: Mew) | sí | | |
| Huevo de Pichu que sabe Surf | sí | sí | |
| Cueva Cambiante: cada vez que se le habla, cambian sus salvajes | sí | sí | |
| Piedra Misteriosa (museo de Ciudad Plateada: Rocío Bondad y Latios) | | | sí |
| Pichu variocolor (Encinar: Pichu Picoreja) | | | sí |
| Celebi (Encinar, tras liberar la Torre Radio: el pasado de Giovanni) | | | sí |
| Shaymin (floristería de Ciudad Trigal: Gracídea) | | | sí |
| Arceus, y el de la Sala Origen (Ruinas Alfa: Ruinas Sinjoh, con Dialga, Palkia o Giratina) | | | sí |

Los Pokémon de HeartGold se reparten con los movimientos de su nivel, porque el original no trae los que se regalaban; los niveles son nuestros (Pichu 30, Celebi y Shaymin 50, Arceus 100 y 80).
La película de los Unown de las Ruinas Sinjoh es de DS: aquí la pantalla se oscurece y el Huevo sale en su ventana. Están en `heartgold/gifts.ts`.

No se ofrecen el entrenador de la tarjeta e-Reader, las tarjetas de sellos ni las de combates: son de la FASE MULTIJUGADOR.

### Valores visuales por defecto

Lo que se ve si el juego no dice otra cosa. Se cambia pasando la opción o el campo indicado, o poniendo un fichero con la misma ruta en
el `public/` del juego.

**Lo que el motor trae puesto y es del estilo de Esmeralda:**

| Qué | Por defecto | Cómo se cambia |
|---|---|---|
| Gráficos del jugador en el mapa | los de `assets/characters` (los de Brendan y May) | los mismos ficheros en el juego (`characters/index.json` dice cuáles son) |
| Dibujo del jugador en combate y ficha | `playerPics` vacío: sin dibujo | `GameConfig.playerPics` |
| Jugador en el teleférico y al decorar | ninguno | `GameConfig.playerGraphics.standing` / `.decorating` |
| Personajes, clases de entrenador y sus dibujos | `assets/characters` y `assets/trainers` | los mismos ficheros |
| Personaje sin gráfico | un monigote dibujado con código (`npcTexture`, `CharacterSprites.ts`) | darle su gráfico |
| Fondo del teléfono y su agenda | azul liso (`BACK` en `menus/PhoneScreen.ts`), con el marco de OPCIONES | todavía no se puede |
| Cuadro de los ahorros y elegir una cantidad cifra a cifra | arriba a la derecha, dos renglones; abajo, con la cifra elegida en rojo (`overworld/SavingsBox.ts` y `AmountPicker.ts`) | todavía no se puede |
| Radio: fondo, dial, aguja y lo que se deja leer cada renglón | azul liso, marcas grises, aguja roja y 90 fotogramas (`menus/RadioScreen.ts` y `READ_FRAMES` en `radioReel.ts`) | todavía no se puede |
| Marcos, fuentes, colores de ventana y bocadillos | `data/ui.json` y `assets/ui` | los mismos ficheros |
| Fondo del menú principal | azul, `[33, 132, 255]` | `title.mainMenuBackground` |
| Fondo de combate de una escena que no se conoce | `building` | `GameConfig.battleScenes` |
| Transición que no existe | desenfoque (`blur`) | `GameConfig.battleTransitions`; `team_<nombre>` teje `battle_transitions/team_<nombre>.png` |
| Color del retrato de un rival importante | `purple` | `mugshot.color` del entrenador |
| Fondo de la entrada de los menús, de la Pokédex, de la mochila… | `assets/{bag,pokedex,party_menu,summary,storage,…}` | los mismos ficheros |
| Ayuda con L/R | fondo azul y barras negras (`COLORS` de `help/HelpScene.ts`) | en el código del motor; los textos y sitios, `help.json` |
| Barra que explica cada opción de START | franjas azules y letra blanca (`STRIPES` de `overworld/MenuNote.ts`) | sale solo con `GameConfig.startMenuNotes` |
| Resumen de la aventura al continuar | mapa en gris, bandas `0x415a6a` y letra blanca de 14 de alto (`COLORS` y `LETTERS` de `overworld/RecapScene.ts`) | sale solo con `GameConfig.recap` |
| Lista de EVENTS | la ventana y los colores de OPCIONES, con ON y OFF (`menus/EventsScreen.ts`) | todavía no se puede |
| Bola con la que sale un Pokémon | `poke_ball` | la bola con la que se capturó |

**Métodos con opciones visuales** (lo que hacen si no se les pasa):

| Método | Por defecto |
|---|---|
| `runTitle` / `defaultProfile` | personaje masculino y el nombre de `title.default_name` |
| `runProfessorIntro` | nombre de 7 letras (`nameLength`); la bola sale de (112, 58) y el Pokémon en (100, 75) |
| `runStarterChoose` | si faltan posiciones: cursor en (120, 56), bola en (120, 88) |
| `new GbaText(…)` | fuente `normal`, letra oscura, alineada a la izquierda |
| `gbaWindow` / `GbaWindow` | fondo blanco y el marco elegido en OPCIONES (`std`); `drawDialog`, `message_box.png` |
| `runGbaMenu` | fuente `normal`, filas de 16, texto a 8 píxeles, ancho y alto según las opciones, letra oscura |
| `runYesNo` | en la casilla (21, 9) |
| `CursorList` | filas de 14, todas a la vista |
| `ScreenFade.to` | 16 fotogramas |
| `ScreenPlayer` (`playScreen`) | fuente `normal`, letra blanca |
| `Layer.text` / `Layer.image` | por encima de los dibujos; imágenes por su centro |
| `MoneyBox` | dinero, arriba a la izquierda (1, 1); las fichas, en (2, 7) |
| `QuantityPicker`, `ListMenu`, `WeatherLayer` | su profundidad normal en el mapa (`DEPTH`) |
| `PartyView` | disposición `single` (individual); el mensaje, de 21×2 casillas |
| `runTrainerCard` | funde desde negro |
| `BattleWindows.chooseAction` | el menú LUCHAR / MOCHILA / POKéMON / HUIR (`gText_BattleMenu`) |
| `BattleHud.bounce` | rebota 7 píxeles |
| `BallFx` | partículas de la hoja 1 y destello blanco, si la bola no tiene los suyos |
| `ui.*` (`frame`, `text`, `lightText`, `background`, `hpBar`, `cursor`) | colores de `COLORS` y profundidad de los menús (`MENU_DEPTH`) |
| `showExhibit` | sin dibujo en `exhibits`, solo el texto |

## Comandos

```bash
npm install              # una vez (regenera package-lock.json para el monorepo)
npm run dev              # Astro en apps/web
npm run typecheck        # tsc --noEmit en cada paquete + astro check
npm test                 # Vitest: tests de todos los paquetes
npm run test:coverage    # lo mismo, con la cobertura de cada paquete
npm run data:extract     # pipeline (FASE 2); --verify comprueba rutas del repo original
npm run data:extract:firered  # lo mismo, leído como Rojo Fuego (ver "Rojo Fuego")
npm run data:extract:heartgold  # HeartGold, de su propio decompilado (ver "HeartGold")
```

`POKEEMERALD_PATH` permite apuntar a otra copia de pokeemerald-expansion, y `POKEFIRERED_PATH`, a la de `pret/pokefirered` (solo para Rojo
Fuego: de ahí sale lo que falta en expansion). `POKEHEARTGOLD_PATH`, a la de `pret/pokeheartgold`.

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
  - **BATTLE RULES**: las reglas de combate de una generación, todas o una a una (`menus/battleRulesOption.ts`; ver «Funciones
    opcionales»).
  - **EXPORTAR PARTIDA**: se descarga un `.json` (`pokejs-nombre.json`).
  - **IMPORTAR PARTIDA**: se escoge un `.json` (pide confirmación si ya hay partida); se
    comprueba que sea una partida válida (comando `game.import_save`).
  - Tests de estos extras: `packages/pokeengine/test/optionsExtras.test.ts`.

## Funciones opcionales

El motor trae hechas las funciones que `pokeemerald-expansion` deja apagadas, las de Rojo Fuego y Verde Hoja y las reglas de
otras generaciones. **Esmeralda no enciende ninguna**: juega con los valores por defecto. El catálogo es
`core/src/domain/config/Features.ts`. Hay tres maneras de cambiarlas:

- **En el juego:** en `features` de la configuración (`data/game_config.json`), solo las que cambian:
  `"features": { "followers.enabled": true, "wild.doubleChance": 20 }`.
- **En el decompilado:** se cambia su `#define` de `include/config/` y se vuelve a extraer (`npm run data:extract`).
- **Para probar** (en desarrollo): `?features=followers.enabled,wild.doubleChance=20` en la dirección. Sin valor, encendida.

«Sin flag» y «sin variable» son las que funcionan mientras está puesta una flag del juego o según lo que valga una variable:
se les da su nombre (`FLAG_…`, `VAR_…`); a las de flag, también `*` para que estén siempre encendidas.

<details><summary>Quien sigue al jugador</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `followers.enabled` | El primer Pokémon del equipo sigue al jugador | no | `OW_FOLLOWERS_ENABLED` |
| `followers.bobbing` | Se mueve arriba y abajo aunque esté quieto | sí | `OW_FOLLOWERS_BOBBING` |
| `followers.pokeballs` | Sale de su Poké Ball y vuelve a ella | sí | `OW_FOLLOWERS_POKEBALLS` |
| `followers.weatherForms` | Cambia de forma con el tiempo del mapa (Castform, Cherrim) | no | `OW_FOLLOWERS_WEATHER_FORMS` |
| `followers.copyWild` | Los que saben Transformación o tienen Ilusión copian a veces a un salvaje | no | `OW_FOLLOWERS_COPY_WILD_PKMN` |
| `followers.disabledFlag` | Mientras está puesta, no sale ninguno | sin flag | `B_FLAG_FOLLOWERS_DISABLED` |
| `followers.allowedSpecies` | Solo sigue esta especie | sin variable | `OW_FOLLOWERS_ALLOWED_SPECIES` |
| `followers.allowedMetLevel` | Solo siguen los que se consiguieron a este nivel | sin variable | `OW_FOLLOWERS_ALLOWED_MET_LVL` |
| `followers.allowedMetLocation` | Solo siguen los que se consiguieron en este sitio | sin variable | `OW_FOLLOWERS_ALLOWED_MET_LOC` |
| `followerNpc.enabled` | Un personaje puede acompañar al jugador y luchar a su lado | no | `FNPC_ENABLE_NPC_FOLLOWERS` |
| `followerNpc.healAfterBattle` | Cura al equipo después de cada combate | sin flag | `FNPC_FLAG_HEAL_AFTER_FOLLOWER_BATTLE` |
| `followerNpc.partnerInWildBattles` | El compañero también lucha contra los salvajes | sin flag | `FNPC_FLAG_PARTNER_WILD_BATTLES` |
| `followerNpc.wildVersusTwo` | Contra los salvajes con compañero, salen dos | sí | `FNPC_NPC_FOLLOWER_WILD_BATTLE_VS_2` |
| `followerNpc.partyPreview` | Enseña los dos equipos antes de un combate con compañero | sí | `FNPC_NPC_FOLLOWER_PARTY_PREVIEW` |
| `followerNpc.faceOnDoorExit` | El jugador mira al compañero al salir por una puerta | sí | `FNPC_FACE_NPC_FOLLOWER_ON_DOOR_EXIT` |
| `followerNpc.showAfterLeaving` | El compañero reaparece tras Vuelo, la Cuerda Huida o Teletransporte | sí | `FNPC_NPC_FOLLOWER_SHOW_AFTER_LEAVE_ROUTE` |

</details>

<details><summary>Encuentros con salvajes</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `encounters.random` | Encuentros al azar al andar | sí | `WE_VANILLA_RANDOM` |
| `encounters.disabledFlag` | Mientras está puesta, no hay encuentros | sin flag | `WE_FLAG_NO_ENCOUNTER` |
| `encounters.byTime` | Tablas distintas a cada hora del día | no | `OW_TIME_OF_DAY_ENCOUNTERS` |
| `encounters.byTimeFallback` | La hora cuyas tablas valen donde no hay de la de ahora | `morning` (morning, day, evening, night) | `OW_TIME_OF_DAY_FALLBACK` |
| `encounters.byTimeStrict` | Sin tablas de esa hora no sale nadie | no | `OW_TIME_OF_DAY_DISABLE_FALLBACK` |
| `wild.doubleChance` | Probabilidad (%) de que salgan dos a la vez | 0 | `WE_DOUBLE_WILD_CHANCE` |
| `wild.doubleNeedsTwo` | Solo salen dos si el jugador tiene dos que puedan luchar | no | `WE_DOUBLE_WILD_REQUIRE_2_MONS` |
| `wild.forceDoubleFlag` | Mientras está puesta, salen siempre dos | sin flag | `WE_FLAG_FORCE_DOUBLE_WILD` |
| `wild.naturalEnemies` | Los enemigos naturales (Zangoose y Seviper) se atacan entre ellos | sí | `WE_WILD_NATURAL_ENEMIES` |
| `wild.smartFlag` | Los salvajes luchan como un entrenador | sin flag | `WE_SMART_WILD_AI_FLAG` |
| `wild.extraAiFlags` | Banderas de la IA que llevan además los salvajes | sin variable | `B_VAR_WILD_AI_FLAGS` |
| `wild.noCatchingFlag` | No se puede capturar | sin flag | `WE_FLAG_NO_CATCHING` |
| `wild.noRunningFlag` | No se puede huir | sin flag | `WE_FLAG_NO_RUNNING` |
| `shiny.alwaysFlag` | Todos los salvajes salen variocolor | sin flag | `P_FLAG_FORCE_SHINY` |
| `shiny.neverFlag` | Ninguno sale variocolor | sin flag | `P_FLAG_FORCE_NO_SHINY` |
| `shiny.onlyObtainable` | No salen variocolor donde no se puede capturar (la Pirámide…) | no | `P_ONLY_OBTAINABLE_SHINIES` |
| `shiny.needsPokeballs` | No salen variocolor sin Poké Balls en la mochila | no | `P_NO_SHINIES_WITHOUT_POKEBALLS` |

</details>

<details><summary>Salvajes a la vista</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `visibleWild.enabled` | Los salvajes se ven andar por el mapa | no | `WE_OW_ENCOUNTERS` |
| `visibleWild.disabledFlag` | Mientras está puesta, no salen | sin flag | `WE_OWE_FLAG_DISABLED` |
| `visibleWild.specialOnly` | Solo se ven los especiales (brotes, errantes…); los demás, al azar | no | `WE_OWE_SPECIAL_ONLY` |
| `visibleWild.inPike` | También en la Conquista Batalla | sí | `WE_OWE_BATTLE_PIKE` |
| `visibleWild.inPyramid` | También en la Pirámide Batalla | sí | `WE_OWE_BATTLE_PYRAMID` |
| `visibleWild.stayInTiles` | No salen de su clase de casilla (hierba, agua…) | sí | `WE_OWE_RESTRICT_METATILE` |
| `visibleWild.stayInMap` | No pasan a otro mapa | sí | `WE_OWE_RESTRICT_MAP` |
| `visibleWild.chaseAnywhere` | Si ven al jugador, lo persiguen por cualquier casilla | no | `WE_OWE_UNRESTRICT_SIGHT` |
| `visibleWild.replaceOldest` | Al rato, el más antiguo deja su sitio a uno nuevo | no | `WE_OWE_SPAWN_REPLACEMENT` |
| `visibleWild.fleeDespawn` | Los que huyen desaparecen si se quedan sin salida | sí | `WE_OWE_FLEE_DESPAWN` |
| `visibleWild.shinySparkle` | Los variocolor brillan | no | `WE_OWE_SHINY_SPARKLE` |
| `visibleWild.rareFishingSpots` | Se ven en el agua las casillas de Feebas | no | `WE_OWE_FEEBAS_SPOTS` |
| `visibleWild.despawnSound` | Suena cuando uno se va | no | `WE_OWE_DESPAWN_SOUND` |
| `visibleWild.approachForBattle` | El que alcanza al jugador se le acerca antes de luchar | sí | `WE_OWE_APPROACH_FOR_BATTLE` |
| `visibleWild.keepShiny` | Los variocolor no se van solos | no | `WE_OWE_PREVENT_SHINY_DESPAWN` |
| `visibleWild.keepRareFishing` | Los Feebas no se van solos | no | `WE_OWE_PREVENT_FEEBAS_DESPAWN` |
| `visibleWild.keepAgainstMovement` | Los de las dos de arriba tampoco se van por su forma de moverse | sí | `WE_OWE_PREVENT_SPECIAL_MOVEMENT_DESPAWN` |
| `visibleWild.despawnInTowns` | Se van al entrar el jugador en un pueblo | sí | `WE_OWE_DESPAWN_ON_ENTER_TOWN` |
| `visibleWild.repelStopsCollision` | Con repelente o DexNav, chocar con uno no empieza el combate | no | `WE_OWE_NO_REPEL_DEXNAV_COLLISION` |

</details>

<details><summary>Pesca</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `fishing.followerBoost` | La amistad del que sigue al jugador ayuda a que piquen | no | `I_FISHING_FOLLOWER_BOOST` |
| `fishing.chain` | Pescar seguido la misma especie hace más probable un variocolor | no | `I_FISHING_CHAIN` |
| `fishing.proximity` | Pican más con casillas sin agua alrededor del anzuelo | no | `I_FISHING_PROXIMITY` |
| `fishing.timeOfDayBoost` | Pican más por la mañana y al atardecer | no | `I_FISHING_TIME_OF_DAY_BOOST` |

</details>

<details><summary>DexNav</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `dexnav.enabled` | El DexNav: buscar, acercarse de puntillas y cadenas | no | `DEXNAV_ENABLED` |
| `dexnav.menuFlag` | Con ella sale en el menú START | sin flag | `DN_FLAG_DEXNAV_GET` |
| `dexnav.detectorFlag` | Con ella avisa solo de Pokémon escondidos | sin flag | `DN_FLAG_DETECTOR_MODE` |
| `dexnav.searchLevels` | Cada especie buscada sube de nivel de búsqueda | no | `USE_DEXNAV_SEARCH_LEVELS` |

</details>

<details><summary>Pokédex</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `pokedex.hgss` | La Pokédex al estilo HeartGold y SoulSilver | no | `POKEDEX_PLUS_HGSS` |
| `pokedex.hgssLowercase` | Sus textos en minúsculas | no | `HGSS_DECAPPED` |
| `pokedex.hgssDark` | Con colores oscuros | no | `HGSS_DARK_MODE` |
| `pokedex.hideUnseenEvolutions` | No dice cómo se llaman las evoluciones sin ver | no | `HGSS_HIDE_UNSEEN_EVOLUTION_NAMES` |
| `pokedex.hideUnownedMethods` | No dice cómo evolucionan los que no se tienen | no | `HGSS_HIDE_UNOWNED_EVOLUTION_METHODS` |
| `pokedex.machinesByNumber` | Las MT, por su número | no | `HGSS_SORT_TMS_BY_NUM` |
| `pokedex.eggMovesForEvolutions` | Los movimientos huevo también en sus evoluciones | no | `HGSS_SHOW_EGG_MOVES_FOR_EVOS` |

**Reglas por generación fuera del combate** (`mechanics.*`, de 1 a 9, la generación cuya versión se usa; `FieldRules.ts`) **y otros ajustes:**

| Función | Qué hace | Por defecto | `#define` |
|---|---|---|---|
| `mechanics.runningIndoors` | Correr bajo techo: desde la 4.ª | 9 | `OW_RUNNING_INDOORS` |
| `mechanics.poisonDamage` | El veneno al andar: hasta la 3.ª quita 1 PS cada cuatro pasos y debilita; en la 4.ª deja a 1 PS y se pasa; desde la 5.ª, nada | 9 | `OW_POISON_DAMAGE` |
| `mechanics.pcMenuOrder` | El orden del menú de las cajas: sacar, dejar y mover (3.ª); dejar, sacar y mover (4.ª a 6.ª); mover, dejar y sacar | 9 | `OW_PC_MOVE_ORDER` |
| `mechanics.pcButtonB` | B, con un Pokémon en la mano: hasta la 3.ª solo avisa; desde la 4.ª lo deja donde está | 9 | `OW_PC_PRESS_B` |
| `mechanics.pcReleasedItem` | El objeto del que se libera: desde la 8.ª vuelve a la mochila | 9 | `OW_PC_RELEASE_ITEM` |
| `mechanics.synchronizeNature` | Sincronía en cabeza: con qué salvajes y regalos copia la naturaleza (desde la 9.ª, con ninguno) | 9 | `OW_SYNCHRONIZE_NATURE` |
| `mechanics.superLuck` | Afortunado en cabeza: desde la 8.ª, los salvajes llevan más objetos | 9 | `OW_SUPER_LUCK` |
| `mechanics.infiltrator` | Allanamiento en cabeza: desde la 8.ª, menos encuentros | 9 | `OW_INFILTRATOR` |
| `mechanics.harvest` | Cosecha en cabeza: desde la 8.ª atrae a los de planta | 9 | `OW_HARVEST` |
| `mechanics.lightningRod` | Pararrayos en cabeza: desde la 8.ª atrae a los eléctricos | 9 | `OW_LIGHTNING_ROD` |
| `mechanics.stormDrain` | Colector en cabeza: desde la 8.ª atrae a los de agua | 9 | `OW_STORM_DRAIN` |
| `mechanics.flashFire` | Absorbe Fuego en cabeza: desde la 8.ª atrae a los de fuego | 9 | `OW_FLASH_FIRE` |
| `mechanics.evolutionLevelOneMoves` | Al evolucionar a nivel 1, sus movimientos de nivel 1: desde la 8.ª no se aprenden | 9 | `P_EVOLUTION_LEVEL_1_LEARN` |
| `mechanics.friendshipEvolution` | La amistad para evolucionar: 220 o, desde la 8.ª, 160 | 9 | `P_FRIENDSHIP_EVO_THRESHOLD` |
| `mechanics.splitEvolutionBall` | Shedinja: desde la 4.ª gasta una Poké Ball de la mochila | 9 | `P_SHEDINJA_BALL` |
| `mechanics.everstoneExceptions` | Kadabra: desde la 4.ª evoluciona aunque lleve la Piedra Eterna | 9 | `P_KADABRA_EVERSTONE` |
| `mechanics.maleSpeciesOffspring` | Nidoran macho y Volbeat con Ditto: desde la 5.ª también dan hembras | 9 | `P_NIDORAN_M_DITTO_BREED` |
| `mechanics.incenseBreeding` | Las crías que pedían incienso: desde la 9.ª nacen sin él | 9 | `P_INCENSE_BREEDING` |
| `mechanics.ballInheritance` | La Ball de la cría: siempre la normal; en la 6.ª, la de la madre; desde la 7.ª, también la del padre | 9 | `P_BALL_INHERITANCE` |
| `mechanics.moveInheritance` | Los movimientos de la cría: hasta la 5.ª, los del padre (también los de MT); desde la 6.ª, los de huevo de los dos | 9 | `P_MOVE_INHERITANCE` |
| `mechanics.natureInheritance` | La naturaleza con la Piedra Eterna: en la 3.ª y la 4.ª, la mitad de las veces; desde la 5.ª, siempre | 9 | `P_NATURE_INHERITANCE` |
| `mechanics.abilityInheritance` | La habilidad de la cría: en la 5.ª, la de la madre con un macho; desde la 6.ª, también con Ditto | 9 | `P_ABILITY_INHERITANCE` |
| `mechanics.eggMoveTransfer` | Pasarse movimientos huevo en la guardería: en la 8.ª, los de la misma especie; desde la 9.ª, con la Hierba Copia | 9 | `P_EGG_MOVE_TRANSFER` |
| `mechanics.evCap` | El tope de EV por característica: 255 o, desde la 6.ª, 252 | 9 | `P_EV_CAP` |
| `mechanics.legendaryIvs` | Los legendarios: desde la 6.ª, tres IV perfectos | 9 | `P_LEGENDARY_PERFECT_IVS` |
| `mechanics.berryEvJump` | Las bayas que bajan EV: en la 4.ª, de más de 100 se baja a 100 | 9 | `I_BERRY_EV_JUMP` |
| `mechanics.formMenuBaseMove` | El Catálogo Rotom, al volver a la forma normal: desde la 9.ª enseña su movimiento | 9 | `I_ROTOM_CATALOG_THUNDER_SHOCK` |
| `mechanics.heldBerryJuice` | La Baya Aranja de Shuckle: en la 2.ª puede volverse Zumo de Baya tras un combate | 9 | `P_SHUCKLE_BERRY_JUICE` |
| `mechanics.repelFainted` | El Repelente: desde la 6.ª cuenta el primero del equipo aunque esté debilitado | 9 | `I_REPEL_INCLUDE_FAINTED` |
| `mechanics.fishingMinigame` | Pescar: hasta la 2.ª se pulsa A sin prisa; en la 3.ª, a tiempo | 3 | `I_FISHING_MINIGAME` |
| `mechanics.fishingEnvironment` | El fondo del combate al pescar: desde la 4.ª, el del agua | 9 | `I_FISHING_ENVIRONMENT` |
| `mechanics.contestCategories` | La categoría de los movimientos en los concursos | 9 | `C_UPDATED_MOVE_CATEGORIES` |
| `mechanics.contestEffects` | El efecto de los movimientos en los concursos | 9 | `C_UPDATED_MOVE_EFFECTS` |
| `feeders.disabled` | Los comederos de la Zona Safari no hacen nada | no | `OW_DISABLE_POKEFEEDERS` |
| `feeders.natureChance` | Cada cuántas veces (de 100) manda en la naturaleza el Pokécubo del comedero | 80 | `OW_POKEFEEDER_FORCE_NATURE_CHANCE` |
| `safari.criticalCapture` | Capturas críticas en la Zona Safari | sí | `OW_ALLOW_CRITICAL_CAPTURE_SAFARI` |
| `pc.chooseFromBoxes` | Al pedir un Pokémon, se puede elegir también de las cajas | sí | `OW_CHOOSE_FROM_PC_AND_PARTY` |
| `items.sprayMenu` | Al acabarse un repelente, un menú con los que hay | sí | `I_REPEL_LURE_MENU` |
| `items.lastSprayVariable` | Variable donde queda el último repelente usado, que se ofrece el primero | sin variable | `I_VAR_LAST_REPEL_LURE_USED` |
| `pokemon.singleHp` | El que tenga 1 PS de base tiene siempre 1 PS, como Shedinja | no | `P_BASE_HP_1_SHEDINJA_HANDLING` |
| `pokedex.units` | Las medidas: pies y libras (`imperial`) o metros y kilos (`metric`) | imperial | `UNITS` |
| `pokedex.gaps` | Los huecos sin ver: todos (`all`), uno por grupo (`one`), los de los lados (`around`) o ninguno (`none`) | all | `P_SKIP_POKEDEX_GAPS` |

</details>

<details><summary>Bayas</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `berries.mutations` | Dos plantas vecinas pueden dar otra baya | no | `OW_BERRY_MUTATIONS` |
| `berries.mutationChance` | Probabilidad (%) de esa mutación | 25 | `OW_BERRY_MUTATION_CHANCE` |
| `berries.moisture` | La tierra se seca y hay que regar | no | `OW_BERRY_MOISTURE` |
| `berries.alwaysWaterable` | Se puede regar siempre | no | `OW_BERRY_ALWAYS_WATERABLE` |
| `berries.drainRate` | A qué ritmo se seca, según la generación | `gen6oras` (gen4, gen6xy, gen6oras) | `OW_BERRY_DRAIN_RATE` |
| `berries.mulch` | Los abonos funcionan | no | `OW_BERRY_MULCH_USAGE` |
| `berries.weeds` | Salen malas hierbas | no | `OW_BERRY_WEEDS` |
| `berries.pests` | Salen plagas | no | `OW_BERRY_PESTS` |
| `berries.sixStages` | La planta crece en seis fases | no | `OW_BERRY_SIX_STAGES` |
| `berries.immortal` | La planta no se marchita | no | `OW_BERRY_IMMORTAL` |
| `berries.growthRate` | Cuánto tarda en crecer, según la generación | `gen3` (gen3, gen4, gen5, gen6xy, gen6oras, gen7) | `OW_BERRY_GROWTH_RATE` |
| `berries.yieldRate` | Cuántas da, según la generación | `gen3` (gen3, gen4, gen5, gen6xy, gen6oras, gen7) | `OW_BERRY_YIELD_RATE` |
| `berries.colors` | Los colores de las bayas para las mutaciones, según la generación | `gen6oras` (gen6xy, gen6oras) | `OW_BERRY_COLORS` |

</details>

<details><summary>Mapa, reloj y textos</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `overworld.hideRepeatPopup` | El cartel del nombre no sale si el sitio es el mismo | no | `OW_HIDE_REPEAT_MAP_POPUP` |
| `overworld.slowStairs` | Se anda más despacio en las escaleras | no | `SLOW_MOVEMENT_ON_STAIRS` |
| `overworld.restlessPokemon` | Los Pokémon del mapa que van de un lado a otro andan en el sitio mientras esperan | sí | `OW_MON_WANDER_WALK` |
| `overworld.shadowIntensity` | Lo oscura que es la sombra de los personajes, de 0 a 16 | 4 | `OW_SHADOW_INTENSITY` |
| `overworld.doublesWithOneMon` | Se puede luchar en dobles con un solo Pokémon | no | `OW_DOUBLE_APPROACH_WITH_ONE_MON` |
| `overworld.noTrainerSightFlag` | Los entrenadores no retan hasta que se les habla | sin flag | `OW_FLAG_NO_TRAINER_SEE` |
| `overworld.safariSaving` | Se puede guardar en la Zona Safari | no | `OW_ALLOW_SAFARI_SAVING` |
| `overworld.dailySeed` | Una sola semilla al día para la lotería y la Isla Espejismo | no | `OW_USE_DAILY_SEED_FOR_VANILLA_VARIABLES` |
| `clock.playTime` | El reloj del juego corre solo mientras se juega | no | `OW_USE_FAKE_RTC` |
| `clock.ratio` | Segundos del juego por cada uno de verdad | `20` (1, 20, 60) | `OW_ALTERED_TIME_RATIO` |
| `clock.pausedFlag` | Mientras está puesta, el reloj se para | sin flag | `OW_FLAG_PAUSE_TIME` |
| `pyramid.randomEncounters` | Los salvajes de la Pirámide, al azar entre los del tema de la ronda | no | `BATTLE_PYRAMID_RANDOM_ENCOUNTERS` |
| `mapPopup.style` | El cartel del nombre: el de siempre o las franjas de Blanco y Negro | `classic` (classic, bw) | `OW_POPUP_GENERATION` |
| `mapPopup.time` | Con la hora, en 12 o 24 horas | `none` (none, 12h, 24h) | `OW_POPUP_BW_TIME_MODE` |
| `mapPopup.color` | El color de las franjas | `black` (black, white) | `OW_POPUP_BW_COLOR` |
| `mapPopup.transparent` | Las franjas dejan ver el mapa | no | `OW_POPUP_BW_ALPHA_BLEND` |
| `mapPreview.enabled` | Vista previa de los sitios al entrar (las de Rojo Fuego) | no | `MPS_ENABLE_MAP_PREVIEWS` |
| `mapPreview.framesFirst` | Cuánto dura la primera vez (fotogramas) | 120 | `MPS_DURATION_LONG` |
| `mapPreview.framesLater` | Cuánto dura las siguientes | 40 | `MPS_DURATION_SHORT` |
| `mapPreview.framesWithoutFlag` | Cuánto dura si el sitio no apunta que ya se ha visto | 40 | `MPS_DURATION_NO_FLAG` |
| `text.instant` | El texto sale de golpe | no | `TEXT_SPEED_INSTANT` |
| `text.instantFlag` | Lo mismo, mientras está puesta | sin flag | `FLAG_TEXT_SPEED_INSTANT` |
| `text.autoScroll` | Los mensajes pasan solos | no | `AUTO_SCROLL_TEXT` |
| `text.autoScrollFrames` | Cuánto esperan antes de pasar (fotogramas) | 49 | `NUM_FRAMES_AUTO_SCROLL_DELAY` |
| `nameBox.trainers` | El recuadro con el nombre también en los entrenadores | no | `OW_NAME_BOX_NPC_TRAINER` |
| `nameBox.suppressFlag` | Mientras está puesta, no sale el recuadro | sin flag | `OW_FLAG_SUPPRESS_NAME_BOX` |
| `nameBox.dynamicWidth` | El recuadro mide lo que ocupa el nombre | sí | `OW_NAME_BOX_USE_DYNAMIC_WIDTH` |
| `nameBox.maxWidth` | Lo que mide si no (casillas) | 8 | `OW_NAME_BOX_DEFAULT_WIDTH` |
| `fieldMoves.rockClimb` | Treparrocas fuera de combate | no | `OW_ROCK_CLIMB_FIELD_MOVE` |
| `fieldMoves.defog` | Despejar fuera de combate (quita la niebla) | no | `OW_DEFOG_FIELD_MOVE` |
| `fly.fromMapFlag` | Se vuela desde el mapa de la región sin que haga falta Vuelo | sin flag | `OW_FLAG_POKE_RIDER` |
| `rockSmash.items` | Salen objetos al romper rocas, con las reglas de una generación | `none` (none, gen4, gen6) | `OW_ROCK_SMASH_ITEMS` |
| `rockSmash.itemChance` | Probabilidad (%) con las de la 4.ª | 10 | `OW_ROCK_SMASH_ITEMS_USE_DEFAULT_CHANCE` |
| `items.showDescription` | Al conseguir un objeto, su dibujo y qué hace | `never` (never, first, always) | `OW_SHOW_ITEM_DESCRIPTIONS` |
| `items.heldEvolution` | Los objetos de evolucionar por intercambio se usan desde la mochila | no | `I_USE_EVO_HELD_ITEMS_FROM_BAG` |
| `machines.reusable` | Las MT no se gastan | no | `I_REUSABLE_TMS` |
| `vsSeeker.chargingFlag` | El Buscapelea funciona; la flag está puesta mientras se carga | sin flag | `I_VS_SEEKER_CHARGING` |
| `dowsing.flag` | El Zahorí de Rubí Omega y Zafiro Alfa, que se lleva puesto | sin flag | `I_ORAS_DOWSING_FLAG` |
| `dowsing.sounds` | Con sonidos | sí | `I_ORAS_DOWSING_SOUNDS` |
| `mining.minItems` | Minería: cuántos objetos hay en la pared, como poco | 2 | `MINING_MIN_NUM_BURIED_ITEMS` |
| `mining.maxItems` | Minería: y como mucho | 4 | `MINING_MAX_NUM_BURIED_ITEMS` |
| `mining.stones` | Minería: cuántas piedras | 2 | `MINING_NUM_BURIED_STONES` |
| `mining.ownMessageBox` | Minería: sus textos, con su propio cuadro | no | `MINING_USE_DEFAULT_MESSAGE_BOX` |

</details>

<details><summary>Movimientos y ficha</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `moves.forgetHidden` | Las MO se pueden olvidar | no | `P_CAN_FORGET_HIDDEN_MOVE` |
| `moves.confirmStop` | Pregunta antes de renunciar a un movimiento | no | `P_ASK_MOVE_CONFIRMATION` |
| `moves.dynamicTypes` | Se ve el tipo que tiene ahora cada movimiento (Poder Oculto…) | no | `P_SHOW_DYNAMIC_TYPES` |
| `contest.hideData` | Sin datos de concursos en la ficha | no | `C_HIDE_CONTEST_DATA` |
| `relearner.all` | Recordar movimientos: también los huevo, de MT y de tutor | no | `P_ENABLE_MOVE_RELEARNERS` |
| `relearner.sorted` | Por orden alfabético | no | `P_SORT_MOVES` |
| `relearner.preEvolution` | También los de sus preevoluciones | no | `P_PRE_EVO_MOVES` |
| `relearner.anyLevel` | También los que aún no toca aprender | no | `P_ENABLE_ALL_LEVEL_UP_MOVES` |
| `relearner.machines` | Los de las MT que se tienen | no | `P_TM_MOVES_RELEARNER` |
| `relearner.allMachines` | Los de todas las MT | no | `P_ENABLE_ALL_TM_MOVES` |
| `relearner.eggFlag` | Con ella, los movimientos huevo | sin flag | `P_FLAG_EGG_MOVES` |
| `relearner.tutorFlag` | Con ella, los de los tutores | sin flag | `P_FLAG_TUTOR_MOVES` |
| `relearner.inSummary` | Se recuerdan desde la ficha | sí | `P_SUMMARY_SCREEN_MOVE_RELEARNER` |
| `relearner.fullPp` | Vuelven con todos sus PP | sí | `P_SUMMARY_MOVE_RELEARNER_FULL_PP` |
| `summary.rename` | Cambiar el mote desde la ficha | sí | `P_SUMMARY_SCREEN_RENAME` |
| `summary.natureColors` | En color, lo que sube y baja la naturaleza | sí | `P_SUMMARY_SCREEN_NATURE_COLORS` |
| `summary.ivEv` | Ver los IV y EV en la ficha (con A) | no | `P_SUMMARY_SCREEN_IV_EV_INFO` |
| `summary.ivEvFlag` | Lo mismo, si está puesta | sin flag | `P_FLAG_SUMMARY_SCREEN_IV_EV_INFO` |
| `summary.ivEvBoxOnly` | Solo desde el PC | no | `P_SUMMARY_SCREEN_IV_EV_BOX_ONLY` |
| `summary.ivEvLabels` | Con su rótulo | no | `P_SUMMARY_SCREEN_IV_EV_TILESET` |
| `summary.ivValues` | Los IV en número y no en letra | no | `P_SUMMARY_SCREEN_IV_EV_VALUES` |
| `summary.hyperTrained` | Lo entrenado al extremo sale con el IV máximo | sí | `P_SUMMARY_SCREEN_IV_HYPERTRAIN` |
| `summary.ivOnly` | Solo los IV | no | `P_SUMMARY_SCREEN_IV_ONLY` |
| `summary.evOnly` | Solo los EV | no | `P_SUMMARY_SCREEN_EV_ONLY` |
| `summary.teraType` | Ver el teratipo | no | `P_SHOW_TERA_TYPE` |
| `stats.friendshipBoost` | La amistad sube hasta un 10 % las estadísticas | no | `B_FRIENDSHIP_BOOST` |
| `graphics.gbaSprites` | Los dibujos de los Pokémon de Game Boy Advance | no | `P_GBA_STYLE_SPECIES_GFX` |
| `graphics.gbaIcons` | Sus iconos | no | `P_GBA_STYLE_SPECIES_ICONS` |
| `graphics.gbaFootprints` | Sus huellas | no | `P_GBA_STYLE_SPECIES_FOOTPRINTS` |

</details>

<details><summary>Pokérus</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `pokerus.enabled` | Hay Pokérus | sí | `P_POKERUS_ENABLED` |
| `pokerus.infectionOdds` | Veces de cada 65536 que se coge tras un combate | 3 | `P_POKERUS_INFECTION_ODDS` |
| `pokerus.spreadOdds` | Y que pasa a un compañero | 21846 | `P_POKERUS_SPREAD_ODDS` |
| `pokerus.strains` | Qué cepas hay, según la generación | `gen4` (gen2, gen3, gen4) | `P_POKERUS_STRAIN_DISTRIBUTION` |
| `pokerus.spreadBothSides` | Pasa a los dos vecinos y no solo a uno | sí | `P_POKERUS_SPREAD_ADJACENCY` |
| `pokerus.spreadKeepsDays` | El contagiado hereda los días que quedaban | sí | `P_POKERUS_SPREAD_DAYS_LEFT` |
| `pokerus.onlyWhenHealthy` | No se coge si alguien del equipo ya lo tiene | sí | `P_POKERUS_INFECT_AGAIN` |
| `pokerus.visibleOnEgg` | Se ve en los huevos | no | `P_POKERUS_VISIBLE_ON_EGG` |
| `pokerus.infectEggs` | Los huevos también lo cogen al azar, no solo por contagio | no | `P_POKERUS_INFECT_EGG` |
| `pokerus.flag` | Solo se coge mientras está puesta | sin flag | `P_POKERUS_FLAG_INFECTION` |
| `pokerus.herdImmunity` | Quien ya lo ha pasado corta el contagio | no | `P_POKERUS_HERD_IMMUNITY` |
| `pokerus.weakVariant` | La cepa más floja la sustituye otra más fuerte al contagiarse | no | `P_POKERUS_WEAK_VARIANT` |

</details>

<details><summary>Niveles, experiencia y dificultad</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `caps.expGain` | Qué pasa al llegar al tope de nivel: nada, no se gana experiencia o se gana menos | `normal` (normal, none, reduced) | `B_EXP_CAP_TYPE` |
| `caps.levelFrom` | De dónde sale el tope: las medallas o una variable | `none` (none, milestones, variable) | `B_LEVEL_CAP_TYPE` |
| `caps.levelVariable` | Esa variable | sin variable | `B_LEVEL_CAP_VARIABLE` |
| `caps.rareCandy` | Los Caramelos Raros también lo respetan | no | `B_RARE_CANDY_CAP` |
| `caps.moreExpBelow` | Por debajo del tope se gana más | no | `B_LEVEL_CAP_EXP_UP` |
| `caps.evsFrom` | Tope de EV: por medallas, por variable o sin ganar ninguno | `none` (none, milestones, variable, noGain) | `B_EV_CAP_TYPE` |
| `caps.evVariable` | Esa variable | 8 | `B_EV_CAP_VARIABLE` |
| `caps.evItems` | Los objetos que dan EV también lo respetan | no | `B_EV_ITEMS_CAP` |
| `expShare.teamFlag` | Con ella, todo el equipo gana experiencia | sin flag | `I_EXP_SHARE_FLAG` |
| `expShare.keyItem` | El Repartir Experiencia es un objeto clave que lo enciende y lo apaga | no | `I_EXP_SHARE_ITEM` |
| `difficulty.variable` | La variable de la dificultad: 0 fácil, 1 normal, 2 difícil | sin variable | `B_VAR_DIFFICULTY` |
| `trainers.randomAbility` | La habilidad de los Pokémon de entrenador que no la tienen puesta | `first` (first, normal, any) | `B_TRAINER_MON_RANDOM_ABILITY` |
| `pools.sameEachTime` | En la misma partida, cada entrenador saca siempre los mismos | no | `B_POOL_SETTING_CONSISTENT_RNG` |
| `pools.fixedSeed` | Con una semilla fija para todas las partidas | no | `B_POOL_SETTING_USE_FIXED_SEED` |
| `pools.seed` | Esa semilla | 1917223 | `B_POOL_SETTING_FIXED_SEED` |
| `pools.speciesClause` | Sin especies repetidas | no | `B_POOL_RULE_SPECIES_CLAUSE` |
| `pools.formsAreDifferent` | Dos formas cuentan como especies distintas | no | `B_POOL_RULE_EXCLUDE_FORMS` |
| `pools.itemClause` | Sin objetos repetidos | no | `B_POOL_RULE_ITEM_CLAUSE` |
| `pools.itemExceptions` | Salvo los de su lista de excepciones | no | `B_POOL_RULES_USE_ITEM_EXCLUSIONS` |
| `pools.megaStoneClause` | Una megapiedra como mucho | no | `B_POOL_RULE_MEGA_STONE_CLAUSE` |
| `pools.zCrystalClause` | Un cristal Z como mucho | no | `B_POOL_RULE_Z_CRYSTAL_CLAUSE` |

</details>

<details><summary>Combate</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `battle.noBagVariable` | Sin mochila: 1, contra entrenadores; 2, nunca | sin variable | `B_VAR_NO_BAG_USE` |
| `battle.noWhiteoutFlag` | Perder contra un entrenador no lleva al Centro Pokémon | sin flag | `B_FLAG_NO_WHITEOUT` |
| `battle.resetAfterWhiteout` | Al perder se apagan las flags y variables de esta lista | sí | `B_RESET_FLAGS_VARS_AFTER_WHITEOUT` |
| `battle.inverseFlag` | Combate inverso: lo muy eficaz es poco eficaz y al revés | sin flag | `B_FLAG_INVERSE_BATTLE` |
| `battle.sleepClause` | No se puede dormir a dos del mismo lado | no | `B_SLEEP_CLAUSE` |
| `battle.sleepClauseFlag` | Lo mismo, mientras está puesta | sin flag | `B_FLAG_SLEEP_CLAUSE` |
| `battle.frostbite` | Los movimientos que congelan causan quemadura por frío | no | `B_USE_FROSTBITE` |
| `battle.halfTeams` | Con dos entrenadores en un lado, tres Pokémon cada uno | no | `B_MULTI_HALF_TEAMS` |
| `battle.aiPlaysFlag` | La IA lucha por el jugador | sin flag | `B_FLAG_AI_VS_AI_BATTLE` |
| `battle.catchAfterWinFlag` | Tras debilitar a un salvaje se le puede capturar, seguro | sin flag | `B_FLAG_VICTORY_CATCH_GUARANTEED` |
| `battle.catchAfterWinRandomFlag` | Lo mismo, según lo difícil que sea | sin flag | `B_FLAG_VICTORY_CATCH_RANDOM` |
| `battle.partnerMonsSeen` | Los Pokémon del compañero quedan vistos en la Pokédex | no | `B_PARTNER_MONS_MARKED_SEEN` |
| `skyBattle.flag` | Está puesta en los combates aéreos: solo luchan los que vuelan | sin flag | `B_FLAG_SKY_BATTLE` |
| `skyBattle.variable` | Donde se apunta quiénes luchan | sin variable | `B_VAR_SKY_BATTLE` |
| `skyBattle.strict` | Solo los que valían en X e Y | no | `B_SKY_BATTLE_STRICT_ELIGIBILITY` |
| `dynamax.flag` | Con ella, el jugador puede usar Dinamax | sin flag | `B_FLAG_DYNAMAX_BATTLE` |
| `tera.chargedFlag` | Está puesta mientras el Teraorbe tiene carga | sin flag | `B_FLAG_TERA_ORB_CHARGED` |
| `tera.freeFlag` | Con ella, el Teraorbe no se gasta | sin flag | `B_FLAG_TERA_ORB_NO_COST` |
| `tera.alwaysCharged` | El Teraorbe está siempre cargado | no | `B_TERA_ORB_ALWAYS_CHARGED` |
| `ai.badMovesIgnoreStatus` | La IA no cuenta los movimientos de estado al ver si le queda alguno bueno | no | `ALL_MOVES_BAD_STATUS_MOVES_BAD` |
| `ai.badMovesNeedSwitchin` | Con todos malos, solo se retira si tiene a quién sacar | no | `ALL_MOVES_BAD_NEEDS_GOOD_SWITCHIN` |
| `ai.badScoresNeedSwitchin` | Con todas las puntuaciones malas, lo mismo | no | `ALL_SCORES_BAD_NEEDS_GOOD_SWITCHIN` |
| `ai.lastMonSpares` | Con el último no usa movimientos que lo debilitan | no | `LAST_MON_PREFERS_NOT_SACRIFICE` |
| `ai.switchLosing` | Probabilidad (%) de retirarse de un cruce perdido | 0 | `SHOULD_SWITCH_LOSES_1V1_PERCENTAGE` |
| `ai.boostIntoHaze` | Probabilidad (%) de subirse características si el jugador ha usado Niebla | 0 | `BOOST_INTO_HAZE_CHANCE` |
| `ai.attacksPartnerFirst` | Quien ataca a su compañero va a por él antes que a por el rival | no | `AI_FLAG_ATTACKS_PARTNER_FOCUSES_PARTNER` |

</details>

<details><summary>Pantalla de combate</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `battleUi.types` | Los tipos junto a cada recuadro al elegir el movimiento | `never` (never, always, caught, seen) | `B_SHOW_TYPES` |
| `battleUi.effectiveness` | La eficacia de cada movimiento | `seen` (never, always, caught, seen) | `B_SHOW_EFFECTIVENESS` |
| `battleUi.foeHpPercent` | Los PS del rival en tanto por ciento | no | `B_HP_PERCENTAGE_DISPLAY` |
| `battleUi.partnerTarget` | Qué va a hacer el compañero, al elegir la acción | no | `B_SHOW_PARTNER_TARGET` |
| `battleUi.newTerrains` | Otros fondos para los campos | no | `B_NEW_TERRAIN_BACKGROUNDS` |
| `battleUi.noIntroSlide` | Sin el deslizamiento del principio | no | `B_FAST_INTRO_NO_SLIDE` |
| `battleUi.instantWeather` | El indicador del tiempo, ya en su sitio | no | `B_INSTANT_WEATHER_INDICATORS` |
| `battleUi.cursorToRun` | Contra un salvaje, B lleva el cursor a HUIR | no | `B_QUICK_MOVE_CURSOR_TO_RUN` |
| `battleUi.dynamaxMessage` | Un mensaje más al crecer con Dinamax | no | `B_SHOW_DYNAMAX_MESSAGE` |
| `battleUi.uselessZInfo` | Lo dice si un movimiento Z no tiene efecto adicional | no | `B_SHOW_USELESS_Z_MOVE_INFO` |
| `battleUi.foeInfo` | El menú de información enseña también el objeto y la habilidad del rival | no | `B_INFO_OPPOSING_INFORMATION` |
| `battleUi.waitTime` | Lo que esperan los textos: 16, lo del original; menos, más rápido | 16 | `B_WAIT_TIME_MULTIPLIER` |

</details>

<details><summary>Elegir equipo antes de combatir</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `bringPick.flag` | Está puesta mientras dura; sin ella no se puede usar | sin flag | `B_FLAG_BXPY` |
| `bringPick.minimumMons` | Hacen falta tantos Pokémon como se eligen | sí | `BXPY_FORCE_MINIMUM_MONS` |
| `bringPick.itemClause` | Sin objetos repetidos | sí | `BXPY_CLAUSE_ITEMS` |
| `bringPick.speciesClause` | Sin especies repetidas | sí | `BXPY_CLAUSE_SPECIES` |
| `bringPick.specialClause` | Sin legendarios especiales | sí | `BXPY_CLAUSE_SPECIAL_POKEMON` |
| `bringPick.heal` | Cuándo se cura el equipo | `never` (never, before, after, always) | `BXPY_HEAL` |
| `bringPick.retainChanges` | El equipo vuelve como queda tras el combate | no | `BXPY_RETAIN_CHANGES` |
| `bringPick.teamSheet` | Se puede mirar la ficha de los rivales | sí | `BXPY_OPEN_TEAM_SHEET` |
| `bringPick.showAbility` | En la ficha, su habilidad | sí | `BXPY_OPEN_TEAM_SHEET_SHOW_ENEMY_ABILITY` |
| `bringPick.showItem` | Su objeto: no, si lleva alguno, o cuál | `full` (hidden, held, full) | `BXPY_OPEN_TEAM_SHEET_SHOW_ENEMY_ITEM` |
| `bringPick.showNature` | Su naturaleza | sí | `BXPY_OPEN_TEAM_SHEET_SHOW_ENEMY_STAT_NATURE` |
| `bringPick.showEvs` | Sus EV | no | `BXPY_OPEN_TEAM_SHEET_SHOW_ENEMY_STAT_EV` |
| `bringPick.showIvs` | Sus IV | no | `BXPY_OPEN_TEAM_SHEET_SHOW_ENEMY_STAT_IV` |
| `bringPick.showTera` | Su teratipo | sí | `BXPY_OPEN_TEAM_SHEET_SHOW_ENEMY_GIMMICK_TERA` |
| `bringPick.showMoves` | Sus movimientos | sí | `BXPY_OPEN_TEAM_SHEET_SHOW_ENEMY_MOVE` |
| `bringPick.showSpecies` | Qué especie se ve: ninguna, la de base o la de verdad | `full` (hidden, base, full) | `BXPY_TEAM_PREVIEW_SHOW_ENEMY_SPECIES` |
| `bringPick.showGender` | Su sexo | sí | `BXPY_TEAM_PREVIEW_SHOW_ENEMY_GENDER` |
| `bringPick.showLevel` | Su nivel | sí | `BXPY_TEAM_PREVIEW_SHOW_ENEMY_LEVEL` |
| `bringPick.defensePoints` | Lo que puntúa la IA que aguante bien a un rival | 2 | `DEFENSIVE_MATCHUP_POINTS` |
| `bringPick.offensePoints` | Que le haga mucho daño | 2 | `OFFENSIVE_MATCHUP_POINTS` |
| `bringPick.speedPoints` | Que sea más rápido | 1 | `OUTSPEED_MATCHUP_POINTS` |
| `bringPick.winPoints` | Que le gane solo | 5 | `CAN_1V1_MATCHUP_POINTS` |
| `bringPick.skin` | El aspecto: el clásico o el de Champions | `classic` (classic, champions) | `BXPY_SKIN` |
| `bringPick.scrolling` | El fondo se mueve | sí | `BXPY_SCROLLING_BACKGROUND` |

</details>

<details><summary>Otros dibujos en las animaciones</summary>

| Opción | Qué hace | Por defecto | En la config de expansion |
|---|---|---|---|
| `particles.sword` | La espada | no | `B_NEW_SWORD_PARTICLE` |
| `particles.leechSeed` | Drenadoras | no | `B_NEW_LEECH_SEED_PARTICLE` |
| `particles.hornAttack` | El cuerno | no | `B_NEW_HORN_ATTACK_PARTICLE` |
| `particles.rocks` | Las rocas | no | `B_NEW_ROCKS_PARTICLE` |
| `particles.leaf` | Las hojas | no | `B_NEW_LEAF_PARTICLE` |
| `particles.ember` | Las ascuas | no | `B_NEW_EMBER_PARTICLES` |
| `particles.meanLook` | Mal de Ojo | no | `B_NEW_MEAN_LOOK_PARTICLE` |
| `particles.teeth` | Los dientes | no | `B_NEW_TEETH_PARTICLE` |
| `particles.handsFeet` | Las manos y los pies | no | `B_NEW_HANDS_FEET_PARTICLE` |
| `particles.spikes` | Las púas | no | `B_NEW_SPIKES_PARTICLE` |
| `particles.flyBubble` | La burbuja de Vuelo | no | `B_NEW_FLY_BUBBLE_PARTICLE` |
| `particles.curseNail` | El clavo de Maldición | no | `B_NEW_CURSE_NAIL_PARTICLE` |
| `particles.batonPassBall` | La bola de Relevo | no | `B_NEW_BATON_PASS_BALL_PARTICLE` |
| `particles.morningSunStar` | La estrella de Sol Matinal | no | `B_NEW_MORNING_SUN_STAR_PARTICLE` |
| `particles.impact` | El golpe | no | `B_NEW_IMPACT_PALETTE` |
| `particles.surf` | La ola de Surf | no | `B_NEW_SURF_PARTICLE_PALETTE` |

</details>

<details><summary>La generación de cada regla de combate (241 reglas)</summary>

Cada `rules.<nombre>` es la generación cuya versión se usa: de la 1 a la 9 (por defecto, la 9) o 10, la de Pokémon
Champions. En expansion, `B_<NOMBRE>` de `include/config/battle.h`, donde se explica lo que cambia en cada una
(`rules.critChance`, `B_CRIT_CHANCE`).

Quien juega las elige en **OPCIONES › BATTLE RULES**: la primera fila pone todas a la vez (GAME, las del juego; de GEN 1 a GEN 9;
CHAMP., las de Pokémon Champions) y las demás, una a una. Se guardan en el navegador y valen para el siguiente combate, sin recargar.
Las que cambian datos (`updatedMoveData`, `updatedMoveTypes`, `updatedMoveFlags`, `sketchBans`, `updatedTypeMatchups` y
`updatedAbilityData`) salen de `battle_generations.json`, que el pipeline hace leyendo el decompilado con cada generación.

`critChance`, `critMultiplier`, `paralysisSpeed`, `confusionSelfDmgChance`, `multiHitChance`, `whiteoutMoney`, `lightBallAttackBoost`, `paralysisChance`, `hpRestorationRounding`, `expCatch`, `trainerExpMultiplier`, `splitExp`, `scaledExp`, `unevolvedExpMultiplier`, `maxLevelEvGains`, `levelUpNotification`, `recalculateStats`, `transformBattleRewards`, `burnDamage`, `burnFacadeDmg`, `bindingDamage`, `psywaveDmg`, `paybackSwitchBoost`, `hiddenPowerDmg`, `roughSkinDmg`, `knockOffDmg`, `sportDmgReduction`, `explosionDefense`, `parentalBondDmg`, `multipleTargetsDmg`, `struggleRecoil`, `recoilIfMissDmg`, `returnFrustrationDmg`, `saltCureDamage`, `ghostsEscape`, `paralyzeElectric`, `powderGrass`, `pranksterDarkTypes`, `sheerColdImmunity`, `roostPureFlying`, `statusTypeImmunity`, `fixedDmgIgnoresType`, `physicalSpecialSplit`, `bindingTurns`, `uproarTurns`, `uproarIgnoreSoundproof`, `disableTurns`, `tailwindTurns`, `sleepTurns`, `tauntTurns`, `encoreTurns`, `sportTurns`, `freezeTurns`, `recalcTurnAfterActions`, `megaEvoTurnOrder`, `faintSwitchIn`, `rampageConfusion`, `uproar`, `afterYouTurnOrder`, `encorePriority`, `protectFailureRate`, `toxicNeverMiss`, `minimizeDmgAcc`, `blizzardHail`, `sheerColdAcc`, `fellStingerStatRaise`, `kingsShieldLowerAtk`, `speedBuffingRapidSpin`, `chargeSpdefRaise`, `minimizeEvasion`, `growthStatRaise`, `focusEnergyCritRatio`, `psychUpCritRatio`, `ppReducedBySpite`, `canSpiteFail`, `hiddenPowerCounter`, `incinerateGems`, `crashIfTargetImmune`, `mementoFail`, `partingShotSwitch`, `glareGhost`, `skillSwap`, `wishHpSource`, `rootedGrounding`, `teleportBehavior`, `darkVoidFail`, `hitThaw`, `healingWishSwitch`, `defogEffectClearing`, `hazeFocusEnergy`, `stockpileRaisesDefs`, `transformTargetFail`, `transformUserFail`, `transformSubstituteFail`, `transformShiny`, `wideGuard`, `quickGuard`, `imprison`, `tauntMeFirst`, `allySwitchFailChance`, `healBellSoundproof`, `charge`, `powderStatusHeavyRain`, `destinyBondFail`, `foresightFail`, `miracleEyeFail`, `pursuitTarget`, `skipRecharge`, `dreamEaterLiquidOoze`, `dreamEaterSubstitute`, `counterMirrorCoatAlly`, `counterTryHitPartner`, `absorbMessage`, `updatedConversion`, `rageFist`, `firstTurnMove`, `belchSelectable`, `stuffCheeksSelectable`, `spitUpSelectable`, `movesThatRemoveType`, `lastResortSelectable`, `galeWings`, `shadowTagEscape`, `moodyAccEvasion`, `flashFireFrozen`, `synchronizeToxic`, `updatedIntimidate`, `obliviousTaunt`, `sturdy`, `plusMinusInteraction`, `redirectAbilityImmunity`, `redirectAbilityAllies`, `leafGuardPreventsRest`, `transistorBoost`, `illuminateEffect`, `weakArmorSpeed`, `proteanLibero`, `intrepidSword`, `dauntlessShield`, `disguiseHpLoss`, `abilityTriggerChance`, `pickupWild`, `ateMultiplier`, `powderOvercoat`, `infiltratorSubstitute`, `healer`, `unseenFistPiercingDrill`, `runAway`, `confuseBerriesHeal`, `xItemsBuff`, `mentalHerb`, `stealWildItems`, `restoreHeldBattleItems`, `soulDewBoost`, `ironBall`, `netBallModifier`, `nestBallModifier`, `repeatBallModifier`, `timerBallModifier`, `duskBallModifier`, `quickBallModifier`, `lureBallModifier`, `heavyBallModifier`, `dreamBallModifier`, `friendBallModifier`, `abilityWeather`, `sandstormSpdefBoost`, `sandstormSolarBeam`, `snowWarning`, `terrainTypeBoost`, `incapacitatedCatchBonus`, `lowLevelCatchBonus`, `missingBadgeCatchMalus`, `criticalCaptureIfOwned`, `catchSwapIntoParty`, `trainerClassPokeBalls`, `toxicReversal`, `secretPowerEffect`, `naturePowerMoves`, `camouflageTypes`, `beatUp`, `metronomeMoves`, `sereneGraceBoost`, `badgeBoost`, `obedienceMechanics`, `evolutionAfterWhiteout`, `pressureAllies`, `brickBreak`, `quashTurnOrder`, `snatch`, `rageBuilds`, `updatedConversion_2`, `modernTrickChoiceLock`, `klutzFlingInteraction`, `batonPassTrapping`, `healBlocking`, `autotomizeFormChange`, `transformSemiInvFail`, `transformFormChanges`, `knockOffRemoval`, `encoreTarget`, `timeOfDayHealingMoves`, `focusPunchFailure`, `checkUserFailure`, `faintMoveEffectTiming`, `sheerForceTiming`, `moveEffectsBeforeMoves`, `queuedSwitchTimings`, `returnStolenNpcItems`, `truant`, `stanceChangeFail`, `weatherForms`, `symbiosisGems`, `magicGuard`, `battleBond`, `defiantStickyWeb`, `mirrorArmorStickyWeb`, `dancerOrder`, `emergencyExit`, `faintingKeepsForm`, `overworldFog`, `overworldSnow`, `overworldWeatherOverride`, `diveBallModifier`, `transformCatchRate`, `semiInvulnerableCatch`, `tryCatchTrainerBall`, `multiBattleWhiteout`, `hpbarColorThreshold`, `enemyThrowBalls`, `enemyThrowBallsSound`, `playerThrowBallsSound`, `enemyMonShadowStyle`, `moveRearrangementInBattle`, `secretPowerAnimation`, `updatedMoveData`, `updatedMoveTypes`, `updatedMoveFlags`, `sketchBans`, `updatedTypeMatchups`, `updatedAbilityData`.

</details>

## Comparación con `pokeemerald-expansion`

Qué hay de expansion (1.18, commit `12264780`) en el motor y qué falta, a 2026-12-30. Se ha comparado por nombres: especies, movimientos, objetos, órdenes de guion, `special`, `include/config`, sonidos y
dibujos. **Migrado** es que está y tiene pruebas; **a medias**, que falta lo que se dice; **falta**, que no está. Alguna de las que faltan puede estar hecha con otro nombre: se confirma al ponerse con ella.

### Datos

| Qué | Estado | Detalle |
|---|---|---|
| Especies, formas y estadísticas | Migrado | 1.571, de la 1.ª a la 9.ª generación, con Mega, Gigamax, regionales y fusiones |
| Movimientos | Migrado | Los 933, con sus efectos y animaciones |
| Habilidades | Migrado | Todas |
| Aprendizaje por nivel y por huevo | Migrado | |
| Lo que se enseña con MT y tutores | Migrado | La lista entera; cada juego se queda con sus máquinas y tutores |
| Objetos | Migrado | 823; de las MT, las 58 que expansion define (TM51 a TM100 son huecos vacíos) |
| Tabla de tipos y naturalezas | Migrado | |
| Mapas de Hoenn y de Kanto | Migrado | 920 de 939; los 19 que faltan no tienen acceso y no se migran |
| Canciones y efectos | Migrado | Las 530 que tienen partitura, todas en el motor |
| Personajes y objetos del mapa | Migrado | Todos en el motor, los use o no un juego |
| Fotos de entrenador, de frente y de espaldas | Migrado | Todas en el motor |

### Combate

| Qué | Estado | Detalle |
|---|---|---|
| Fórmulas, turnos, estados, climas, campos, trampas y objetos equipados | Migrado | |
| Individuales, dobles, con compañero y contra dos entrenadores | Migrado | |
| Megaevolución, Regresión Primigenia, Ultraexplosión, movimientos Z, Dinamax, Gigamax y Teracristalización | Migrado | |
| Reglas de cada generación (`B_*`) | Migrado | Todas las que van por generación, elegibles en OPCIONES |
| IA de los entrenadores | Migrado | Todas sus banderas |
| Combate inverso, aéreo, cláusula del sueño, elegir equipo antes de luchar, topes de nivel | Migrado | Funciones opcionales |
| Instalaciones del Frente Batalla, Colina y Torre Entrenador | Migrado | |
| La IA juega por el jugador (`B_FLAG_AI_VS_AI_BATTLE`) y dos entrenadores entre sí (`ai_vs_ai_battle`) | Migrado | Como en expansion, el jugador se queda con el equipo del primero |
| Combates en pareja por partes o con los equipos enteros (`setmultitrainerbattle`, `multi_do`, `multi_fixed_*`, `multi_wild`) | Migrado | |
| Frases del entrenador a mitad del combate (`trainer_slide.c`) | Migrado | Sus 25 momentos (primer golpe crítico, último Pokémon, pocos PS, Megaevolución…), por entrenador y dificultad, en `trainer_slides-en.json`. Expansion no trae ninguna escrita; las de HeartGold son las suyas |
| Empezar con campo, clima, zonas, viento o trampas (`setstartingstatus` y «Starting Status» del entrenador) | Migrado | Lo del guion vale para un solo combate |
| Potenciador de los Pokémon dominantes (`settotemboost`) | Migrado | |
| Ilusión de Zoroark: nombre, dibujo, grito y tipos de otro del equipo hasta el primer golpe | Migrado | También engaña a la IA y a la pantalla de información del combate |
| IA propia de cada juego (`setdynamicaifunc`, `setdynamicswitchaifunc`, `setdynamicmonchoiceaifunc`) | Migrado | En expansion es código C; aquí, funciones de TypeScript del juego (`GameDefinition.battleAi`) |
| Grabar un combate y volver a verlo (`recorded_battle.c`) | Migrado | Los del Frente Batalla, desde el Pase Frontera. Se guarda lo que se vio, no el azar: se repite igual aunque cambien las reglas |

### Pokémon

| Qué | Estado | Detalle |
|---|---|---|
| Equipo, cajas, ficha, evolución, cría, amistad, Pokérus, cintas y formas | Migrado | La amistad cuenta el Cascabel Alivio, la Lujo Ball, los líderes y la Liga, y caer ante un rival 30 niveles por encima |
| Mentas, Cápsula y Parche Habilidad, caramelos de experiencia y de Dinamax | Migrado | |
| Recordar movimientos, Pokédex normal y HGSS, DexNav | Migrado | |
| Entrenamiento extremo (`canhypertrain`, `hypertrain` y su marca en la ficha) | Migrado | Lo pide un guion; ninguno de los juegos tiene aún quien lo haga |
| Cambiar por guion el factor Gigamax, el teratipo, la naturaleza oculta o la habilidad | Migrado | |
| Crear uno con todos sus datos (`givemon`, `createmon`) | Migrado | Para el jugador, en el hueco que se diga, o para el próximo rival salvaje (uno o dos) |
| Cambiar por guion un movimiento, el estado, los PS o dónde se capturó (`setmonmove`, `setstatus1`, `setko`, `setmonmetlocation`) | Migrado | |
| Marca de encuentro fatídico (`setmodernfatefulencounter`) | Migrado | |
| Mirar los EV e IV del elegido, si es de una especie, y ver o apuntar en la Pokédex por guion | Migrado | |

### Guiones

| Qué | Estado | Detalle |
|---|---|---|
| Las órdenes y `special` que usan los guiones de Esmeralda y Rojo Fuego | Migrado | Salvo las de cable e inalámbrico |
| Menús montados sobre la marcha (`dynmultichoice`, `dynmultipush`, `dynmultistack`) | Migrado | También los que enseñan al lado el objeto o el Pokémon marcado (`DYN_MULTICHOICE_CB_SHOW_*`). Las órdenes del ascensor (`addelevmenuitem`, `showelevmenu`) no hacen nada, igual que en expansion: los ascensores van con su menú propio |
| Especie, objeto o elemento al azar (`getrandomspecies`, `getrandomitem`, `randomelement`, `randompercentage`) | Migrado | Las reglas de cada juego salen de `random_mon_generator.h` (`GameConfig.randomSpecies` y `randomItems`); en expansion vienen vacías: vale cualquiera |
| Dónde está, de dónde sale y hacia dónde mira un personaje, y si hay alguien en una casilla | Migrado | |
| `waitmovementall`, `setmetatileinrange`, `warpteleport`, `addpcitem`, `removeallitem`, `removedecoration`, `mappreview`, `showplayer`, `stoporasdowsing` | Migrado | |
| Condiciones para que un entrenador no te vea (`cant_see` y `cant_see_if_*`) | Migrado | Tienen que ir antes del `trainerbattle` |
| Leer la hora (`gettime`, `gettimeofday`) y guardar sin preguntar (`forcesave`) | Migrado | La hora es la del dispositivo |
| Nombre y clase de un entrenador en un texto (`buffertrainername`, `buffertrainerclassname`) | Migrado | |
| Códigos secretos escritos por el jugador (`EnterCode`) | Migrado | Cada juego dice los suyos en `GameConfig.secretCodes`; de fábrica, el de muestra de expansion |

### Mundo y sistemas

| Qué | Estado | Detalle |
|---|---|---|
| Movimiento, bicis, surf, buceo, escaleras mecánicas, hielo y rompecabezas | Migrado | |
| Las puertas que se abren y se cierran al pasar (`field_door.c`, `opendoor`, `setdooropen`) | Sí | Al entrar, al salir y por guion. En HeartGold se pasa sin animación: sus mapas salen de 3D y no traen estos dibujos |
| Acompañantes, Pokémon que siguen al jugador y salvajes a la vista | Migrado | Funciones opcionales |
| Bayas, Pokécubos, concursos, bases secretas, televisión, PokéNav, casino, Safari, minería | Migrado | |
| Islas de evento y Cueva Cambiante | Migrado | Se encienden en EVENTS, en el menú principal |
| Día y noche: el tinte del mapa y las luces (`OBJ_EVENT_GFX_LIGHT_SPRITE`) | Migrado | Farolas y carteles del Centro y de la tienda que se encienden de noche: `nightLights` en el mapa. Expansion no pone ninguna. Las ventanas que se iluminan y las paletas de noche (`lightPalettes`, `swapPalettes`) no están: ningún tileset de expansion las usa |
| Apariciones masivas | Migrado | La de la televisión y las que pone, retoca o consulta un guion (`setstaticoutbreak`, `setdynamicoutbreak`, `editoutbreak`…). El mapa va por su nombre: `getmassoutbreakdata` no da su número |
| Zona Safari | Migrado | Las que se quieran, cada una con sus bolas, pasos, forma de combatir y salida (`GameConfig.safari.zones`); en cuál se entra lo dice el guion |
| Árboles de Bonguris (`apricorn_tree.c`) | Migrado | Cada árbol, lo que da y cuánto, en `GameConfig.fruitTrees`; expansion no trae ninguno puesto y HeartGold usa sus propios guiones |
| Tiendas cuyo surtido depende de medallas, banderas o variables (`shop_criteria.c`) | Migrado | En `GameConfig.shopCriteria`, por objeto; de fábrica, ninguna, como en expansion |

### Ajustes (`include/config`)

| Qué | Estado | Detalle |
|---|---|---|
| Combate, funciones opcionales, dificultad, interfaz, encuentros, DexNav, Pokédex, acompañantes | Migrado | Explicados en «Funciones opcionales» |
| Los que antes iban con un valor fijo (pesca, correr en interiores, veneno al andar, cría, IV y EV, PC, comederos, unidades, huecos de la Pokédex…) | Migrado | `mechanics.*` y los de su tabla en «Funciones opcionales» |
| Movimientos de concurso actualizados (`C_UPDATED_*`) | Migrado | `mechanics.contestCategories` y `mechanics.contestEffects` |
| Precios y efectos de los objetos por generación (`I_PRICE`, `I_SELL_VALUE_FRACTION`, `I_KEY_FOSSILS`, `I_HEALTH_RECOVERY`…) y datos de las especies (`P_UPDATED_*`) | Al extraer | Salen con el valor que tenga expansion: para cambiarlos se cambia el `#define` y se vuelve a extraer |

### En otra fase o fuera

- **Fase multijugador:** Club de Cable, Salón Unión, intercambios y combates entre jugadores, mezcla de registros, Regalo Misterioso, Machaca Bayas, Pokémon Salto, Dodrio Bayas, y los programas de televisión y
  bases secretas que llegan de otros.
- **No se migra:** poner la hora a mano (`addtime`, `fwdtime`…, el reloj es el del dispositivo), MODO BOTONES, herramientas de depuración, ahorro de memoria del cartucho y los mapas sin acceso.

## Rojo Fuego

Se elige en la portada de la web, junto a Esmeralda, o se abre directamente con `?game=firered` (`?game=emerald` para Esmeralda). Tiene su propia partida: no toca la de
Esmeralda. Es solo Rojo Fuego; los Pokémon que solo salen en Verde Hoja están en el mismo sitio, al 50 % con el de Rojo Fuego,
y Pinsir se añade a los premios del Casino de Azulona con lo que cuesta allí.

Sus datos salen de `npm run data:extract:firered`, que lee `pokeemerald-expansion` como Rojo Fuego y los deja en `packages/pokefirered/public`.
**Expansion manda**; del decompilado original (`pret/pokefirered`, en la carpeta hermana `pokefirered`) sale solo lo que falta en ella: el
Memorín, el Poké Tele, el Tubo MT-MO, el Saco Bayas, la ayuda con L y R, el resumen de la aventura al continuar y los cuadros de los fósiles
del museo. Los textos van en ficheros `-en.json`, y lo que hace cada función, en el motor, sin saber de qué juego es.

En desarrollo:

- `?game=firered`: desde la portada, con la presentación de Oak;
- `?game=firered&save=03-gym-brock`: con una de sus partidas de prueba ([índice](packages/pokefirered/saves/README.md)); valen también las de
  Esmeralda con `at`;
- `?game=firered&save=03-gym-brock&at=VermilionCity_Frlg,24,10,down`: en otro mapa y otra casilla
  (`&mode=surf` para empezar en el agua). `at` vale también en Esmeralda.

## HeartGold

Se elige en la portada de la web o se abre con `?game=heartgold`; tiene su propia partida. Es el juego de Nintendo DS **hecho como
uno de GBA**, no una copia: una sola pantalla de 240×160, casillas de 16×16, los menús, los combates y el sonido del motor. Ante la duda
entre cómo lo hace la DS y cómo lo haría la GBA, siempre GBA.

La historia se juega entera: Johto, los Rocket, el Alto Mando, el S.S. Aqua, Kanto y Rojo (`apps/web/test/johtoStory.test.ts`, 99 capítulos).

**De dónde sale.** `npm run data:extract:heartgold` lee la carpeta hermana `pokeheartgold` y escribe en `packages/data-pipeline/out/heartgold` y
después en `packages/pokeheartgold/public`. No hace falta para jugar: lo generado está en el repo.

| Del original | Qué se hace con ello |
|---|---|
| Mapas en 3D | se dibujan vistos desde arriba, sin perspectiva, con los colores de la GBA, y se parten en casillas de 16×16 |
| Personajes | sus dibujos, reducidos a la hoja de personajes del motor |
| Guiones | se traducen a las órdenes de guion del motor; lo que no tiene equivalente se omite |
| Música y efectos | las secuencias y los instrumentos de la DS, en el formato del sintetizador del motor |
| Entrenadores, encuentros, tiendas, intercambios, objetos | sus datos, con los Pokémon, ataques y habilidades del catálogo del motor |
| Menús, combates, objetos comunes | los de Rojo Fuego y los del motor |

La extracción entera es larga; con dos procesos a la vez va mejor:

```bash
npm run data:extract:heartgold                      # todo
npm run data:extract:heartgold -- --part=1/2        # solo los mapas, una de cada dos partes
npm run data:extract:heartgold -- --rest            # todo menos los mapas, y lo reparte
npm run data:extract:heartgold -- --map=NewBark     # un solo mapa
```

En desarrollo, `?game=heartgold&save=01-new-bark` empieza en una de sus partidas de prueba ([índice](packages/pokeheartgold/saves/README.md)), y
con `&at=<Mapa>,x,y[,dirección]`, en otro sitio.

### Dudas por resolver

Lo que se dejó apuntado mientras se hacía. Desde el 2026-12-29 se va resolviendo por el orden acordado; en el motor, solo con añadidos nuevos,
apagados en los otros dos juegos.

**Solo de aspecto:** las paredes de catorce cuevas de roca (las Cataratas Tohjo, el fondo de las Islas Remolino, Mt. Mortar, el Monte Plateado, la Cueva Celeste…) se cortan donde cambia el suelo
y salen derechas (`CUT_CAVES` en `heartgold/scenery.ts`). En las demás no se nota o salía peor, y se dejan. En las Cataratas Tohjo queda algún pico suelto en el borde, fuera de por donde se anda.

**Decidido el 2026-12-30** (se hace después de EVENTOS y antes de lo que falta de expansion):

- Hecho: en Esmeralda se navega por debajo de los puentes (Rutas 110, 119 y 120) y el cuentacuentos de Malvalona pregunta de verdad; el ÁREA de la Pokédex de Rojo Fuego usa los mapas de Kanto y las Islas Sete.
- Hecho: las cuatro porterías del Pokéathlon y las estatuas de piedra; el gimnasio de Iris, a oscuras, con luz alrededor de cada vela.
- Hecho: los dos de la guardería pasean por el jardín de la casa; la señal de los Unown saca antes las letras que faltan; el marinero del S.S. Aqua se gira; la carta del Spearow, con su texto.
- Hecho: las contraseñas de Primo: EVENTS las dice, y se le escriben a Primo como en el original.
- Hecho: las paredes inclinadas junto a las cataratas, derechas; y en la Zona Safari, las copas de los árboles de una zona asoman en la de al lado.
- Hechas: la voz de Chatot (el navegador pide permiso para usar el micrófono; sin él, no aprende nada); la Caja Moda, con botones (sin lo que solo hace con otros jugadores: los diez marcos con fotos de otros se quedan vacíos hasta la FASE MULTIJUGADOR); las hojas
  brillantes, con su corona y su diploma, y las escenas del Pokémon que sigue al jugador.
- Hecho: todo lo que faltaba de expansion (tabla «Comparación»), salvo lo que allí se dice.
- No se hacen: el Parque Compi y el Geonet.

**Decidido (2026-12-30):** del código del motor que no usaba nadie se han quitado `MoveExecutor.isTrapped` y `requestSwitchOutPublic` (repetían `isTrappedIn` y `requestSwitchOut`); `Abilities.sideHas`, `hpBar` (`menus/ui.ts`) y `pickOption` (`menus/CursorList.ts`) se quedan, con sus pruebas, para otros juegos.

**¿Se hacen, y cómo, en estilo GBA?**

7. El Pokéathlon está hecho, con las diez pruebas llevadas a los botones (en DS eran con el lápiz): cada una explica los suyos en su cartel. El campo se ve entero
   en una pantalla en vez de en dos.
   Competir contra otras consolas queda para la FASE MULTIJUGADOR.
8. Pokégear: la agenda, las llamadas, las revanchas y la radio ya están, y también los fotógrafos y su álbum (en el PC del jugador). Las llamadas de la historia siguen en la ventana de llamadas de GBA.
9. (Hecho: los sellos de las Poké Ball.) El Pokéwalker y los muebles de casa no se hacen (decidido el 2026-12-29).
10. El Frente Batalla (Torre, Fábrica, Mansión, Castillo y salón recreativo) está hecho, sin la grabación de combates ni los récords de los amigos. Los modos con otros jugadores, y la Zona Safari de un amigo, son de la FASE MULTIJUGADOR.
11. Los mecanismos de los gimnasios están hechos (ver el histórico). Las escenas de Arceus y de Celebi salen con EVENTS.
14. Wi-Fi y Salón Unión (FASE MULTIJUGADOR).

**Lo de la gente con los Pokémon:** las cartas de DS no están en el catálogo, así que la que lleva el
Spearow prestado es una de GBA, con el texto de la suya.

**Lo que no está de los guiones del original** (lo dice el extractor al acabar; casi todo son órdenes de salas de conexión):

- *FASE MULTIJUGADOR*: Salón Unión, Wi-Fi, GTS, terminal global, avatares, mezcla de registros, combates por cable, Regalo Misterioso, clasificaciones con otros jugadores, los
  otros diez rivales de la Casa del Entrenador.
- *No se hacen*: el Parque Compi (traía Pokémon de cartuchos de GBA), lo que solo es con el lápiz (los adornos de las fotos), el Geonet.

**Detalles que no casan del todo:** los premios Pokémon del casino que cambian según la versión
(Ekans y Sandshrew) son los de HeartGold: los dos se encuentran salvajes. Gulpin y Mawile solo salen en las apariciones masivas, que anuncia la radio.

## Histórico

Lo que se hizo en cada fase de la migración está en [`docs/historico.md`](docs/historico.md), y lo que queda por hacer, en
`CLAUDE.md`.
