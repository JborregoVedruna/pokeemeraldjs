Actúa como un Arquitecto de Software Senior especializado en desarrollo de videojuegos web (TypeScript, Phaser 3), desarrollo frontend moderno (Astro, Tailwind CSS) e ingeniería inversa de motores clásicos (C / decompilación GBA).

Tu objetivo es construir un motor RPG 2D estilo Pokémon en navegador migrando los datos, reglas de negocio y lógica jugable desde un repositorio local de `pokeemerald-expansion` ubicado en: `C:\Users\admin\development\Cliente\pokejs\pokeemerald-expansion`. (ultimo commit 7d5c5cbbeff5059e42638d420d98f2463336fbbf)

### 1. STACK TECNOLÓGICO Y ESTRUCTURA DEL MONOREPO
Crea un proyecto modular en TypeScript estricto con la siguiente estructura:
- `/packages/core` -> Dominio y casos de uso (100% TypeScript puro, CERO dependencias de Phaser, DOM o Astro).
- `/packages/adapters-phaser` -> Motor gráfico, renderizado, audio, inputs y escenas de Phaser 3.
- `/packages/data-pipeline` -> Scripts en Node.js/TS para parsear los archivos `.h`, `.c` y mapas de `pokeemerald-expansion` a JSON/Tiled.
- `/apps/web` -> Aplicación web en Astro + Tailwind CSS que aloja el canvas del juego, UI externa (controles táctiles, menús auxiliares, estado de partida) y persistencia en LocalStorage/IndexedDB.

---

### 2. ARQUITECTURA HEXAGONAL (PORTS & ADAPTERS) EN `/packages/core`
Debes respetar estrictamente la regla de dependencia: el dominio no sabe que existe Phaser ni Astro.

1. **Domain (`src/domain/`):**
   - **Entidades y Value Objects:** `PokemonInstance`, `Species`, `Move`, `Stats`, `Nature`, `TypeChart`, `Trainer`, `Inventory`, `WorldMap`, `TilePosition`, `PlayerState`.
   - **Servicios de Dominio:**
     - `DamageCalculator`: Fórmulas exactas de daño, críticos, STAB, efectividad de tipos y clima de `pokeemerald-expansion`.
     - `BattleEngine`: Máquina de estados pura por turnos (selección de acciones, orden por prioridad/velocidad, ejecución de movimientos, estados alterados, habilidades, captura y experiencia).
     - `OverworldEngine`: Lógica de movimiento en cuadrícula (grid-based), colisiones, saltos de desniveles (ledges), encuentros aleatorios en hierba y disparadores de eventos.

2. **Application (`src/application/`):**
   - **Casos de Uso:** `MovePlayerUseCase`, `StartWildBattleUseCase`, `ExecuteBattleTurnUseCase`, `UseItemUseCase`, `SaveGameUseCase`, `LoadGameUseCase`.
   - **Ports (Interfaces):**
     - *Driving Ports (Entrada):* `IGameCommandBus` (comandos emitidos por teclado, gamepad o botones UI de Astro/Tailwind).
     - *Driven Ports (Salida):* `IRendererPort`, `IAudioPort`, `IDataRepositoryPort` (carga de JSONs de especies, movimientos, mapas), `ISaveStoragePort`, `IEventPublisherPort` (emite eventos de dominio hacia Phaser y hacia la UI de Astro).

3. **Adapters (`packages/adapters-phaser` y `apps/web`):**
   - **Phaser Adapter:** Implementa `IRendererPort` y se suscribe a `IEventPublisherPort`. Escenas principales: `BootScene`, `OverworldScene` (Tilemaps de Tiled, movimiento interpolado entre tiles, cámaras), `BattleScene` (HUD de combate, barras de PS animadas, sprites frontal/trasero, cola de mensajes) y `MenuScene`.
   - **Web / Astro Adapter:** Integra el canvas de Phaser en Astro a pantalla completa: la web muestra solo la pantalla del juego. Título, menú START, equipo, mochila, Pokédex, guardar, opciones y demás van dentro del juego (`MenuScene`), como en el original. Tailwind solo para el mando táctil, que aparece como capa en pantallas táctiles.

---

### 3. REGLAS DE MIGRACIÓN DESDE `pokeemerald-expansion`
- **La hora del juego es siempre la del dispositivo** (ordenador o móvil): no se puede poner a mano ni se guarda ningún desfase; el reloj de pared solo la muestra.
- **NO traduzcas C a TypeScript línea por línea.** Extrae los datos y reimplementa las reglas limpiamente en el dominio.
- Crea parsers en `/packages/data-pipeline` que lean directamente de `pokeemerald-expansion`:
  - `src/data/pokemon/species_info.h` -> `species.json`
  - `src/data/moves_info.h` -> `moves.json`
  - `src/battle_main.c` / tablas de tipos -> `type_chart.json`
  - Sprites y tilesets -> convertir/indexar PNGs y paletas a assets listos para Phaser.
  - Mapas (`data/maps/`) -> exportar estructura de colisiones, warps y encuentros a formato JSON compatible con Tiled.

---

### 4. METODOLOGÍA DE EJECUCIÓN POR FASES (OBLIGATORIO)
No intentes generar todo el código a la vez. Trabajaremos de forma iterativa. Al finalizar cada fase, detente, verifica que compila sin errores de tipos (`tsc --noEmit`) y pídeme confirmación para pasar a la siguiente:

- **Fases 1–26 y la actualización a expansion 1.18: hechas.** Qué se hizo en cada una, en `docs/historico.md` (solo consulta: léelo cuando haga falta, no entero). Al terminar una fase o tanda se apunta allí, no aquí.
- **FASE 27 (Mapas que faltan y novedades de expansion 1.18, en curso):** por tandas:
  1. **Islas de evento** y 2. **salas de conexión: hechas** (`docs/historico.md`). **Los billetes (Ticket Eón, Ticket Aurora, Mapa Viejo y Ticket Misti) no los da el juego de momento**: cómo se consiguen se decidirá más adelante. La acción que da uno con sus flags (`event_ticket.give`) está hecha, sin nadie que la llame.
  3. **El menú de información del combate** (`battle_info.c`, tecla L en el menú de acciones, `B_INFO_ENABLED`): resumen de los que luchan y ficha de cada uno con tipos, características y efectos activos con sus turnos.
  4. **Comandar** (`ABILITY_COMMANDER`, Dondozo y Tatsugiri) y **Orden Lista** (`order_up`).
  5. **Las evoluciones que piden un gesto propio** (Milcery girando, Yamask de Galar, Kubfu), que en Esmeralda no tienen script.
  6. Partidas, navegador y documentación.

  Con esto quedan exportados todos los mapas de Hoenn que se usan. Los otros 15 (`*Unused*` y `Route104_Prototype*`) son restos sin acceso en el original y no se migran.
- **FASE 28 (Funciones opcionales de expansion, sin empezar):** las que `pokeemerald-expansion` trae hechas pero apagadas en `include/config/*.h` (o listas y sin usar en Esmeralda), y también las propias de Rojo Fuego y Verde Hoja (tandas 13–15). Reglas de la fase: cada una es un ajuste del motor que llega por `GameConfig` (el pipeline lee su valor de la config, y así se activan solas si se cambian allí), **apagada por defecto para que Esmeralda siga igual**, sin nombres de Esmeralda en `core`, con sus textos en `-en.json`, sus tests con la opción encendida y apagada, y una partida de prueba por tanda cuando se vea en pantalla. Antes de cada tanda se comprueba qué lee ya el pipeline (p. ej. `I_REUSABLE_TMS`, `OW_BERRY_MULCH_USAGE`, `P_CAN_FORGET_HIDDEN_MOVE`, `P_ASK_MOVE_CONFIRMATION`, `B_FLAG_DYNAMAX_BATTLE` y las del Orbe Teracristal) para no repetirlo. **Todo se escribe ya separado para la división posterior:** la función y su pantalla en el motor, sin saber de ningún juego, y lo concreto (flags, variables, mapas, textos y si va encendida) en los datos o en `emerald/`; si una tanda toca código que mezcla las dos cosas, se separa en esa tanda. Por tandas:
  1. **Base:** el apartado de funciones opcionales en `GameConfig`, su extractor, las opciones que piden una flag o una variable (en expansion valen 0: el juego dice cuál usa) y la forma de encenderlas en desarrollo para probarlas.
  2. **Pokémon y personajes que siguen al jugador:** Pokémon seguidor (`OW_FOLLOWERS_ENABLED`, con sus mensajes al hablarle, formas por el clima `OW_FOLLOWERS_WEATHER_FORMS`, copiar salvajes `OW_FOLLOWERS_COPY_WILD_PKMN`, `B_FLAG_FOLLOWERS_DISABLED`; permite la evolución por pasos `min_overworld_steps` y `getdirectiontoface`) y personaje acompañante (`follower_npc.h`: scripts, combates con él y curación después).
  3. **Encuentros salvajes:** Pokémon visibles en el mapa (`WE_OW_ENCOUNTERS` y sus `WE_OWE_*`), encuentros según la hora (`OW_TIME_OF_DAY_ENCOUNTERS`), salvajes dobles (`WE_DOUBLE_WILD_CHANCE`, `WE_FLAG_FORCE_DOUBLE_WILD`, enemigos naturales), sin encuentros, sin capturar, sin huir y salvajes listos (`WE_FLAG_*`, `WE_SMART_WILD_AI_FLAG`, `B_VAR_WILD_AI_FLAGS`), pesca en cadena, por cercanía, por hora y con seguidor (`I_FISHING_*`), y forzar o impedir los variocolor (`P_FLAG_FORCE_SHINY`, `P_FLAG_FORCE_NO_SHINY`, `P_ONLY_OBTAINABLE_SHINIES`, `P_NO_SHINIES_WITHOUT_POKEBALLS`).
  4. **DexNav** (`dexnav.c`): su pantalla, la búsqueda en la hierba, el modo detector, las cadenas y los niveles de búsqueda.
  5. **Pokédex HGSS** (`POKEDEX_PLUS_HGSS`): estadísticas, movimientos, evoluciones y formas, con su modo oscuro y sus ajustes `HGSS_*`.
  6. **Bayas:** mutaciones, humedad del suelo, abonos, malas hierbas, plagas, seis etapas, plantas que no desaparecen y los otros ritmos de crecimiento y cosecha (`OW_BERRY_*`).
  7. **Mapa e interfaz:** Treparrocas y Despejar como movimientos de campo, volar desde el mapa (`OW_FLAG_POKE_RIDER`), Buscapelea (`I_VS_SEEKER_CHARGING`), Zahorí de ORAS (`I_ORAS_DOWSING_FLAG`), objetos al romper rocas (`OW_ROCK_SMASH_ITEMS`), descripción de los objetos al encontrarlos (`OW_SHOW_ITEM_DESCRIPTIONS`), cartel del mapa de Blanco y Negro (`OW_POPUP_GENERATION`) y no repetirlo, recuadro con el nombre del que habla (`name_box.h`; su versión automática para entrenadores), escaleras lentas, dos entrenadores a la vez con un solo Pokémon, que no te vean los entrenadores (`OW_FLAG_NO_TRAINER_SEE`), reloj ligado al tiempo de juego (`OW_USE_FAKE_RTC`, `OW_FLAG_PAUSE_TIME`), semilla diaria, guardar en la Zona Safari, encuentros al azar en la Pirámide, texto instantáneo y avance automático del texto (`text.h`).
  8. **Ficha y movimientos:** IV y EV en la ficha (`P_SUMMARY_SCREEN_IV_EV_*`), teratipo en la ficha (`P_SHOW_TERA_TYPE`), recordar movimientos huevo, de MT, de tutor y de la preevolución (`P_ENABLE_MOVE_RELEARNERS` y las suyas), tipos que cambian (`P_SHOW_DYNAMIC_TYPES`), olvidar MO, confirmar que no se aprende, MT reutilizables, evolucionar con el objeto desde la mochila (`I_USE_EVO_HELD_ITEMS_FROM_BAG`), los ajustes de Pokérus (`pokerus.h`), ocultar los datos de concurso (`C_HIDE_CONTEST_DATA`) y los gráficos al estilo GBA (`P_GBA_STYLE_*`).
  9. **Experiencia y dificultad:** topes de nivel y de EV (`caps.h`), Repartir Experiencia para todo el equipo (`I_EXP_SHARE_FLAG`, `I_EXP_SHARE_ITEM`), niveles de dificultad (`B_VAR_DIFFICULTY`), equipos de entrenador sacados de un grupo (`B_POOL_*`), habilidad al azar de los Pokémon de entrenadores, sin mochila en combate (`B_VAR_NO_BAG_USE`), no desmayarse al perder (`B_FLAG_NO_WHITEOUT`) y los ajustes de la IA apagados (`ai.h`).
  10. **Reglas de combate:** combate inverso, combates aéreos, cláusula del sueño, congelación tipo Leyendas (`B_USE_FROSTBITE`), Dinamax para todos los entrenadores, Orbe Teracristal con carga, captura tras ganar (`B_FLAG_VICTORY_CATCH_*`), la IA jugando por el jugador (`B_FLAG_AI_VS_AI_BATTLE`), estadísticas por amistad, equipos de tres por entrenador (`B_MULTI_HALF_TEAMS`) y las reglas `GEN_CHAMPIONS`. Aquí hace falta poder elegir la generación de cada regla (`B_*` = `GEN_X`), que hoy están fijas en la última.
  11. **Presentación del combate:** tipos junto a la barra de PS (`B_SHOW_TYPES`), PS del rival en porcentaje, objetivo del compañero, fondos de campo nuevos, entrada rápida, cursor a HUIR con B, mensajes de Dinamax y de movimientos Z, las partículas nuevas de las animaciones (`B_NEW_*`) y datos del rival en el menú de información (`B_INFO_OPPOSING_INFORMATION`; necesita la FASE 27).
  12. **Elegir equipo antes de combatir** (BXPY: `bxpy.c`, su pantalla, la hoja de equipo y la IA que elige) y el **minijuego de minería** (`mining_minigame.c`).
  13. **Rojo Fuego y Verde Hoja: mapa y movimiento** (lo que el código guarda tras `IS_FRLG` o solo usan sus scripts; en Esmeralda, apagado): vistas previas de los mapas al entrar (`map_preview_screen.c`), casillas que hacen girar (`MB_SPIN_*`), escaleras mecánicas, ascensores con su animación y su ventana de pisos, interruptores de Fuerza, corrientes y rocas de las Islas Espuma, cubos de basura con interruptores, teletransportador, la bici única y la bajada forzada del Camino de Bicis, carteles que se leen al andar hacia ellos (`SetWalkingIntoSignVars`), los textos de muebles y máquinas, el mapa de Kanto y las Islas Sete (con el Mapa Pueblo, `region_map.c`) y los viajes en barco (`seagallop.c`, `ss_anne.c`).
  14. **Rojo Fuego y Verde Hoja: sistemas de juego:** la Zona Safari con cebo y rocas (`SAFARI_ACTIONS_FRLG`, 600 pasos), los fantasmas de la Torre Pokémon y la Scope Silph (`BATTLE_TYPE_GHOST`, `StartMarowakBattle`), el primer combate guiado por el profesor y el anciano que enseña a capturar (`battle_controller_oak_old_man.c`), la Torre Entrenador (`trainer_tower.c`), la guardería de un solo Pokémon, los tutores de movimientos propios, los masajes que suben la amistad, los récords de tamaño de Magikarp y Heracross, los encargos de Pokémon de Villa Hermosa (`SampleResortGorgeousMonAndReward`), la colección de muñecos de Lorelei, el club de fans, el orden de medallas de los movimientos de campo y la Pokédex de Kanto.
  15. **Rojo Fuego y Verde Hoja: pantallas:** título e intro (`title_screen_frlg.c`, `intro_frlg.c`), presentación del profesor con el nombre del rival (`oak_speech.c`), la ficha de entrenador con pegatinas e iconos de Pokémon, los cuadros de fósiles del museo, el Salón de la Fama (`hall_of_fame_frlg.c`) y los créditos (`credits_frlg.c`). Si una pantalla ya existe en el motor se amplía para que acepte las dos versiones por datos; no se copia.
  16. Partidas, navegador y documentación: tabla en el `README.md` con cada opción, su valor por defecto y cómo encenderla.

  Fuera de la fase: lo que solo ahorra memoria o espacio del cartucho (`FREE_*`, compresión, paletas compartidas), la depuración (`debug.h`, `quickstart.h`, `test.h`, `OW_FLAG_NO_COLLISION`), lo del Salón Unión (FASE MULTIJUGADOR) y el contenido de Rojo Fuego y Verde Hoja (sus 419 mapas, historia, entrenadores, encuentros y textos), que es del juego de Kanto (ver FUTURO). Las tandas 13–15 hacen solo el motor de sus funciones: se prueban con los pocos mapas y datos de Kanto que hagan falta, que no se publican con Esmeralda. Al empezar la tanda 13, el pipeline tiene que poder leer el decompilado como `FIRERED` además de como `EMERALD`.
- **FASE MULTIJUGADOR (final, sin número):** todo lo que necesita a otro jugador: Club de Cable (combates e intercambios por cable), Salón Unión e inalámbrico, mezcla de registros (y los programas de TV, bases secretas, frases y demás datos que llegan por ella), Machaca Bayas (y el polvo de bayas que da), licuadora con otros jugadores, Regalo Misterioso, concursos y Frente Batalla en multijugador, y cualquier otra cosa que el original solo hace con varias consolas. Los mapas de las salas de conexión y las islas de evento se hacen antes, en la FASE 27; aquí queda lo que se hace en ellas con otros jugadores. Pendiente: la Cueva Cambiante (AlteringCave, Regalo Misterioso). Pendiente de la FASE 22: los programas de TV que solo salen con otros jugadores o por la mezcla de registros (Contest Live Updates, 3 Cheers for Pokéblocks, la lotería, Spot the Cuties, Pokémon Today, Smart Shopper, el pescador, World of Masters, el rival del día, Trend Watcher, Treasure Investigators, Find That Gamer, Breaking News, Secret Base Visit, Battle Seminar, Safari Fan Club, Trainer Fan Club, Number One, Secret Base Secrets): crearlos al jugar y emitirlos. Pendiente de la FASE 21: el entrenador del e-Reader y `frontier_checkvisittrainer` de la casa de los eventos misteriosos de Arrecípolis; los minijuegos inalámbricos del Casino de Mossdeep (Pokémon Salto y Dodrio Bayas: `ChooseMonForWirelessMinigame`, `IsPokemonJumpSpeciesInParty`, `IsDodrioInParty`).
- **FUTURO (después de Esmeralda): Rojo Fuego con el mismo motor.** Se hará **solo Rojo Fuego**, porque los dos juegos son iguales salvo detalles; los Pokémon que solo salen en Verde Hoja se pondrán en Rojo Fuego en el mismo sitio en el que salen allí (`wild_encounters.json` trae las dos versiones de cada ruta; también cambian los premios del Casino de Azulona, los intercambios con personajes —`trade.h`— y la portada). Comprobado el 2026-12-23: las dos versiones tienen las mismas 132 zonas; en 89 cambia alguna especie, siempre hueco por hueco (17 especies solo en cada una). Deoxys sale en su forma normal en las dos. **Decidido:** los exclusivos comparten el hueco **al 50 %** (donde sale Ekans, la mitad de las veces sale Sandshrew), sin tocar lo que salen los demás de la ruta. **Por definir:** los premios del Casino de Azulona (cambian los Pokémon y sus precios). pokeemerald-expansion trae también los dos juegos de Kanto (`make firered` / `make leafgreen`: 419 mapas `*_Frlg` con su historia y sus scripts). Se harán como otro proyecto sobre el motor, igual que `emerald/`; las funciones que solo usan ellos se hacen antes, apagadas, en la FASE 28 (tandas 13–15), y aquí queda su contenido. **Para entonces queda también** lo de los originales que no funciona en expansion (solo están sus objetos, restos de sus nombres o, en el Memorín, el código comentado de `fame_checker.c`) y que habría que sacar de `pokefirered`: el Memorín, el Poké Tele, el Tubo MT-MO, el Saco Bayas, la ayuda con L/R y el resumen de la aventura al continuar. Por eso, desde ya, **todo lo nuevo del motor (core + adapters-phaser) va refactorizado y sin nada propio de Esmeralda**: lo concreto del juego llega por datos (GameConfig, extractores, `emeraldSpecials.ts`) o vive en `emerald/`. Si al hacer una fase se ve algo de Esmeralda metido en el motor, se saca o se apunta para sacarlo.

**ORDEN DE LO QUE QUEDA (decidido el 2026-12-23):**
- **Se puede hacer ya, en este orden:** 1) FASE 27; 2) FASE 28 entera (las 16 tandas), separando al máximo motor y juego desde el primer momento; 3) pruebas a fondo; 4) dividir el proyecto en motor y juego.
  - **División:** los cuatro proyectos de la sección 5, y documentar cómo crear un juego propio. **TODOS los métodos y funciones deben tener JSDoc y estar bien comentados** (en español): qué hacen, sus parámetros, lo que devuelven y, si viene del original, de qué función de `pokeemerald-expansion`. También los que ya existían (hoy lo tiene algo más de la mitad). Se vigila con una comprobación automática (regla de lint o test) que falle si falta alguno.
- **En definición (hay que hablarlo antes de empezar):**
  - **Versión en otros idiomas:** decidir de dónde salen las traducciones y poner en OPCIONES el idioma. Esmeralda salió en seis: japonés, inglés, francés, alemán, italiano y español. `pokeemerald-expansion` solo trae los textos en inglés.
  - **FASE MULTIJUGADOR:** incluye replantear cómo se sirve el juego. Astro se usa solo por comodidad y se va a cambiar. **El juego (Phaser) y quien lo sirve (Astro) son cosas distintas:** nada del juego puede depender de Astro ni de la página; `packages/*` no lo importan y lo que hay en `apps/web/src/game` (arranque, carga de datos, guardado) tiene que poder moverse a otro anfitrión sin cambios. Comprobado el 2026-12-23: ningún paquete importa Astro; lo que ata a la web es poco: `TouchControls.astro` (los botones táctiles son HTML de Astro) y, en `bootstrap.ts`, `import.meta.env` e `import.meta.glob`, que son de Vite.
    - Investigar el repositorio de GitHub de **Pokémon Showdown** y analizar sus funcionalidades (servidor de combates, emparejamiento, salas, formatos y reglas, repeticiones, validación de equipos) para ver qué ideas sirven. Mirar su licencia antes de usar código.
    - Idea: una **página al estilo de itch.io** donde se elija a cuál de los juegos creados con nuestro motor se quiere jugar.
    - Son ideas para estudiar; en el futuro se verá.
  - **Rojo Fuego:** ver FUTURO, en la lista de fases.

**Cosas que faltan:** siempre que digas que algo no está implementado, indica si está previsto en una fase posterior (y en cuál). Si no está en ninguna fase, impleméntalo en ese momento.

**Notas de las fases hechas que siguen valiendo al programar:**
- Los `special` nuevos: acción genérica en `core` (`SpecialAction`) y su nombre en la tabla de `data-pipeline/src/extractors/emeraldSpecials.ts`. `specialsCoverage.test.ts` falla si uno no tiene acción ni está apuntado como pendiente.
- En combate, la habilidad se lee con `MoveExecutor.abilityOf` (puede haber cambiado), los datos que duran varios turnos van en `BattleState.field` y los de un combatiente en `ActiveBattler.vol`.
- Los intermediarios de audio (`apps/web/src/game/bootstrap.ts` y el de la presentación) nombran cada método uno a uno: al añadir uno al puerto, hay que ponerlo también ahí.
- El jugador no puede usar Dinamax ni Teracristalizar en Esmeralda, y ningún script da la Pulsera Z: es la configuración de expansion, no un fallo.

---

### 5. OBJETIVO FINAL: MOTOR REUTILIZABLE (`pokeengine`) Y JUEGO (`pokeemerald`)
Ahora mismo hay 4 proyectos: `core` (TypeScript puro: reglas, sin gráficos), `adapters-phaser` (el motor en Phaser y, dentro, `emerald/`), `apps/web` (Astro, que sirve el juego y hoy guarda sus datos y gráficos en `public`) y `data-pipeline` (la herramienta que extrae los datos del decompilado). Tras la división (decidido el 2026-12-23) serán estos:
- **`core`**: las reglas del juego en TypeScript puro, sin Phaser ni nada de un juego concreto.
- **`pokeengine`** (motor, en Phaser): todo lo que tiene cualquier juego de Pokémon (bienvenida y partida nueva, overworld, diálogos, menús, combates, Pokédex, PC, tiendas, bayas, PokéNav o equivalente, medallas, guardado…) y los papeles que aparecen siempre (jugador, rival, profesor, líderes de gimnasio, Alto Mando, campeón…), parametrizados por datos y sin nombres propios.
- **`pokeemerald`** (Esmeralda, completamente en Phaser): el caso concreto creado con el motor. Lo suyo: mapas, historia, personajes, textos, ajustes, **sus datos y sus gráficos propios** (hoy en `apps/web/public`) y sus partidas de prueba. Arranca solo, sin saber quién lo sirve.
- **`web`** (de momento, Astro): simplemente sirve el juego.
- **Gráficos y sonidos comunes (decidido el 2026-12-23): van en el motor**, no repetidos en cada juego: lo que usan varios (Pokémon, menús, combate, objetos, iconos…) y **también los personajes** (en el mapa y en combate), por su papel: jugador, rival, profesor, enfermera, dependiente, clases de entrenador, gente de los pueblos… Todo eso sale por defecto, y **cada juego puede cambiar cualquiera por uno concreto suyo** sin tocar el motor. En cada juego queda solo lo suyo: mapas, portada, intro, los nombres, textos e historia de sus personajes y los gráficos que cambie.
- Aparte, **`data-pipeline`** sigue como herramienta de desarrollo, no como parte del juego: no se publica ni la necesita quien juega. Hace falta para la FASE 27, la 28, Rojo Fuego y para ponerse al día con expansion. Lo común se separa de lo de cada juego (p. ej. `emeraldSpecials.ts`).
El objetivo es poder crear después un juego propio (`pokecustom`) usando solo `core` + `pokeengine` y sus propios datos.

No hay que hacer esa división todavía, pero **todo el código nuevo o que se toque se escribe pensando en ella** y se va refactorizando poco a poco:
- Lo genérico no conoce nombres ni constantes de Esmeralda (mapas, MAPSEC, FLAG/VAR concretas, personajes, especies iniciales, textos). Eso llega por datos o por configuración.
- Lo específico de Esmeralda vive en módulos claramente identificables (por ejemplo, una carpeta `emerald/` o ficheros con nombre propio), nunca mezclado dentro de una clase genérica. Si una pieza genérica necesita un caso concreto, se extrae a una tabla o a un punto de extensión.
- Los papeles comunes (rival, profesor, líderes, medallas…) se modelan una vez de forma genérica y se reutilizan.
- **`core` es agnóstico al juego**: nada de nombres, flags, mapas, especies, músicas ni textos de Esmeralda. Lo propio de un juego le llega como datos: `GameConfig` (`data/game_config.json`, que genera el pipeline: iniciales, rival, casa, flags del sistema, músicas del motor y los `special` que solo necesitan una tabla) y el resto de JSON. Los `special` con lógica genérica (elegir inicial, PC, tiendas, bayas…) se quedan en `core` y reciben sus datos por argumento.

### 6. TEXTOS DEL JUEGO E IDIOMAS
- **Todo el texto que ve el jugador va en ficheros JSON que acaban en `-en.json`** (inglés, el idioma del original): diálogos, menús, nombres, mensajes de combate, avisos y cualquier otra cadena visible. En el futuro se añadirá la versión en español con los mismos ficheros acabados en `-sp.json`, así que cada `-en.json` debe poder tener su `-sp.json` gemelo con las mismas claves.
- **No se escribe texto del juego dentro de las clases** (ni en `core`, ni en `adapters-phaser`, ni en `apps/web`): el código pide las cadenas por clave a los ficheros del idioma activo. Lo que sale del decompilado lo genera el pipeline en esos ficheros; lo propio del motor se escribe a mano en ellos.
- Los comentarios del código y los mensajes de error para el desarrollador no son texto del juego y siguen en español.


### 7. PARTIDAS DE PRUEBA
- En `packages/adapters-phaser/saves/` hay partidas guardadas (JSON) en cada ciudad o pueblo y delante de cada líder de gimnasio, con un equipo de nivel 100 con ventaja de tipo contra el siguiente líder (el equipo de la historia está en la caja 1 del PC). Su índice está en `saves/README.md`.
- En modo desarrollo, `?save=<nombre>` en la URL carga esa partida y se salta el título (p. ej. `http://localhost:4321/?save=05-gym-roxanne`); `window.pokejsSaves` lista las que hay. El modo lo decide `PUBLIC_DEV_MODE` (`apps/web/.env`, copia de `.env.example`; sin él, el de Vite). GitHub Pages se despliega con `PUBLIC_DEV_MODE: 'true'` (en `.github/workflows/deploy.yml`) para poder probar con `?save=`; para una versión sin partidas de prueba ni acceso desde la consola, ponerlo a `'false'`.
- Para probar algo, empieza desde la partida más cercana en vez de rejugar la historia. Al hacer una fase de historia nueva, añade sus partidas (al llegar a cada ciudad y delante de cada líder o evento importante).

---

### 8. EXTRAS PROPIOS DEL JUEGO (PROHIBIDO BORRAR)
**Regla obligatoria e inamovible:** Todas las funcionalidades y mejoras extra añadidas por el usuario en el juego que no formen parte de `pokeemerald-expansion` **no se borrarán nunca** y deberán estar presentes y funcionando siempre (incluso en futuras fases, refactors o al dividir `adapters-phaser` en `pokeengine` y `pokeemerald`).

Lista de extras propios que deben mantenerse siempre:
- **Paginación en el menú de opciones:** Si hay más opciones y no caben todas en pantalla, se usará **R** para ir a la página siguiente y **L** para ir a la página anterior. La última línea de cada página tiene además los botones **PREVIOUS** y **NEXT** (izquierda/derecha para elegir, A para pulsar) y, a la derecha, **CONTINUE**, que guarda y sale (sustituye a CANCEL).
- **Fast forward en el menú de opciones:** Se podrá elegir el multiplicador de fast forward entre **x1 (desactivado), x2, x4, x10 y x20** (por defecto x20; `FAST_FORWARD_SPEEDS` en `input/fastForwardToggle.ts`). El fast forward se activará manteniendo pulsada la tecla **Mayús izquierda**, y la tecla **Bloq Mayús** funcionará como activador/desactivador (toggle) del fast forward sin necesidad de mantenerla pulsada.
- **Submenú Keyboard en el menú de opciones:** Habrá una opción **Keyboard** que, al entrar, abrirá un submenú para cambiar todas las teclas del juego. Tiene la misma estética que OPCIONES (fondo, marco elegido en FRAME, páginas) y su última línea acaba en **RESET** y, a su derecha, **CONFIRM** (sale).
- **Exportar e importar save en el menú de opciones:** Habrá dos opciones para gestionar partidas guardadas: una para **exportar save** (que descargará el JSON completo) y otra para **importar save** (que importará el JSON completo).
- **AUDIO en el menú de opciones:** una opción AUDIO (ON / OFF, por defecto ON) que silencia todo el juego (música, efectos y gritos) sin tocar las opciones de MÚSICA y EFECTOS (`channelVolumes` en `menus/audioOption.ts`). Al probar en el navegador algo que no sea de audio, se pone en OFF (en desarrollo, `window.pokejsOptions`).
- **Intro de créditos propia:** la escena corta de antes de la película de Esmeralda (la de RHH, `emerald/ExpansionIntro.ts`) dice **PRET x RHH x JUAKYLC** y debajo **POKEEMERALD EXPANSION JS** (`assets/pokejs/intro_credits.png`, dibujo propio: el pipeline no lo genera ni lo toca), y en lugar de Porygon y el huevo sale un **Metagross variocolor** con su animación de frente, su grito y sus destellos.
- **Botón FF en el mando táctil:** en móvil, un botón FF arriba en el centro activa/desactiva el avance rápido (igual que Bloq Mayús).
- Sus tests están en `packages/adapters-phaser/test/optionsExtras.test.ts` y deben pasar siempre.

### 9. EXCEPCIONES: LO QUE NO SE MIGRA
Cosas del original que **no se van a migrar** a propósito (no son tareas pendientes de ninguna fase). Si un script o menú del original las necesita, se omiten sin más:
- **MODO BOTONES** (OPCIONES: NORMAL / LR / L=A): choca con los controles propios (L/R cambian de página en OPCIONES, teclas reasignables en KEYBOARD) y no aporta en navegador. No está en el menú ni en `GameOptions`.

### 10. LA CARPETA `emerald/` (PROYECTO DE EJEMPLO DEL MOTOR)
`core` + `adapters-phaser` son un motor para crear cualquier juego de Pokémon; `packages/adapters-phaser/src/emerald/` es el proyecto que lo usa para hacer Esmeralda (lo que se dice en la sección 5 sigue igual: al final será su propio paquete). Reglas:
- **Todo lo específico de Esmeralda en el adaptador va en `emerald/`.** El motor ofrece funciones genéricas que reciben lo del juego por argumento (`GameDefinition`: título e intro, profesor con personajes, sprites y preguntas, pantalla de inicial, `afterNewGame`; `runOverworldCutscene` para escenas en el mapa…) y `emerald/` les pasa lo de Esmeralda.
- `emerald/` **solo importa la API pública del motor** (`../index`), `@pokejs/core` y Phaser; el motor **nunca importa** de `emerald/`. Su entrada es `@pokejs/adapters-phaser/emerald`. Lo vigila `packages/adapters-phaser/test/architecture.test.ts`.
- En `core`, lo de un lugar concreto (Mauville, Dewford…) no lleva su nombre: si es una funcionalidad se abstrae (`RotatingNpc`, `TrendyPhrase`) y el juego le pasa sus datos y la tabla de sus `special` en `GameConfig`; si no lo es, va a `emerald/`.
