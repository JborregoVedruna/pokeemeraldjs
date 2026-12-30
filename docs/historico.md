# Histórico de la migración

Lo que se hizo en cada fase de la migración de `pokeemerald-expansion` (diciembre de 2026). Es solo consulta: las normas del
proyecto, los extras y lo que queda por hacer están en `CLAUDE.md`; cómo está hecho y cómo se usa, en el `README.md`.

Lo que aquí se da por «pendiente» o «para la FASE N» es de cuando se escribió. Al terminar una fase nueva se añade al final
de cada parte.

- [Parte 1: resumen de cada fase](#parte-1-resumen-de-cada-fase) (venía de `CLAUDE.md`)
- [Parte 2: detalle de cada fase](#parte-2-detalle-de-cada-fase) (venía del `README.md`)

## Parte 1: resumen de cada fase

El primer objetivo fue migrar Esmeralda completo; los tramos de historia se intercalan con los sistemas que esa parte de la
historia necesita. Las fases 1 a 26 terminaron el 2026-12-23.

### FASE 1 (Scaffolding y Arquitectura)

Inicializa el workspace, configura TypeScript estricto, Astro + Tailwind CSS en `/apps/web`, Phaser 3 en `/packages/adapters-phaser` y define todas las interfaces (Ports), entidades y modelos base en `/packages/core`.

### FASE 2 (Data Pipeline)

Inspecciona la estructura real de `C:\Users\admin\development\Cliente\pokejs\pokeemerald-expansion` y construye los scripts extractores para generar los primeros JSON reales (al menos los primeros 151 Pokémon, sus movimientos, tabla de tipos y 1 mapa inicial como Littleroot Town + Ruta 101).

### FASE 3 (Core Domain + Tests Unitarios)

Implementa `OverworldEngine`, `DamageCalculator` y `BattleEngine` en `/packages/core` con tests unitarios (Vitest) que validen las fórmulas de combate sin levantar Phaser.

### FASE 4 (Adaptador Phaser - Overworld)

Conecta Phaser al dominio. Renderiza el mapa inicial, movimiento por cuadrícula fluido, colisiones, transiciones de mapa (warps) y detección de encuentros salvajes.

### FASE 5 (Adaptador Phaser - Combate)

Implementa `BattleScene` reaccionando a los eventos de `BattleEngine` (apariciones, selección de ataques, barras de vida, texto de batalla por turnos, captura).

### FASE 6 (Integración Astro + Tailwind UI)

Envuelve el juego en la página de Astro con diseño responsivo con Tailwind, controles táctiles en pantalla para móviles, sistema de guardado en navegador y selector de equipo rápido.

### FASE 7 (Scripts y diálogos)

intérprete de los scripts de pokeemerald, diálogos, nombres, elegir chico o chica y audio. *Hecha.*

### FASE 8 (Entrenadores)

entrenadores que te ven, equipos, dinero, derrotas y música. *Hecha.*

### FASE 9 (Mundo hasta Dewford)

Petalburg, Bosque Petalia, Rustboro, Túnel Fervegal, barco de Briney y Dewford (medallas Piedra y Puño), NPC que se mueven, `setmetatile`, menús de elección, oscuridad y clima. *Hecha.*

### FASE 10 (Sistemas de apoyo)

tiendas, PC de almacenamiento, bayas (plantar, regar, recoger) y la app del PokéNav (mapa y Match Call). *Hecha.*

### FASE 11 (Movimientos de campo)

Corte, Destello, Golpe Roca, Fuerza, Surf, Vuelo, Buceo y Cascada fuera de combate, con sus obstáculos, el agua y las medallas que exige cada uno; también enseñar MT/MO, Teletransporte, Excavar, Dulce Aroma, Ovoescudo/Batido, segar hierba y los encuentros de Golpe Roca. *Hecha.*

### FASE 12 (Interfaz del jugador)

Pokédex (vistos/capturados, fichas, áreas y valoración), ficha de entrenador, sistema de frases (Easy Chat) con cartas, buzón, perfil y cuestionario, y programas de televisión. *Hecha.* Notas: escribir cartas y el buzón pasan a la FASE 15 (necesitan los objetos equipados); cada programa de televisión llega con la fase que lo produce (Evaluanombres FASE 13, Gabby y Ty FASE 16, entrevistas y club de fans FASE 18, concursos FASE 20, brotes masivos y noticias FASE 22, Torre Batalla FASE 23); los programas por mezcla de registros pasan a la FASE MULTIJUGADOR. La pesca (cañas Vieja, Buena y Súper) y la Cuerda Huida no estaban en ninguna fase y se hicieron aquí.

### FASE 13 (Historia I, hasta la 3ª medalla)

Cueva Granito (carta para Máximo), Rutas 107–110, Slateport (museo, Team Aqua, capitán Stern), Mauville (Erico, combate con Wally), Ruta 117, Verdanturf y el final del Túnel Fervegal. *Hecha.* Notas: lo que no tenía fase y se hizo aquí: bicis (Carrera y Acrobática, Camino Bici, suelo agrietado, barro, raíles), dinero/fichas/adornos en los scripts, Evaluanombres y su programa de TV, intercambios con personajes, tutor de movimientos, el anciano de Mauville, el Casino (tragaperras, ruleta y premios), los fondos de las cajas del PC con la frase de Walda, las listas con desplazamiento y el vendedor de polvo de bayas. Pasan a otras fases: guardería (`GetDaycareState`, `getdaycaregfx`…) FASE 14; revanchas (`IsTrainerRegistered`, `ShouldTryRematchBattle`) FASE 15; entrevistas del club de fans y del museo FASE 18; noticias de la TV (días de servicio del Casino, `getpokenewsactive`) FASE 22; salas ocultas del Barco Abandonado (`setdivewarp`, `dofieldeffectsparkle`) FASE 21; Salón de la Fama en el PC y Latios/Latias errantes FASE 22; `SaveGame` (vestíbulos del Frente Batalla) FASE 23; la voz del bardo FASE 25. Pasan a la FASE MULTIJUGADOR: Machaca Bayas (hasta entonces el polvo de bayas no se gana), Club de Cable, Salón Unión y el programa "Busca al jugón" del Casino (llega por mezcla de registros). Además, `getdirectiontoface` es de los Pokémon que siguen al jugador, desactivados.

### FASE 14 (Crianza y guardería)

guardería de la Ruta 117, compatibilidad, huevos (movimientos heredados, naturaleza, IV) y eclosión al caminar. Además: la pantalla de nombre del original (`naming_screen.c`); y que el título vuelva al copyright al acabar su música. También la refactorización de los textos (sección 6): sacar todo el texto del juego que hoy está escrito en las clases a los ficheros `-en.json`. *Hecha.* Notas: además se hicieron todos los menús como el original (principal, START, equipo, ficha, mochila, Pokédex, tienda, diálogo, combate, PC de Pokémon, opciones, cartel del mapa, mapa de Vuelo) y `chooseboxmon` desde el PC (`PC_MON_CHOSEN`). Pasan a la FASE 15: el efecto de ESTILO DE COMBATE y ESCENA DE COMBATE (animaciones y pregunta de cambio). Pasan a la FASE 21 (Arrecípolis): los concursos de tamaño de Seedot y Lotad (`CompareSeedotSize`/`CompareLotadSize`). Las cajas tienen sus 30 huecos como en el original (null = hueco libre en `boxes`).

### FASE 15 (Combate avanzado)

*Hecha.* combates dobles (motor y escena 2 contra 2: entrenadores dobles, parejas y gimnasio de Mossdeep), objetos equipados en combate (bayas, Restos… y dar/quitar objetos desde el equipo) y revanchas de entrenadores (peticiones por MATCH CALL y equipos de revancha). Además (no estaban en ninguna fase): los efectos de movimientos que faltan en el motor, las habilidades que faltan y las animaciones de movimientos (opción ESCENA DE COMBATE); también la opción ESTILO DE COMBATE (pregunta de cambiar de Pokémon) y escribir cartas y el buzón (de la FASE 12). Se hace por tandas: 1) motor y escena de dobles + `trainerbattle_double`; 2) objetos equipados; 3) efectos de movimientos; 4) habilidades; 5) combate con pareja y **todo lo que falte de aprender un movimiento nuevo**, en combate y fuera de él (subir de nivel, evolución, MT/MO, tutores): "¿Quiere olvidar un movimiento?" sí/no, "1, 2 y… ¡Puf!", que las MO no se puedan olvidar y la confirmación de dejar de aprenderlo; y **en especial que el menú para elegir qué movimiento olvidar sea el mismo que el del decompilado** (la ficha en modo olvidar movimiento de `pokemon_summary_screen.c`, con los datos del movimiento nuevo y de cada uno). Hoy en combate `battle.move_learn_prompt` solo avisa y el movimiento se pierde (la fase `awaiting_move_learn` existe sin usar) y fuera de combate `EvolutionService.learnMove` usa una lista simple. También en la tanda 5: en la pantalla de escribir nombre (jugador o Pokémon, `overworld/NameEntry.ts`) el cuadro rojo no queda bien situado respecto a la letra y los iconos de botones de la cabecera salen como "?". Y también en la tanda 5: sacar de `core` los nombres de `special` del decompilado que siguen escritos en el intérprete y los servicios (`HasAllHoennMons`, `ScriptGetPokedexInfo`, guardería, televisión, Wally, puertas de Petalburg…; unos 100–150), con el patrón de `RotatingNpc`/`TrendyPhrase`: acción genérica en `core` y tabla `specials` en `GameConfig` (pipeline), más un test que compruebe que todo `special` de los scripts exportados tiene acción o está en una lista de ignorados. Regla desde ya: los `special` nuevos de cualquier fase se escriben con ese patrón; 6) revanchas; 7) cartas y buzón; 8) opciones de combate y animaciones. **Tanda 5 hecha:** `special` fuera de `core` (`SpecialAction` + `GameConfig.specials.actions`, tabla de Esmeralda en `data-pipeline/src/extractors/emeraldSpecials.ts`, test `specialsCoverage.test.ts` con los pendientes por fase), aprender movimientos con el flujo común (`MoveLearnFlow`) y la ficha en modo olvidar, combate con pareja (motor, escena, `multi_2_vs_*`, `ChooseHalfPartyForBattle`, `battle_partners.json`; el mapa del Centro Espacial es de la FASE 21) y la pantalla de nombre. Hecho de paso (no estaba en ninguna fase): los iconos de botones (`{A_BUTTON}`…) en todos los textos (`GbaText`), la columna del retrato en las páginas de la ficha y el cuadro EFFECT solo al mirar un movimiento. `P_ASK_MOVE_CONFIRMATION` está a `FALSE` en expansion: no se pregunta "¿Dejar de aprenderlo?" (se lee de la config). **Tanda 6 hecha:** revanchas (`Rematch.ts`, `GameConfig.rematch`: contador de pasos con 5 medallas, 31 % al entrar en el mapa, `trainerbattle_rematch` con el siguiente equipo, los `special` `trainer.*`) y las llamadas del MATCH CALL que piden revancha (en la misma ruta o desde otra) también al llamar desde el POKéNAV. Pasan a otras fases: las revanchas de los líderes (`UpdateGymLeaderRematch`, tras terminar el juego) a la FASE 22; el recuadro propio de las llamadas (con el icono del POKéNAV) a la FASE 25. **Tanda 7 hecha:** cartas (escribirlas al darlas, CARTA > LEER / QUITAR en el equipo, BUZÓN del PC con LEER / A LA MOCHILA / DAR, la pantalla de leer cartas con su fondo, firma e icono; `MailService`, `GameConfig.mail`, `mail.json`). Las cartas que llegan de otros jugadores (intercambios, la guardería con cartas ajenas) son de la FASE MULTIJUGADOR. **Tanda 8 hecha (FASE 15 terminada):** ESCENA DE COMBATE con animaciones aproximadas por movimiento (desde la FASE 26, tanda 15, las del original), ESTILO DE COMBATE CAMBIO (fase `awaiting_shift`) y Plegaria Vital eligiendo al debilitado. Los objetos equipados que dependen de mecánicas que aún no hay (confusión completa, pantallas y Refleluz, rocas de clima, Globo Helio, Tarjeta Roja, Botón Escape, Hierba Mental/Única, Banda Atadura, Gafas Protectoras, Parasol Multiusos, Botas Gruesas…) se hacen con los efectos de movimientos y las habilidades (tandas 3 y 4). El uso de objetos por la IA de los entrenadores (pociones de `trainers.party`) no estaba en ninguna fase: va con la IA en la tanda 4. Tandas 3 y 3b hechas: todos los `effect.kind` de `moves.json` tienen su efecto. Cambios a mitad de turno con la fase `awaiting_switch` y `BattleState.pending` (el turno sigue en `submitReplacement`). Datos de campo entre turnos en `BattleState.field` (Deseo, Premonición, campos, salas, Día de Pago, `original:<lado>:<uid>` de Transformación/Mimético); estados del combatiente en `ActiveBattler.vol` (`ability` y `stat:*` para lo que cambia la habilidad o las estadísticas: la tanda 4 debe leer la habilidad con `MoveExecutor.abilityOf`). Plegaria Vital deja elegir al debilitado (tanda 8). Tanda 4 hecha: habilidades en `Abilities.ts` (recuadro `battle.ability_popup`), la IA de entrenadores usa objetos (`BattleAi.itemChoice`, cuenta en `field` `trainerItemCount:<slot>:<id>`) y elige sustituto por tipos; los objetos que dependían de habilidades ya funcionan. Las habilidades que cambian de forma quedan para la FASE 24.

### FASE 16 (Historia II, hasta la 5ª medalla)

Rutas 111–114, desierto, Senda Ígnea, Fallarbor, Cascada Meteoro, Monte Cenizo y Team Magma, Camino Abrupto, Lavacalda (Candela) y Petalburg (Norman, Surf). Por tandas: 1) los mapas exportados (hecho: 38 mapas nuevos en `INITIAL_SCOPE`; sin las Carpas Batalla —FASE 23— ni la Cueva de Máximo, el Paso del Desierto y las Ruinas del Desierto —FASE 22—) y los `special` sueltos (`IsSelectedMonEgg`, `ShakeCamera`, `ShouldTryGetTrainerScript`); 2) desierto (Gafas Aislantes, tormenta de arena), Ruta 113 (ceniza, Saco Hollín, Taller de Cristal) y las aguas termales de Lavacalda; 3) el teleférico (`CableCar`, `CableCarWarp`) y la historia del Monte Cenizo y la Cascada Meteoro; 4) el Recordador de Movimientos de Fallarbor (`Special_HasMoveToRelearn`, `TeachMoveRelearnerMove`, con la ficha en modo recordar); 5) la Torre Espejismo (fósiles y derrumbe) y los gimnasios de Lavacalda (Candela) y Petalburg (Norman y Surf), la familia Winstrate y las partidas de prueba; 6) Gabby y Ty (entrevistas de la televisión). Los `special` que faltan están en `data-pipeline/test/specialsCoverage.test.ts` por tanda. **Hecho (2026-12-15):** tandas 1–6 en lo que toca a los `special` y comandos (ya no queda ninguno pendiente de la FASE 16): ceniza y Saco Hollín, teleférico (la escena completa llegó en la tanda 3), Recordador de Movimientos (con la lista del motor), Torre Espejismo (aparece al azar, temblores y derrumbe), Gabby y Ty (entrevistas), `trainerbattle_lavaridge`, `giveegg`, `fadenewbgm`. El programa de Gabby y Ty ya se emite. Partidas: `16-fallarbor`, `16b-lavaridge`, `16c-gym-flannery`, `16d-gym-norman`. Los entrenadores enterrados de Lavacalda ya salen de la arena. También el fósil que cae y el jugador que baja con la Torre Espejismo. **Probado en el navegador (2026-12-15):** gimnasio de Lavacalda (enterrados), Torre Espejismo y su derrumbe, huevo de Wynaut, programa de Gabby y Ty, teleférico completo (fondos, cable, jugador, excursionista y ceniza), ceniza de la Ruta 113 con el Saco Hollín, Recordador de Movimientos (con su pantalla del original) y combate con Norman (medalla, MT y Surf).

### FASE 17 (Bases secretas)

Poder Secreto (Ruta 111), crear la base, decorarla con muebles y adornos (y las tiendas de decoración), y bases de otros entrenadores. Por tandas: 1) datos; 2) Poder Secreto y la base (crear, entrar, PC, mudarse); 3) decorar (menú de `decoration.c`, colocar, guardar y tirar, en la base y en la habitación); 4) usar los adornos (cojines, TV, escudos, pósteres, adorno de arena, globos, puerta rompible, bola de barro, alfombras…); 5) tiendas de adornos (Slateport; las de Fortree y Lilycove llegan con la FASE 18). Las bases de otros entrenadores, sus combates, el REGISTRO y el programa de TV de las bases son de la FASE MULTIJUGADOR. *Hecha (2026-12-16):* tandas 1–5, probadas en el navegador con las partidas `17-route111-secret-power`, `17b-secret-base` y `08-slateport` (puestos de muñecos). Las tiendas de adornos de Fortree, Lilycove y la floristería de la Ruta 104 funcionan con lo mismo cuando se exporten sus mapas (FASE 18).

### FASE 18 (Historia III, hasta la 6ª medalla)

Rutas 118–121, Instituto Meteorológico, Vuelo, Fortree (Alana), Monte Pírico, Lilycove y Guarida Aqua. Por tandas (se hacen de una en una, con el visto bueno del usuario entre tandas): 1) mapas y datos; 2) Rutas 118–120 e Instituto Meteorológico (Castform, tiempo de la Ruta 119, Kecleon y Detector Devon, Losa Ardiente, rival); 3) Fortree y el gimnasio de Alana (puertas giratorias); 4) Ruta 121 y Monte Pírico (orbes, Magma y Aqua); 5) Lilycove (grandes almacenes con ascensor, azotea y lotería, Olvida-movimientos, club de fans y sus entrevistas de TV, museo, motel, dama de Lilycove de preguntas y favores); 6) Guarida Aqua; 7) partidas de prueba. **Hecho (2026-12-16):** tanda 1 (64 mapas, `special` pendientes por tanda en `specialsCoverage.test.ts`, comando `random`, partida `18-route118`); tanda 2 (ciclos de tiempo de las Rutas 119/123, `partyHasType`, música partida de la Ruta 118); tanda 3 (puertas giratorias del gimnasio de Fortree); tanda 4 y 6 sin código nuevo; tanda 5 (Olvida-movimientos, ascensor, lotería, `bufferstdstring`, club de fans); tanda 7 (partidas `18b-fortree`, `18c-gym-winona`, `18d-lilycove`). Después, las entrevistas de TV, la dama de Lilycove (preguntas y favores) y, igual que el original, el ascensor, el ordenador de la lotería y la pérdida de fans. *Hecha (2026-12-16)*, salvo probarla en el navegador (el servidor de desarrollo estaba parado).

### FASE 19 (Zona Safari)

Safari Balls, cebo y rocas, pasos limitados y sus zonas (entrada en la Ruta 121). En Esmeralda el combate safari es BALL / POKéCUBO / ACERCARSE / HUIR. Por tandas: 1) mapas y entrada (30 bolas, 500 pasos, RETIRARSE y la ventana de bolas en el menú START); 2) combate safari; 3) comederos de Pokécubos; 4) partidas y pruebas. *Hecha (2026-12-17)*, probada en el navegador: entrar, menú START y RETIRARSE; combate safari (BALL / POKéCUBO / ACERCARSE / HUIR con los factores de captura y huida del original, el recuadro de Safari Balls, el salvaje que observa o huye, quedarse sin bolas a mitad de combate o tras capturar, `setwarp`); comederos de Pokécubos (`GetPokeblockFeederInFront`, 100 pasos, naturaleza del salvaje cerca de uno con el fallo de distancia del original). Partidas `19-safari-entrance` y `19b-safari-zone`. Después (2026-12-17), el Estuche de Pokécubos (`pokeblock.c`: lista, sabores, suavidad, SELECT para ordenar, TIRAR; desde la MOCHILA, en el combate safari con la animación de lanzarlo y en el comedero) y `waitbuttonpress` en el intérprete. USAR desde el estuche en el campo (darle el Pokécubo a un Pokémon) llega con las condiciones (FASE 20).

### FASE 20 (Concursos)

Pokéblocks y licuadora de bayas, condiciones (Carisma, Belleza, Dulzura, Ingenio, Dureza), concursos de Lilycove en todos los rangos y las condiciones y cintas del PokéNav. Incluye la vista de concurso de la pantalla del Recordador de Movimientos (izquierda/derecha, CONTEST MOVES con los corazones; necesita los datos de concurso de los movimientos). *Hecha (2026-12-20)*: licuadora, Pokécubos y condiciones, motor e IA de concursos, inscripción y salas, escena del concurso y resultados como el original, cuadros (salón, museo y artista, con los filtros de `image_processing_effects.c`), dama de Lilycove de concursos, entrevista y programa de Bravo Trainer, CONTEST MOVES en la ficha y en el Recordador. Partidas `20-contest-lobby` y `20b-contest-reception`. Los programas de TV de concursos que faltan (Contest Live Updates, Spot the Cuties, 3 Cheers for Pokéblocks) se hacen con las noticias de la FASE 22.

### FASE 21 (Historia IV, hasta la 8ª medalla)

Mossdeep (Vito y Leti, combate doble), Centro Espacial, Buceo, Cueva Abisal, Arrecípolis, Groudon y Kyogre, Pilar Celeste y Rayquaza, Cascada y Plubio. Incluye las mecánicas de casilla de esos mapas: corrientes marinas y agua rápida (Rutas 132–134), hielo resbaladizo (gimnasio de Arrecípolis) y el fondo marino (algas y casillas sin salida a la superficie). Incluye los concursos de tamaño de Seedot y Lotad de Arrecípolis (`CompareSeedotSize`/`CompareLotadSize`). Por tandas (seguidas, con push al final de cada una): 1) mapas y datos; 2) Mossdeep (gimnasio de Vito y Leti, Centro Espacial, casa de Máximo, Cueva Cardumen); 3) Buceo, fondo marino y Cueva Submarina (Kyogre); 4) crisis de Arrecípolis, Cueva Abisal, Pilar Celeste y Rayquaza; 5) Arrecípolis después (gimnasio de Plubio, Cascada, Seedot y Lotad); 6) Rutas 129–134 y Pacifidlog (corrientes); 7) partidas de prueba, navegador y documentación. **Hecho:** tanda 1 (85 mapas, `special` pendientes por tanda en `specialsCoverage.test.ts`, partidas `21-route124` y `21b-mossdeep`); el entrenador del e-Reader (casa de los eventos misteriosos) va a la FASE MULTIJUGADOR; tanda 2 (puzle giratorio de `rotating_tile_puzzle.c`, baldosas de teletransporte que conservan los objetos, `setmaplayoutindex` con los layouts alternativos exportados —arregla también el laboratorio de Birch con la mesa y la Ruta 111 sin la Torre Espejismo—, mareas de la Cueva Cardumen, `GetWeekCount`, `SetCB2WhiteOut`, `GetPokeblockNameByMonNature`; partidas `21c-gym-tate-liza` y `21d-route125-shoal-cave`); tanda 3 (destino fijo de Buceo `setdivewarp`, encuentros bajo el agua en las algas, efecto de los orbes, destello, fundidos con velocidad y a blanco, `fadeoutbgm`/`fadeinbgm`; arreglados de paso los encuentros en la arena profunda del desierto y `setescapewarp` con tres argumentos; partidas `21e-route128-dive` y `21f-seafloor-cavern-kyogre`); tanda 4 (objeto de la cámara, pasos en diagonal, deslizarse y mirada bloqueada, combate legendario con su música, la escena de Rayquaza de `rayquaza_scene.c` entera con su extractor; partidas `21g-sootopolis-legends`, `21h-sky-pillar-top` y `21i-sootopolis-rayquaza`); tanda 5 (hielo fino del gimnasio de Plubio, `SetSootopolisGymCrackedIceMetatiles`, récords de tamaño de Seedot y Lotad de `pokemon_size_record.c`; arreglado que el jugador siguiera invisible tras caer por un agujero; partida `21j-gym-juan`); tanda 6 (movimientos forzados de `field_player_avatar.c`: corrientes, hielo, flechas y deslizarse; troncos de Pacifidlog y, de la FASE 18, los puentes de Fortree; regalo semanal de Pacifidlog, número de la isla Espejismo y `SetShoalItemFlag` cada día; partidas `21k-route132-currents` y `21l-pacifidlog`); tanda 7 (pruebas en el navegador, todos los `enum` de `include/constants` en los scripts y aviso de constantes sin resolver; partidas `21m-shoal-cave-ice`, `21n-sootopolis-seedot-house` y `21o-fortree-bridge`). *Hecha (2026-12-20).* Después (2026-12-21): el Casino de Mossdeep (MossdeepCity_GameCorner_1F/B1F, puerta en 36,24) con los carteles de récords de Pokémon Salto y Dodrio Bayas (`specials.recordBoards`, a 0 mientras no haya minijuegos) y el anciano que, sin adaptador inalámbrico, lo dice; jugar a los minijuegos es de la FASE MULTIJUGADOR. Partida `21p-mossdeep-game-corner`. Arreglado de paso que desde la tanda 7 los `multichoice` no tenían menú (los `enum` de `include/constants` se resolvían también fuera de las comparaciones y el `MULTI_*` pasaba a número; ahora solo en `goto_if_*`, `compare`, `case` y `setvar`, con un test que lo vigila). Lo pendiente está apuntado en las FASES 22, 26 y MULTIJUGADOR.

### FASE 22 (Historia V, Liga y post-game)

*Hecha (2026-12-22).* Rutas marítimas restantes, Calle Victoria, Liga Pokémon, Salón de la Fama y créditos, y el contenido posterior (legendarios, zonas que se abren al terminar). Por tandas (empezada el 2026-12-22, con push al final de cada una): 1) mapas (Calle Victoria, Ever Grande y la Liga, Cámara Sellada y las cuevas de los Regi, cuevas Terra y Marina, Cueva de Máximo, Pasadizo del Desierto, cuevas Alterada y Artesana, S.S. Tidal, Colina Entrenador y los puzles 2–8 de la Casa Trampa; las islas de evento —Isla Sur, Isla Ombligo, Isla Lejana e Isla Origen— van con los billetes del Regalo Misterioso, FASE MULTIJUGADOR); 2) la Liga (salas del Alto Mando, campeón, Salón de la Fama, créditos y `GameClear`); 3) los Regi y el braille (escritura braille, puzles de `braille_puzzles.c`, `StartRegiBattle`); 4) el resto del post-game (Latios/Latias errantes, tiempo anormal y cuevas Terra/Marina, Máximo en las Cataratas Meteoro, S.S. Tidal, diploma, revanchas de los líderes, lotería, Casa Trampa y Colina Entrenador); 5) el clima con los gráficos del original; 6) las noticias de la TV (brotes masivos, lotería, días de servicio del Casino y los programas de concursos); 7) partidas, navegador y documentación. **Tanda 1 hecha (2026-12-22):** 55 mapas nuevos (los `special` que traen, pendientes por tanda en `specialsCoverage.test.ts`), las fuentes `narrower` del original (`FONT_NARROWER`, `_SMALL_`, `_SHORT_`) y `fontToFit` (GetFontIdToFit) en el cartel del nombre del mapa, que cortaba "EVER GRANDE CITY"; partida `22-ever-grande`. **Tanda 2 hecha (2026-12-22):** hecho el fin del juego (`GameClear`: curar, `FLAG_SYS_GAME_CLEAR`, tiempo del primer Salón, cinta de campeón, el equipo al Salón de la Fama —`PlayerData.hallOfFame`, los 30 últimos— y continuar en el cuarto del jugador), el club de fans al terminar (`UpdateTrainerFanClubGameClear`) y al ganar fans (`Script_TryGainNewFanFromCounter`), la máquina de grabar del Salón (`field.ballMachines` sustituye a `healMachine`: las bolas y los cinco monitores de `FldEff_HallOfFameRecord`) y la pantalla del Salón de la Fama de `hall_of_fame.c` (guarda en la ranura de la partida, los Pokémon uno a uno, confeti, el jugador y sus datos; extractor `hallOfFame`); tras ella se vuelve al título (`softReset`). Las salas del Alto Mando ya funcionan (entrada automática, guardias y combate); partidas `22b-pokemon-league` y `22c-hall-of-fame`. Los créditos de `credits.c` (extractor `credits`, `CreditsScreen.ts`): las cinco escenas en bici con el rival y el paisaje de `intro_credits_graphics.c` (mar por la mañana y al atardecer, bosque, ciudad de noche, con los colores que alternan), las 57 páginas que se encienden (textos `credits.*` en `strings-en.json`), las cuatro tandas de Pokémon capturados (DeterminePokemonToShow, con el inicial al final), "THE END", B acelera si ya se había terminado, y `GbaText` con `letterSpacing`. Y el Salón de la Fama del PC (`AccessHallOfFamePC`, CB2_DoHallOfFamePC): el efecto de encender la pantalla (ComputerScreenOpenEffect/CloseEffect), la barra de arriba, los equipos del más reciente al más antiguo y, al salir, otra vez el menú del PC (`specials.continueAt`, el gFieldCallback del original); partida `22d-hall-of-fame-pc`. **Tanda 3 hecha y probada en el navegador (2026-12-22):** los textos `.braille` se exportan con sus códigos (AsmFile::ReadBraille, con el indicador de número), `braillemessage`/`braillemsgbox`/`closebraillemessage` con la ventana de ScrCmd_braillemessage y la fuente `braille.png`; los puzles de movimiento de campo (`field.fieldMovePuzzles`, leídos de `braille_puzzles.c`: Excavar en la Cámara Sellada, Golpe Roca en las Ruinas del Desierto, Destello en la Tumba Antigua), la vuelta de Regice (`field.lapPuzzles`, `LapPuzzle.ts`, en cada paso y con `ShouldDoBrailleRegicePuzzle`), `CheckRelicanthWailord` (`specials.partyOrder`), los temblores de la sala interior (`cameraShakes` con `sound`) y `StartRegiBattle` con `MUS_VS_REGI` (`specials.battleMusic`); partidas `22e`–`22i`. Arreglados al probar: `waitbuttonpress` sin cuadro de texto (tras `braillemessage`) espera A o B sin flecha, y el pipeline exporta las etiquetas que solo lanza el motor (la apertura de Regice, la llegada del S.S. Tidal, los `continueAt`). **Tanda 4 (en curso, 2026-12-22):** el S.S. Tidal: el menú de destinos del puerto (CreateLilycoveSSTidalMultichoice: opciones con condición de objeto y de variable, valor propio y flag al mostrarse —`MenuOptionConfig.item`/`whenVar`/`value`/`setFlag`, cursor en la última—), el viaje (`cruise`: SetSSTidalFlag/ResetSSTidalFlag y los pasos de CountSSTidalStep hasta el script de llegada) y el ojo de buey (LookThroughPorthole: el jugador invisible por las corrientes de su tramo con el barco en pantalla, una casilla cada 8 fotogramas; A para volver; probado en el navegador con la partida `22k-ss-tidal`; de paso se respetan `FLAG_HIDE_MAP_NAME_POPUP` y `FLAG_DONT_TRANSITION_MUSIC` al entrar en un mapa —`field.hideMapNameFlag`/`dontTransitionMusicFlag`—, que no se miraban en ningún sitio) y el diploma de la Pokédex (`Special_ShowDiploma`, `DiplomaScreen.ts`: el de Hoenn o el nacional según HasAllMons —`PokedexSummary.nationalComplete`—; partida `22j-diploma`, probado en el navegador; el texto con sus colores y posiciones de `rawText`) y los errantes (`roamer.c`: InitRoamer, `RoamerService`, `Roamer.ts`; se mueven al cambiar de mapa —a una vecina por conexión, a otro juego por warp o al cargar—, salen 1/4 de los encuentros de su ruta, en combate huyen salvo atrapados —`roamer` en el motor de combate— y conservan PS y estado; `PlayerData.roamers`) y su ruta en el mapa de zonas de la Pokédex (pokedex_area_screen.c); probados en el navegador (Latios en la Ruta 117: sale, huye, conserva sus PS y cambia de ruta). El tiempo anormal (`abnormalWeather`: CreateAbnormalWeatherEvent, GetAbnormalWeatherMapNameAndType y AbnormalWeatherHasExpired a los 1000 pasos, leídos de field_specials.c y weather.h); probado con `22l-weather-institute` y `22m-route114-terra` (el científico, la sequía y la entrada a la Cueva Terra). Las revanchas de los líderes (gym_leader_rematch.c: `rematch.gymLeaders`, `updateGymLeaderRematch`, cada 60 combates salvajes o 20 de entrenador tras terminar el juego, con Erico solo tras la Nueva Malvalona); probado con `22n-roxanne-rematch` (el combate doble de revancha de Petra). La Casa Trampa no necesitó código (el suelo resbaladizo ya era como el hielo; las baldosas de giro no las usa ningún mapa de Esmeralda); partida `22o-trick-house-8`. La Colina Entrenador (trainer_hill.c): el pipeline lee trainer_hill.h (`lib/trainerHill.ts`: modos, pisos, entrenadores con sus frases de Easy Chat y sus Pokémon de Torre Batalla, las clases de instalación de battle_tower.c y trainer_class_lookups.h), genera los pisos como variantes de layout `HILL_<MODO>` con sus entrenadores (`MapLayoutVariant.events`), exporta `trainer_hill.json` (fichas, premios, el marco del tablón) y expande las macros de `asm/macros/trainer_hill.inc`; en `core`, `TrainerHillService` (CallTrainerHillFunction, el reloj con el tiempo de juego, el premio de GetPrizeItemId, las frases de FrontierSpeechToString), `facilitytrainerbattle` (combate de instalación: sin experiencia, dinero ni desmayo al perder), `frontier_get` (FRONTIER_DATA_BATTLE_OUTCOME) y el tablón de tiempos (`TrainerHillRecordsScreen`); y `SaveGame` desde los scripts (estaba en la FASE 23), con el diálogo de GUARDAR. Arreglados de paso: las macros sin parámetros perdían su primera línea, las ON_FRAME leían las `VAR_TEMP_*` del jugador y no las del mapa (se repetían en cada paso), un `warp` en medio de un script dejaba los temporales del mapa viejo y, tras él, no se miraban los ON_FRAME del mapa nuevo (al salir del ascensor de la Colina); las MT de los premios de la Colina se exportan (`scopeItems`). Probado con `22p-trainer-hill`, `22q-trainer-hill-1f` y `22r-trainer-hill-roof` (recepción, guardar, modos, el piso, ganar, la frase de después, perder y volver a la entrada, el dueño, el premio y el récord, el ascensor y el tablón de tiempos). Pasa a la FASE 23: rendirse con HUIR en los combates de instalación (BattleScript_AskIfWantsToForfeitMatch), con los del Frente Batalla. **Tanda 4 terminada.** **Tanda 5 hecha (2026-12-22):** el clima con los gráficos y la lógica de field_weather_effect.c (extractor `weather`, `weather.json`; `WeatherLayer` reescrita a 60 fotogramas por segundo): la lluvia con sus 24 gotas (posiciones con ISO_RANDOMIZE2, caída y salpicaduras ancladas al mapa), la tormenta y el aguacero con sus ciclos de relámpagos y los truenos (`se_thunder`/`se_thunder2`), la nieve, la niebla horizontal y la diagonal, la ceniza, la arena con sus remolinos, las burbujas, las nubes de la Ruta 120, la sombra, la sequía con sus seis tablas y el tiempo anormal de Arrecípolis, que alterna aguacero y sequía cada 600 fotogramas (era pendiente de la FASE 26). Las tablas de color de la paleta (sDarkenedContrastColorMaps, sDroughtWeatherColors) se dibujan como ajuste lineal por canal (una capa de multiplicar y otra de sumar) y la mezcla de los sprites (BLDALPHA) con dos capas, exacta. Probado en el navegador. Queda para la FASE 25: el sonido de la lluvia (SetRainStrengthFromSoundEffect: SE_RAIN, SE_THUNDERSTORM, SE_DOWNPOUR en bucle); para la FASE 26: las tablas de color exactas con un shader (hoy el ajuste lineal se desvía hasta 6/31 en la sequía) y el fundido de pantalla con el clima (FadeInScreenWithWeather). **Tanda 6 (en curso, 2026-12-22):** hechas las noticias Pokémon y los brotes masivos (`TvNews.ts`, `GameConfig.tv.pokeNews`/`outbreaks`): tras cada combate salvaje, una vez terminado el juego, 1/100 de una noticia nueva y 1/200 del programa de un brote (TryPutPokemonTodayOnAir); el avance diario de las dos y del brote; DoPokeNews en la tele (aviso, en su día y al acabar), la tele encendida si hay noticias; `getpokenewsactive`; sus efectos (las rebajas a mitad de precio con el gurú de Slateport, el día de servicio de las tragaperras); el programa del brote, que al verlo empieza el brote (mass_outbreak.c), y su encuentro en la hierba de esa ruta con sus movimientos. Probado con `22s-outbreak` y `22t-pokenews`. El reportaje del ganador de la lotería (`TryPutLotteryWinnerReportOnAir`) se guarda inactivo, como en el original. **Tanda 6 hecha.** Revisado tv.c: los demás programas no salen en antena jugando solo; pasan a la FASE MULTIJUGADOR: Contest Live Updates (solo tras ganar un concurso en línea), 3 Cheers for Pokéblocks (solo con la licuadora en línea) y los que nacen inactivos hasta la mezcla de registros (la lotería, Spot the Cuties, Pokémon Today de capturas y fallos, Smart Shopper, el pescador, World of Masters, el rival del día, Trend Watcher, Treasure Investigators, Find That Gamer, Breaking News, Secret Base Visit, Battle Seminar, Safari Fan Club, Trainer Fan Club, Number One, Secret Base Secrets). **Tanda 7 hecha (FASE 22 terminada, 2026-12-22):** probados también en el navegador Máximo en la Cueva de Máximo (`22u-meteor-falls-steven`) y la ceniza del teleférico con el clima nuevo (`22v-cable-car`). Pruebas en el navegador del 2026-12-21: la intro de RHH, el tinte por hora, las sombras, la ficha (mote, Recordador y teclado en minúsculas) y el aviso del Repelente funcionan; de paso se arregló `compare` + `goto_if_*` de un solo argumento (la forma antigua de los scripts de sprays y de `EventScript_FoundItem`/`ObtainedItem`/`FoundTMHM`), que el motor no entendía y dejaba el aviso del Repelente colgado. También probados la derrota de la Gen 4+, el combate con Plubio, Cascada y el sprite de bucear; arreglados de paso: el cursor de los movimientos en combate (se dibujaba con la paleta 1 y tenía fondo oscuro; MoveSelectionCreateCursorAt usa la 0), el resumen del equipo al empezar los combates de entrenador (ahora la barra y las bolas del original, que entran y salen como en `battle_interface.c`, para los dos lados), el sprite bajo el agua (el jugador sobre el Pokémon y su balanceo, sin sombras), el texto sobre negro tras perder que no avanzaba y el compañero de `multi_2_vs_*` (`PARTNER_STEVEN` llegaba como número y el combate del Centro Espacial no empezaba nunca). Probados también (2026-12-22): el combate doble del Centro Espacial con Máximo (Metang de compañero, la escena de después y el regalo), la casa de Máximo (MO Buceo y Beldum), la Cueva Abisal con Plubio (la pregunta del Pilar Celeste) y los encuentros en las algas; partidas `21q`-`21w`. Huecos de fases anteriores (revisión del 2026-12-20): *hechos el 2026-12-21* la Ruta 115 (FASE 13/16; su entrada a la Cueva Terra sigue pendiente, abajo) y la Guarida Magma de la FASE 18 (las siete salas, la entrada que se abre con el Emblema Magma y la escena de Maxie y Groudon); partidas `04e-route115`, `18e-jagged-pass-hideout` y `18f-magma-hideout-4f`. Pendiente de la FASE 21: la Cámara Sellada (Underwater_SealedChamber, los Regi) con la Cueva Isla, las Ruinas del Desierto y la Tumba Antigua, las cuevas Terra y Marina, la Cueva de Máximo de las Cataratas Meteoro, el Pasadizo del Desierto y la Colina Entrenador, y las baldosas de giro (MB_SPIN_*) y el suelo resbaladizo de la Casa Trampa (ningún mapa exportado los usa todavía). Los programas de TV de concursos de la FASE 20 (Contest Live Updates, Spot the Cuties y 3 Cheers for Pokéblocks) pasan a la FASE MULTIJUGADOR: solo salen en antena con otros jugadores o por la mezcla de registros.

### FASE 23 (Frente Batalla)

*Hecha (2026-12-23).* Carpas Batalla de Slateport, Verdanturf y Fallarbor, y las instalaciones, reglas y puntos de batalla del Frente Batalla. Por tandas (empezada el 2026-12-22, con push al final de cada una): 1) mapas y datos (los entrenadores y Pokémon del Frente y de las Carpas, `special` pendientes por tanda); 2) lo común (frontier_util: CallFrontierUtilFunc, los modos de nivel 50 y abierto, los Puntos de Batalla, rachas y récords, elegir equipo, los entrenadores al azar y sus equipos, los Ases del Frente); 3) la Torre Batalla (individual, doble y múltiple con compañero de la consola; el múltiple por cable es de la FASE MULTIJUGADOR); 4) el Palacio Batalla y la Carpa de Verdanturf (los Pokémon eligen solos según su naturaleza); 5) la Arena Batalla y la Carpa de Fallarbor (tres turnos y el juicio de mente, técnica y cuerpo); 6) la Fábrica Batalla y la Carpa de Slateport (alquiler e intercambio, con sus pantallas); 7) el Domo Batalla (el torneo y su cuadro); 8) la Pirámide Batalla (pisos al azar, oscuridad y su mochila); 9) el Pike Batalla (las salas); 10) el resto (servicio de canje de PB, tutores de movimientos, Salón de Clasificación, la casa de Scott, el Pase del Frente, los salones, rendirse con HUIR en los combates de instalación) y las pruebas, partidas y documentación. **Tanda 1 hecha (2026-12-22):** 56 mapas (`INITIAL_SCOPE`), `frontier.json` (extractor `trainers`: lector `lib/frontier.ts` de battle_frontier_trainers.h, battle_frontier_mons.h, battle_frontier_trainer_mons.h y battle_tent.h; fichas con `facilityKit`, compartido con la Colina), los gráficos de sus entrenadores, las macros de asm/macros/battle_frontier y battle_tent.inc expandidas (setvar VAR_0x8004 + special Call…Func) y los `special` pendientes por tanda en `specialsCoverage.test.ts` (los de la Torre múltiple por cable, en MULTIJUGADOR). `CallFrontierUtilFunc` (`frontier.util`) solo hace de momento GET_DATA de FRONTIER_DATA_BATTLE_OUTCOME (la Colina; el resto, tanda 2). Partida `23-battle-frontier`. Comandos que aún no entiende el motor (para sus tandas): `createvobject`/`turnvobject`, `messageautoscroll`, `messageinstant`, `setitemandprice`, `textcolor`, `erasebox`, `dofacilitytrainerbattle`, `bufferitemnameplural`, `checkitemtype`, `showitemdescription`, `putitemaway`, `warpspinenter`. **Tanda 2 hecha (2026-12-22):** lo común (`Frontier.ts`, `FrontierService`, `GameConfig.frontier`: instalaciones, modos, estados del reto, topes, tamaños de equipo, flags de los símbolos, sBattlePointAwards y gFrontierBrainInfo con sus frases en `strings-en.json`; `PlayerData.frontier`): CallFrontierUtilFunc (estado del reto, GET/SET_DATA, el orden y el equipo elegido —que sustituye al equipo durante el reto y vuelve a él—, reinicio, estado e identidad del Ás, PB, símbolos, rachas y récords, elegibilidad con `species.frontierBanned`, objetos devueltos; la grabación de combates, el programa del Frente y el entrenador del e-Reader no se dan jugando solo), los PB (dar, quitar, consultar y su ventana), elegir equipo con las reglas del Frente (quién entra, cuántos, sin especies ni objetos repetidos; el mismo menú de los combates con pareja) y la cámara desplazada de las salas. Quedan para la instalación que los usa: la ventana de resultados (RESULTS_WINDOW), el nombre del rival (BUFFER_TRAINER_NAME), el gráfico del Ás (SET_BRAIN_OBJECT) y deshacer Esquema (RESET_SKETCH_MOVES). Pendiente de la FASE 22: rendirse con HUIR en los combates de instalación (BattleScript_AskIfWantsToForfeitMatch, también en la Colina Entrenador); `frontier_get` solo da FRONTIER_DATA_BATTLE_OUTCOME y `facilitytrainerbattle` solo la Colina (falta la Pirámide Batalla); `SaveGame` desde los scripts ya está hecho. **Tanda 3 (en curso, 2026-12-23):** la Torre Batalla individual y doble (`BattleTowerService`: CallBattleTowerFunc —INIT, GET/SET_DATA, el rival de cada combate con GetRandomScaledFrontierTrainerId sin repetir y su gráfico en VAR_OBJ_GFX_ID_0, SET_BATTLE_WON, la cinta de más de 55, SAVE como SaveGameFrontier con el equipo entero y en el warp dinámico, la presentación del rival en gStringVar4, LOAD_LINK_OPPONENTS sin cable, SET_INTERVIEW_DATA—; `dofacilitytrainerbattle` con FillTrainerParty y CreateFacilityMon —sin especies ni objetos repetidos, los de nivel alto solo en abierto, IV fijos por entrenador, sin dinero—; `BufferBattleTowerElevatorFloors`, `TryHideBattleTowerReporter`; LoadPlayerParty devuelve el equipo entero del Frente). Probado en el navegador con `23b-battle-tower`: recepción, elegir equipo, guardar, ascensor, combates, curar, menú de seguir, retirarse y el final en el vestíbulo. Arreglados de paso: las tablas map_script_2 con una constante de valor no se cumplían nunca (321 entradas: la escena de Scott del S.S. Tidal, entre otras) ni las que comparan con otra variable (`valueVar`); los alias de vars.h se exportan con la variable de verdad; `set_invisible` en un script silencioso no ocultaba el objeto; 18 entrenadores del Frente sin Pokémon (macros con parámetros); el campo no volvía desde negro tras elegir equipo, y las ranuras con descripción (CAPAZ, PRIMERO…) ya no dibujan el marco de PS. Test `exportedTables.test.ts`. **Tanda 3 hecha (2026-12-23):** además, los múltiples con compañero de la consola (LoadMultiPartnerCandidatesData: seis candidatos de clases distintas con dos Pokémon y su aspecto; ShowPartnerCandidateMessage con los textos de cada clase —`frontier.partnerTexts`—; al aceptar, los catorce rivales; SetMultiPartnerGfx; el combate dos contra dos con el compañero de FillPartnerParty), el Ás (SET_BRAIN_OBJECT, CreateFrontierBrainPokemon con sFrontierBrainsMons en `frontier.json` y GetFronterBrainSymbol; su frase al perder; los sprites de los siete Ases), BUFFER_TRAINER_NAME, la ventana de resultados de las siete instalaciones (ShowFacilityResultsWindow, `FrontierResults.ts`) y la entrevista del reportero con su programa de TV (InterviewAfter_BravoTrainerBattleTowerProfile y DoTVShowBravoTrainerBattleTower). Probado en el navegador: múltiples (candidatos, aceptar, combate 2 contra 2, curar), Anabel con `23c-battle-tower-anabel` (equipo de plata, símbolo, 15 PB) y la entrevista. Arreglados de paso: el jugador seguía invisible tras un warp (InitPlayerAvatar lo crea visible), un warp con coordenadas sobre una puerta no salía de ella (FieldCB_DefaultWarpExit) y un warp al mismo mapa no refrescaba sus VAR_TEMP_*. Las ventanas de resultados de las otras seis instalaciones se prueban con su tanda. DESCANSAR (guardar y salir) y retomar quedaron probados en la Carpa de Verdanturf (tanda 4). **Tanda 4 (en curso, 2026-12-23):** el Palacio Batalla y la Carpa de Verdanturf: el estilo del Palacio en el motor de combate (`PalaceStyle.ts`, `BattleState.rules.palace` con `frontier.palaceNatures` de gNaturesInfo: el grupo de ataque, defensa o apoyo por naturaleza y con poca vida, la IA entre los de ese grupo, si no hay uno al azar con un 50 % de "parece incapaz de usar su poder" —con la salida del sueño y del hielo—, el objetivo en dobles y la frase al bajar de la mitad; sin menú de movimientos en la escena), CallBattlePalaceFunction y Call<Carpa>TentFunction (`FacilityService`: reto, racha con el fallo del récord del original, premios tempranos y tardíos, guardar), las Carpas en `BattleTowerService` (su lista, el nivel del equipo —al menos 30—, IV 0, tres combates). Probado en el navegador con `23d-battle-palace` (sala, combate sin menú, racha) y `23e-verdanturf-tent` (rivales de la Carpa, guardar y salir, retomar). Arreglados de paso: las condiciones de las macros (`.if al >= VARS_START`, `.elseif`: 146 scripts del Frente y las Carpas usaban `copyvar` con constantes), los `enum` como FRONTIER_LVL_TENT en ellas, los movimientos sin `step_end` que siguen en la etiqueta de abajo (15 del Frente), VAR_RESULT con el resultado al acabar un combate del Frente, el jugador oculto que reaparecía tras un combate y `waitstate` tras un `warp`, que seguía con el script (WarpToLobbyWon de las Carpas caía en PauseChallenge). Tests de los arreglos (2026-12-23): warp + waitstate, visibilidad del jugador, movimientos y macros (`application.test.ts`, `exportedTables.test.ts`). **Tanda 5 (en curso, 2026-12-23):** la Arena Batalla y la Carpa de Fallarbor: en el motor de combate (`ArenaStyle.ts`, `BattleState.rules.arena`), el aviso del árbitro al empezar cada enfrentamiento, los puntos de mente (BattleArena_AddMindPoints) y técnica (AddSkillPoints / DeductSkillPoints) por lo que pasa al usar cada movimiento, el juicio al tercer turno con el cuerpo (PS sobre los del principio), el que pierde cae (los dos si empatan) y sin cambios; la ventana del juicio en la escena (`ArenaJudgment.ts`, con los símbolos de arena_judgment_symbols.png que exporta `battleInterface`) y los textos del árbitro (`STRINGID_REF_*`); CallBattleArenaFunction en `FacilityService` (misma forma que el Palacio) y la Carpa de Fallarbor con `tent.fallarbor`. Partidas `23f-battle-arena` y `23g-fallarbor-tent`. **Tanda 6 hecha (2026-12-23):** la Fábrica Batalla y la Carpa de Slateport: `Factory.ts` (GetFactoryMonId con sInitialRentalMonRanges, los seis de alquiler sin repetir ficha, especie ni objeto, el rival y sus tres, GetFactoryMonFixedIV, GetNumPastRentalsRank, el tipo más común y el estilo del rival con gBattleMoveEffects.battleFactoryStyle) y `FactoryService` (CallBattleFactoryFunction entera y las funciones de alquiler de la Carpa de Slateport; el rival lucha con sus tres —`BattleTowerService.fixedParty`, también Noland con FillFactoryBrainParty—), las pantallas de alquiler y cambio de battle_factory_screen.c (`FactoryScreen.ts`, extractor `factoryScreen`: el fondo, las Poké Balls que se mecen como SpriteCB_Pokeball, la flecha, el marco del Pokémon, los menús RESUMEN / ALQUILAR / OTROS y RESUMEN / CAMBIAR / VOLVER, los botones POKéMON PARA CAMBIAR y CANCELAR, la ficha, "No puedes elegir el mismo" y "Ya tienes ese Pokémon"). Probado en el navegador con `23h-battle-factory` (alquiler, sala, combate, cambio, el séptimo combate, PB y el equipo de vuelta) y `23i-slateport-tent` (alquiler de la Carpa, nivel 30 e IV 0). Arreglados de paso: al cargar un mapa se borraban todas las variables de los scripts y no solo las VAR_TEMP_* (el ON_WARP de la sala previa no veía el VAR_0x8006 del script que hizo el warp: ClearTempFieldEventData) y LoadPlayerParty y SavePlayerParty estaban en la lista de `special` ignorados, que se mira antes que la acción (el equipo del Frente no volvía; test que lo vigila). **Tanda 7 hecha (2026-12-23):** el Domo Batalla: `Dome.ts` (GetTypeEffectivenessPoints en sus tres modos, TournamentIdOfOpponent, los dos que saca cada rival —SelectOpponentMons_Good/Bad y su orden—, GetWinningMove, DecideRoundWinners con el Ás que siempre gana, BufferDomeWinString, el estilo —en expansion la ficha asigna en vez de sumar los puntos de estilo: solo cuenta el último movimiento, y se respeta— y el texto de estadísticas con sus desempates) y `DomeService` (CallBattleDomeFunction entera: InitDomeTrainers con el orden por fuerza y el Ás al otro lado, InitRandomTourneyTreeResults, los IV 3 del fallo de CreateDomeOpponentMon, ResolveDomeRoundWinners con el último movimiento de cada lado —`session.lastBattleMoves`—, Esquema y objetos de vuelta, el cuadro anterior en la ronda final); las tablas del cuadro y las secciones de línea (macros LINESECTION_* expandidas) en `frontier.dome`, los textos de las fichas en `strings-en.json` (`dome.*`); la pantalla del cuadro (`DomeScreen.ts`, extractor `domeScreen`: el cuadro, los nombres en gris o en rojo, las líneas encendidas con el brillo de los fondos 2 y 3 que se desplaza, el cursor con las Poké Balls y SALIR/CANCELAR, la ficha de cada participante y la de cada combate, y el cuadro estático con su segundo paso); el público virtual (`createvobject`/`turnvobject`, `VIRTUAL_OBJECT_BASE`) y el confeti de campeón (`DoDomeConfetti`). Arreglados de paso: ChoosePartyForBattleFrontier elige los que dice VAR_0x8005 (dos en el Domo), en los combates del Frente no se pregunta si cambiar de Pokémon (BATTLE_TYPE_FRONTIER) y el marcador del juicio de la Arena dibuja sus huecos `{CLEAR n}`. Probado en el navegador con `23j-battle-dome`: el cuadro anterior, las fichas, la recepción, la ficha del rival, elegir dos, el combate, el cuadro tras la ronda y el público de la segunda. **Tanda 8 hecha (2026-12-23):** la Pirámide Batalla: `Pyramid.ts` (la plantilla de cada piso y sus cuadros con pyramidRandoms, la entrada y la salida, el piso de 32×32 —GenerateBattlePyramidFloorLayout—, los entrenadores y las bolas según la plantilla con sBorderedSquareIds, el objeto de cada bola con LocalRandom) y `PyramidService` (CallBattlePyramidFunction entera, las pistas tras cada combate con la dirección de la salida, las bolas o los entrenadores que quedan, los salvajes de cada ronda con su nivel, habilidad, movimientos e IV, el radio de luz); los 16 cuadros `BattlePyramidSquareNN` exportados, el piso exportado a 32×32 con un tileset por paleta de piso (pyramid_floor.pal, SetPyramidFloorPalette), `frontier.pyramid` (lib/pyramid.ts: plantillas, objetos, pistas, salvajes, música, encuentros por piso, mochila inicial); la Mochila de la Pirámide (dentro sustituye a la mochila: encontrar objetos, el menú y el combate la usan), el menú START de la Pirámide (POKéMON, MOCHILA, JUGADOR, DESCANSAR, RETIRARSE, OPCIONES, SALIR), el cartel de cada piso, la oscuridad con su radio (`setLightRadius`, `WorldMapData.lightRadius`) y los combates de sus entrenadores (que quedan vencidos) y salvajes sin experiencia. Probado en el navegador con `23k-battle-pyramid`: el piso, la luz, coger una bola, el entrenador y su pista, la salida al piso siguiente con su paleta y un salvaje de la ronda. **Tanda 9 hecha (2026-12-23):** el Pike Batalla: `PikeService` (CallBattlePikeFunction entera: GetNextRoomType con la sala de la pista en su puerta y las otras sin compartir pista, sin curas si el equipo está entero, sin doble con menos de dos vivos ni estado sin sanos; SetHintedRoom con la Reina; TryInflictRandomStatus con los tipos y habilidades que lo impiden y Kirlia o Dusclops; TryHealMons; SetupRoomObjectEvents con los entrenadores —uno, difícil o dos— y sus gráficos, los NPC con sus frases de Easy Chat; GetPikeQueenFightType; HealSomeMonsBeforePikeQueen; guardar y devolver los objetos equipados), `frontier.pike` (lib/pike.ts y `easyChatWords.ts`: funciones, salas, pistas, curas antes de la Reina, salvajes de nivel 50 y abierto, NPC, frases, encuentros, la cortina y los números de gráfico), el combate doble contra dos entrenadores (FACILITY_BATTLE_PIKE_DOUBLE), la sala de salvajes (en cualquier casilla, nivel según el equipo, Vista Lince/Intimidación), la cortina (CloseBattlePikeCurtain) y el destello gris (`blendFlash`). Probado en el navegador con `23l-battle-pike`: recepción (nivel 50 rechaza los de nivel 100, como el original), sala de tres caminos, la pista de la dama, la sala del combate difícil con su combate, la vuelta y la sala de salvajes (Dusclops de nivel 95 con sus movimientos). Arreglados de paso: tras un script que lleva a otro mapa (coordenada u objeto: las puertas del Pike) no corría el ON_FRAME del mapa nuevo (test en `application.test.ts`), y un `case 'getpokenewsactive'` antiguo tapaba el de la FASE 22 (las noticias nunca salían activas en los scripts). Probados también en la tanda 10: la sala del estado (Kirlia con Tóxico y el destello), la de curar todo, la cortina, la pista de la Reina y Lucy (con su símbolo de plata, la sala final y los PB). Las tandas 4 y 5 quedaron probadas en la tanda 10: el final de la Carpa de Verdanturf (tres combates y el premio) y del Palacio (Spenser, el símbolo de plata, 15 PB, racha y récord) con su ventana de resultados, y perder un reto. La Arena ya está probada (2026-12-23: el juicio al tercer turno y su ventana con los símbolos y el marcador). **Tanda 10 hecha (FASE 23 terminada, 2026-12-23):** el servicio de canje de PB y los tutores del Frente (las listas desplazables con su ventana y sus filas de ShowScrollableMultichoice —`specials.scrollableLayouts`—, y lo que las acompaña —`scrollablePreviews`: la descripción en el cuadro y el icono del objeto o adorno en su ventana, o la descripción del movimiento en la del tutor—; `setitemandprice` y las macros que un scripts.inc define para sí; BufferBattleFrontierTutorMoveName), el Salón de Clasificación (`rankingHallLines`, `frontier.rankingHall`: el récord del jugador en su instalación y modo; los de otros llegan por mezcla de registros), los salones (`frontier.lounges`: el maníaco y el jugador de apuestas, con su rotación diaria y el resultado de la apuesta en GetChallengeStatus; la niña de las naturalezas; el medidor de IV), el Aprendiz entero (`ApprenticeService`, `frontier.apprentice`, la ficha de los 16 en `frontier.json`: pide el modo, elige sus tres Pokémon de dos en dos, pregunta al azar por movimientos —con GetRandomAlternateMove y `validApprenticeMove`—, objetos —la mochila con MOSTRAR—, quién va primero y su frase al ganar —Easy Chat de tipo APPRENTICE—; se guarda, hasta cuatro, y sale de rival en la Torre individual en la racha de sus preguntas con CreateApprenticeMon), el Pase del Frente (`FrontierPassScreen`, extractor `frontierPass`: desde START con FLAG_SYS_FRONTIER_PASS, el cursor libre que se mueve mientras se mantiene la cruceta —`MenuContext.held`—, las zonas con su descripción y resaltado, los símbolos, los PB, el zoom con fundido a blanco, el mapa del Frente con sus instalaciones, el marco que parpadea y la cabeza del jugador; la ficha es la de siempre) y rendirse con HUIR en los combates de instalación (B_OUTCOME_FORFEITED, `forfeited`, también en la Colina). También los comandos que faltaban (`bufferitemnameplural`, `checkitemtype`, `putitemaway` como macro, `messageautoscroll`, `messageinstant`, `warpspinenter`; `showitemdescription`, `erasebox` y `textcolor` no hacen nada en Esmeralda) y los pasos de movimiento (`face_away_player`, `ride_water_current_*`, `disable_anim`/`restore_anim`, `nurse_joy_bow`, `walk_down_start_affine`). Arreglados de paso: el gráfico de los objetos `var_N` se fija al crearlos (tras ON_TRANSITION o con `addobject`) y `showobjectat` lo conserva (Lucy salía con el de la recepcionista); los sprites van sobre la capa de arriba del mapa según la elevación de su casilla (sElevationToPriority: puentes, la cima de la Pirámide, donde no se veía a nadie); los objetos citados por las macros (`ITEM_*` ya numéricos) se exportan en `constants`. Probado en el navegador: el Pase y su mapa, el Pike entero, la Carpa de Verdanturf, el final del Palacio con Spenser y su ventana de resultados, RETIRARSE de la Pirámide y su cima con Brandon. Queda para la FASE 26: la ficha de entrenador con los gráficos del original (trainer_card.c; hoy es una aproximación, de la FASE 12) y la pantalla propia de la Mochila de la Pirámide.

### FASE 24 (Formas y mecánicas de combate de expansion)

*Hecha (2026-12-23).* Por tandas (empezada el 2026-12-23, con push al final de cada una): 1) los cambios de forma en combate de las tablas (FORM_CHANGE_BATTLE_*: al final del turno, al salir, antes y después de un movimiento, al recibir un golpe, al empezar el combate) con sus habilidades (Modo Daruma, Banco, Escudo Limitado, Agrupamiento, Cambio Táctico, Disfraz, Cara de Hielo, Tragamisil, Mutapetito, Vínculo, Cambio Heroico, Teracambio) y los objetos de Zacian y Zamazenta; 2) la Megaevolución y la regresión primigenia (piedras, Mega Aro, el botón en el menú de movimientos, la IA); 3) los movimientos Z; 4) Dinamax y Gigamax; 5) la Teracristalización; 6) la Ultraexplosión, las fusiones y los cambios de forma fuera del combate (objetos equipados, objetos que se usan, catálogo de Rotom, la hora, los días, el PC, aprender un movimiento, las formas al nacer); 7) pruebas, partidas y documentación. **Tanda 1 hecha (2026-12-23):** `formChangeTarget` (GetFormChangeTargetSpecies_Internal entero, en `FormChanges.ts`) y `BattleForms` en el motor: al final del turno (Modo Daruma con sus textos, Agrupamiento, Escudo Limitado, Banco con sus textos, Mutapetito), al salir (Agrupamiento, Escudo Limitado, Teracambio; el anuncio de Cambio Heroico), antes del movimiento (Cambio Táctico), después (Canto Arcaico; Tragamisil con Surf o Buceo), al recibir un golpe (Disfraz y Cara de Hielo no reciben el daño —DoesBattlerNegateDamage—, Disfraz pierde 1/8; Tragamisil escupe su presa), al herirse por la confusión, al empezar el combate (FORM_CHANGE_BEGIN_BATTLE / _BEGIN_WILD_ENCOUNTER: Zacian y Zamazenta coronados con su movimiento, Xerneas, Minior) y la vuelta a la especie guardada (changedSpecies) al acabar o al debilitarse; Vínculo de la Gen 9 (+1 Ataque, At. Esp. y Velocidad una vez, B_BATTLE_BOND); Escudo Limitado en forma Meteoro no sufre estados. Test `battleForms.test.ts`. **Tanda 2 hecha (2026-12-23):** las mecánicas que se activan al elegir el movimiento (`Gimmicks.ts`, `GimmickKind`, `BattleAction.gimmick`, `usableGimmick`; el estado en `BattleState.field`: `gimmick:<lado>:<uid>`, `gimmickUsed:<lado>:<entrenador>:<cuál>` y `gimmickItem:<cuál>`): la Megaevolución con su piedra o su movimiento (Rayquaza), el Mega Aro en la mochila (`GameConfig.gimmicks`, `playerGimmicks`: objeto y flags leídos de las funciones Can… y de battle.h), una por entrenador, tras los cambios y antes de los movimientos y por Velocidad (`beforeMoves`, que también da ahora los avisos de Puño Certero), con el orden recalculado (B_MEGA_EVO_TURN_ORDER) y la habilidad nueva al momento; la regresión primigenia al salir; los climas primigenios (Tierra del Ocaso, Mar del Albor y Ráfaga Delta, que no estaban); CanBattlerGetOrLoseItem (`canMoveItem`); la IA de los entrenadores la usa siempre; en la escena, el botón (`GimmickTrigger.ts`, START), el indicador junto al nivel y la animación aproximada. Arreglado de paso: los cambios de forma de la tanda 1 decían dos veces "transformed". En Esmeralda ningún script da el Mega Aro ni ningún entrenador lleva megapiedras, como en expansion. Test `gimmicks.test.ts`, partida `24-mega`; probado en el navegador. **Tandas 3, 4 y 5 hechas (2026-12-23):** los movimientos Z, Dinamax, Gigamax y la Teracristalización con el mismo sistema. Datos: `Move.special` (los movimientos Z y Dinamax, con su tipo, su movimiento de firma o su especie Gigamax) y `Move.z` (efecto Z de los de estado y potencia propia), `Species.forceTeraType`, `PokemonData.dynamaxLevel/gigantamaxFactor/teraType` (también en los equipos de entrenadores) y Teraexplosión, que no aprende nadie. Reglas en `Gimmicks.ts` (`zMoveFor`, `zMovePower`, `maxMoveFor`, `maxMovePower`, `teraTypeOf`…) y los efectos de campo en `FieldEffects.ts` (clima, campos, trampas y los daños Gigamax por turno); la protección solo para tres cuartos del daño; con Dinamax, más PS, tres turnos y lo que no le afecta; al teracristalizar, su teratipo, la bonificación por tipo doble y la potencia mínima de 60, el Teratipo Astral, Terapagos y Ogerpon; la IA. En la escena, el menú del movimiento Z y de los Dinamax, los indicadores y el color del teratipo sobre el sprite (`updateTeraOverlays`). **En la configuración de expansion (`B_FLAG_DYNAMAX_BATTLE` y `B_FLAG_TERA_ORB_CHARGED` a 0) el jugador no puede usar Dinamax ni Teracristalizar en Esmeralda, y ningún script da la Pulsera Z ni los cristales**: quedan para otros juegos del motor (`GameConfig.gimmicks`). La Ultraexplosión ya funciona. Arreglado de paso: la barra de PS usaba la paleta del recuadro y no la suya (TAG_HEALTHBAR_PAL), y "It's super effective!" salía después de los efectos secundarios. Partida `24b-z-moves`; probado en el navegador. **Tandas 6 y 7 hechas (2026-12-23), y con ellas la FASE 24:** los cambios de forma fuera del combate. `tryFormChange` (TryFormChange) en `FormChanges.ts`: por el objeto equipado (equipo, mochila y PC: `settleForms`), con objetos (Gracídea de día y sin estar congelado, Vasija Castigo, néctares, Espejo Veraz, Meteorito), con menú (Catálogo Rotom con sus movimientos y Cubo Zygarde), al guardar o sacar del PC y de la guardería, de noche (Shaymin, cada minuto), al pasar los días (Furfrou y Hoopa: `formChangeDays`), al acabar el combate según el lugar (Burmy) y por el estado (Shaymin congelado); las fusiones (`Fusion.ts`, `GameConfig.formItems`, `PlayerState.fusions`: Kyurem, Necrozma y Calyrex), que no se pueden liberar en el PC. La pantalla es `FormItemScreen.ts` (mosaico del icono, destello, grito y aprender el movimiento sin salir del equipo). Las formas al nacer ya estaban en `Daycare.ts` (FASE 14); en los encuentros, regalos y evoluciones la forma la da la especie, como en expansion. FORM_CHANGE_MOVE (Keldeo) no lo hace nadie en expansion (es un TODO suyo): tampoco aquí. Tests `fieldForms.test.ts` y `gimmicks.test.ts`, partida `24c-field-forms`; probado en el navegador. **No falta nada de esta fase.** Las mecánicas de cambio de forma que no son de Hoenn. Combate: Megaevolución (piedra activadora y megapiedras, `battle_mega_evolution_item` y `_move`), regresión primigenia de Groudon y Kyogre (Orbe Rojo/Azul), Dinamax y Gigamax (con sus movimientos), Teracristalización, Ultraexplosión de Necrozma, movimientos Z y los cambios de forma por habilidad o por combate (Aegislash, Darmanitan, Wishiwashi, Minior, Mimikyu, Zygarde, Greninja, Eiscue, Morpeko, Palafin…). Fuera de combate: formas por objeto con condiciones (Gracidea de Shaymin según la hora, Vasija Castigo de Hoopa), por elección (catálogo de Rotom), por objeto equipado (Giratina, Arceus, Silvally, Genesect…), fusiones (Kyurem, Necrozma, Calyrex), por tiempo o día (Shaymin de noche, Hoopa, Furfrou) y la forma de cada Pokémon al nacer (Vivillon según la región, Basculin, Alcremie…). *Hecho ya (antes de la FASE 14):* todas las especies y formas como datos, Castform (Predicción) y Cherrim (Don Floral) con el clima, Deoxys con el Meteorito, Unown (letra según su personalidad) y, con la misma regla de objeto, los néctares de Oricorio y el Espejo Veraz.

### FASE 25 (Audio)

*Hecha (2026-12-23).* Los tres reproductores de efectos del original (`SongData.player`, de song_table.inc: uno nuevo solo corta al del suyo) con sus bucles y `stopSound`; la reverberación del m4a (`SongData.reverb`, `M4aSynth.pcmInput`), el paneo de TrkVolPitSet, la opción SONIDO (mono o estéreo), los modos de grito (CRY_MODE_*: `CryOptions.mode`) y la música que baja mientras suenan; los fundidos al cambiar de música y de mapa (`playMusic` con `fadeMs`, `fadeOutUnless`, fadeoutbgm y fadeinbgm, que no hacían nada); la lluvia en bucle con su final (`WeatherLayer.playRain`, `QUIET_WEATHER`), el aviso de pocos PS, los gritos y golpes de cada lado, la música de victoria en su momento; la ventana de las llamadas (`MatchCallBox.ts`), la voz del bardo (`BardSong.ts`, `IAudioPort.sing`) y unos treinta efectos que faltaban en menús, combate, concursos y Arena. El intermediario de audio de `apps/web` (bootstrap.ts) y el de la presentación nombran cada método uno a uno: **al añadir uno al puerto, hay que ponerlo también ahí**. Tests `bardSong.test.ts`, partida `25-mauville-bard`; comprobado en el navegador qué canciones suenan, cuándo y a qué volumen (no de oído).

### FASE 26 (Calidad y publicación)

*Hecha (2026-12-23).* pruebas de extremo a extremo, rendimiento, revisión general y publicación. *Hecho — tanda 1 (2026-12-23):* los objetos escondidos de los mapas (no se podían recoger: `MapHiddenItemEvent`, `EventScript_HiddenItemScript`, `HiddenItems.ts`) y el Zahorí; lo que cambia el primero del equipo en los encuentros (`LeadPokemon.ts`: habilidades, Amuleto, Sincronía, Gran Encanto), los objetos que llevan los salvajes (`Species.wildItems`, no llevaban ninguno), los 4 pasos sin encuentros y el 40 % al cambiar de casilla; las flautas Blanca y Negra, las bayas que quitan EV, el Monedero y el Bote de Polvo (el Repartir Exp. y los objetos evolutivos equipables no se usan desde la mochila con la configuración del decompilado). *Tanda 2:* la captura entera: lo que mira cada Poké Ball (`PokeBalls.ts`, `ballModifier`; el lugar y el jugador en `BattleState.capture`), la captura crítica, las medallas que faltan, los textos según las sacudidas, la bola que aparta el entrenador, la ficha de la Pokédex, el mote y el cambio por uno del equipo dentro del combate (evento `battle.caught`, `welcomeCaught`), y las bolas dibujadas como en el original (`BallFx.ts`: lanzar, absorber, rebotar, agitarse, soltar y recoger, con las partículas y el color de cada una); cada clase de entrenador usa su bola (`Trainer.ball`). `B_RESET_FLAGS_VARS_AFTER_WHITEOUT` no hace nada con la configuración del decompilado (todas sus flags son 0). *Tanda 3:* las opciones de combate de `battle.h` que faltaban: la última bola con R y su cambio con la cruceta (`LastBall.ts`), la ventana de datos del movimiento con L (`B_SHOW_MOVE_DESCRIPTION`), el afecto (`affectionHearts`: más crítico, esquivar, aguantar, curarse el estado y +20 % de experiencia), rendirse contra un entrenador (`outcome.forfeited`, con el texto de reagruparse) y el dinero al perder según medallas y nivel, la tormenta y la niebla que crean su campo (`battleTerrainFor`) con su fondo, los recuadros de PS ocultos en las animaciones y los objetos X sobre el compañero. Arreglado de paso: con dos entrenadores que ven al jugador a la vez, el combate se trataba como uno de instalación (sin experiencia ni dinero). *Tanda 4:* la entrada en escena de `battle_intro.c` (`BattleIntro.ts`: el fondo que se desliza por mitades, la capa de delante, los salvajes en gris hasta llegar), el jugador y su compañero de espaldas que lanzan la primera bola (y el jugador siempre a la vista en la Zona Safari), los recuadros de PS que entran deslizándose, los destellos de los variocolor y las animaciones de `pokemon_animation.c` (`monPoses.ts`, datos en `mon_animations.json`: de frente en combate, ficha, eclosión, Salón de la Fama y presentación; de espaldas según la naturaleza; y tras debilitar a un rival o escapar de una bola). La ficha dibuja al Pokémon en espejo salvo `noFlip`. *Tanda 5:* las transiciones de entrada al combate (`battle_transition.c` y `_frontier.c`): cuál toca la elige `core` (`BattleTransition.ts`, `enterBattle.ts`, `GameConfig.battleTransitions`: el sitio, el nivel, los equipos, los legendarios, los retratos del Alto Mando y las de cada instalación) y las dibuja `transitionEffects.ts` píxel a píxel sobre una foto de la pantalla, con las capas y paletas del extractor `battleTransitions`. Las que el original no usa (SHRED_SPLIT, BLACKHOLE, RECTANGULAR_SPIRAL) no están. Partida `26c-elite-four`. Diferencia: en las que ondulan el mapa, los personajes ondulan con él (en el GBA solo se mueven los fondos). *Tanda 6:* el combate en el que Wally captura a su Ralts, que se contaba con texto, se ve entero (`DemoBattleUseCase`, `specials.demoBattles`, `battleDemo` en el renderer: menús y mochila van solos); barras de PS y experiencia a la velocidad de `B_FAST_HP_DRAIN` y `B_FAST_EXP_GROW`; lo que llevaba cada Pokémon vuelve al acabar aunque se lo cambien o quiten (`B_TRAINERS_KNOCK_OFF_ITEMS`), y lo robado a un salvaje va a la mochila (`B_STEAL_WILD_ITEMS`) o vuelve con él si se le captura. Partida `26d-wally-catch`. *Tanda 7:* la escena de evolución entera (evolution_scene.c y evolution_graphics.c: `EvolutionScene`, `battle/evolutionEffects.ts`, extractor `evolutionScene`), que sigue abierta para la felicitación y los movimientos que aprenda; la de intercambio (trade.c, la variante sin cable: `menus/TradeScreen.ts`, extractor `tradeScene`); y, tras la ficha del capturado, queda él solo en el centro sobre el fondo sin plataformas. Los textos del combate los escribe `BattleText`. Partidas `26e-evolution` y `26f-trade`. *Tanda 8:* los efectos del jugador (`adapters-phaser/src/overworld/PlayerFx.ts`, puertos `showFieldMoveMon` y `playWarpEffect`): la pose y la franja del Pokémon al usar un movimiento de campo, Vuelo con su pájaro, Teletransporte, Excavar y la Cuerda Huida girando, la caída por los agujeros y las arenas del gimnasio de Lavacalda (casillas `ash_warp` y `geyser_warp`). Partidas `26g-field-moves` y `26h-lavaridge`. El pipeline entero vuelve a terminar (el de audio leía las `narrations` que quitó la tanda 6). *Tanda 9:* la Pokédex entera (pokedex.c, pokedex_area_screen.c y pokedex_cry_screen.c: `menus/pokedex/`, extractor `pokedexScreen`): la rueda de sprites y las Poké Balls que giran, el desplazamiento que se acelera, el menú START, las fichas con sus huellas y la barra ÁREA/GRITO/TAMAÑO/SALIR, el brillo de las rutas y los círculos de las cuevas (los datos salen del propio extractor: se quitó `Species.areas`), la onda y el medidor del grito (`IAudioPort.cryWave`, `stopCry`, `setMusicLevel`), las siluetas de TAMAÑO, la búsqueda por letra, color y tipos con sus resultados, y el orden y el modo de la lista, que se guardan (`PokedexList.ts`, `pokedex.view`, comando `pokedex.set_view`); la ficha del recién capturado, con su aviso y el parpadeo. Partida `26i-pokedex`. *Tanda 10:* el POKéNAV entero (`menus/pokenav/`, extractor `pokenavScreens`): la cabecera que sube y deja la barra de ayuda (`shell.ts`), el menú y sus submenús, el mapa con su zoom, los planos de las ciudades y los monumentos (el zoom se guarda: `pokenav.set_zoom`), MATCH CALL (la lista con la bola de las revanchas, LLAMAR, la página de DATOS con su retrato y "está aquí al lado"; bajo techo no se puede llamar), CONDICIÓN (el gráfico del equipo, que cambia en diez pasos, los brillos del lustre, y BUSCAR con sus puestos) y CINTAS (la lista y las cintas de cada uno, que crecen al mirarlas). De paso, las marcas de los Pokémon, que no existían (mon_markings.c: `PokemonData.markings`, `menus/markings.ts`, extractor `monMarkings`): se ponen en el PC y en BUSCAR y se ven también en la ficha; en MOVER del PC faltaban SACAR y DEJAR, y la ficha abierta desde el PC se dibujaba debajo de la caja. Partida `26j-pokenav`. *Tanda 11 (pruebas de extremo a extremo):* `apps/web/test` juega el juego de verdad sin navegador (`harness.ts`: la aplicación con los datos exportados, una presentación que contesta sola y combates que se juegan solos; `npm test`, unos 20 s): `saves.test.ts` carga, juega y guarda todas las partidas de `saves`; `world.test.ts` comprueba cada puerta y habla con todo lo que hay en todos los mapas, al empezar y con el juego terminado (unas 3800 interacciones cada vez); `story.test.ts` recorre la partida nueva, los ocho gimnasios, el Alto Mando hasta los créditos, Vuelo, Teletransporte, Excavar, Cuerda Huida, las caídas, el hielo, la captura, la derrota…; `data.test.ts`, que los scripts solo nombren lo que existe. Al añadir una partida a `saves` se prueba sola. Encontró y se arregló: en el hielo, chocar contra una pared dejaba el juego bloqueado (`continueForced`); Castform no se podía recibir en el Instituto Meteorológico (`SPECIES_CASTFORM_NORMAL`, también en el Frente y en un concurso: `baseForm`); y faltaban los equipos de Gabby y Ty (gabby_and_ty.inc no se miraba). *Tanda 12:* en el PC, el menú con un Pokémon en la mano (DEJAR o CAMBIAR, DATOS, SACAR, MARCAR, LIBERAR), la mano amarilla de SELECT, que hace lo primero del menú sin preguntar, y con ella mover varios a la vez: con A pulsado se elige un rectángulo, se lleva entre todas las cajas y se deja si no cae sobre otros (`Storage.takeArea`/`putArea`, `StorageController.grabArea`/`placeArea`); START salta al título de la caja. *Tanda 13:* la ficha de entrenador original (trainer_card.c: anverso y reverso con sus gráficos por estrellas, el giro, `cardFlip.ts`), también desde el Pase del Frente; la **Mochila de la Pirámide** (battle_pyramid_bag.c: una lista única de 10 huecos y 99 unidades, `pyramidBagFull`, `PyramidService.view/moveItem/tossItem`) y su modo de tirar al guardar los objetos del equipo; en la mochila, mover objetos con SELECT y ordenar con START (`item.move`, `item.sort`, `BagSort.ts`), el cambio de bolsillo animado, los datos de la MT elegida, los números de verdad de MT, MO y bayas y seguir usando un objeto sin salir del equipo; y **todos los objetos del juego** (antes faltaban los que solo estaban en el suelo de los mapas: Pepita, Trozo Estrella, varias MT…; lo vigila `data.test.ts`), con los de expansion en uso: mentas (`mintNature`, `statNature`), Cápsula y Parche Habilidad, Caramelos Exp. y Dinamax, plumas, mochis, Miel, cebos (`lastSpray`), Poké Flauta, Mapa, Enlace a la Caja y Setas Máximas. El Buscapelea no hace nada, como en el original (`I_VS_SEEKER_CHARGING` a 0). Los textos entienden `{CLEAR n}` y `{CLEAR_TO n}`. Partida `26k-bag`. *Tanda 14:* la entrada con un compañero del Frente que solo tiene foto de frente (`playPartnerIntro`: BattleIntroSlidePartner, con sus dos bandas); las tablas de color del clima exactas en la GPU (`ColorMapLayer.ts`: copia la pantalla y la pasa por sDarkenedContrastColorMaps o por los 4096 colores de cada etapa de la sequía) y, al entrar en un mapa desde negro, el clima ya empezado (`WeatherLayer.settle`, FadeInScreenWithWeather); Groudon y Kyogre se ladean al andar (`walk_*_affine`, `MovementAffine`); las mezclas exactas de la luz en la escena de Rayquaza (`blendLayer`). Concursos: los salones de cada categoría no tenían a nadie (faltaba `shared_events_map`): ahora están el público, el juez, la presentadora y los participantes, y se ve la foto de cada Pokémon; en el concurso, el ojo del juez que late, el turno siguiente (NEXT TURN), el público que salta y se ilumina, el recuadro de quien actúa que parpadea y los corazones que giran; en los resultados, el fondo que se desliza, las estrellas que brillan, el recuadro del ganador y el confeti. *Tanda 15:* las animaciones de combate tal cual el original. El pipeline trae un compilador propio de C a JavaScript (`packages/data-pipeline/src/cc/`: `lexer.ts`, `preprocessor.ts`, `parser.ts`, `compiler.ts`, y `assembler.ts` para las macros de GNU as) y con él compila `data/battle_anim_scripts.s`, los `battle_anim*.c` y lo que usan (sprites, tareas, paletas, fondos, efectos por línea) sobre una memoria con la forma de la del GBA; lo que allí depende del resto del juego lo sustituye el pegamento `cc/glue/battleAnims.c` (la primera definición de una función manda). El extractor `battleAnims` escribe `assets/battle_anims/engine.js`, `.bin` y `.json`. En el motor, `battle/anims/AnimMachine.ts` (la máquina, sin Phaser), `GbaPpu.ts` (el chip de vídeo por software: fondos, sprites afines, ventanas, mosaico, mezclas y DMA por línea), `AnimPlayer.ts` (la pantalla en Phaser) y `generalAnims.ts` (las generales y de estado). El motor de combate avisa cuándo se anima: `battle.move_animation` (una por golpe, solo si acierta, con su turno, daño y potencia; `BattleDraft.armAnimation`) y `battle.general_anim` (`draft.anim`: estados, objetos, Drenadoras, Atadura, Deseo, clima…). También: el clima dice cada turno que sigue, al principio del fin de turno (EndOrContinueWeather); los textos de quemadura, veneno, Pesadilla… van antes del daño; la sombra de los rivales (B_ENEMY_MON_SHADOW_STYLE); y en los concursos el Pokémon entra por la derecha, mirando a la izquierda, en su sitio. Tests: `apps/web/test/battleAnims.test.ts` (las ~900 animaciones por los dos lados, en dobles y en concurso) y `data-pipeline/test/cc.test.ts`. *Tanda 16:* la IA de los entrenadores por puntuaciones, como `battle_ai_main.c`. Cada movimiento empieza con 100 contra cada objetivo y las banderas del entrenador le suman o le quitan (`AiScoring.ts`: AI_CheckBadMove, AI_TryToFaint, AI_CompareDamagingMoves, AI_ForceSetupFirstTurn, AI_Risky y AI_DoubleBattle, también con favores al compañero; `AiViability.ts`: AI_CheckViability, efecto a efecto; `AiFieldSense.ts`: a quién le conviene cada clima y cada campo); se queda con el mejor, al azar entre los empatados. `AiMind.ts` es lo que sabe la IA: de los del otro lado, solo los movimientos que les ha visto usar (`field['seenMoves:uid']`), la habilidad si ha salido su recuadro (`seenAbility:uid`; si no, supone una de la especie) y el objeto si ya ha actuado (`seenItem:uid`). Las cuentas las hace un `MoveExecutor` propio con azar fijo (`STEADY_RANDOM`) sobre borradores de usar y tirar: `estimate` (daño mínimo, medio y máximo, con AI_DAMAGES_THROUGH_BERRIES), `wouldWork` (prueba en seco si un movimiento de estado serviría de algo), `canInflict`, `stageChange` y `accuracyOf`; pensar no gasta tiradas del combate. `BattleAi.ts` decide además los cambios (Superguarda, Pereza, nada que afecte, Canto Mortal, Atracción, Cura Natural, Regeneración, encadenado por un objeto de elección y lo de AI_FLAG_SMART_SWITCHING), a quién saca (GetBestMonVanilla: Relevo, el que resiste y pega supereficaz, el que más daño hace) y los objetos (ShouldUseItem: no gasta uno si ya va a debilitar al rival ni si lo van a debilitar igualmente). `trainers.json` lleva ahora también `force_setup_first_turn` y `risky`. Tests: `core/test/battleAi.test.ts`. *Tanda 17:* rendimiento, revisión y cierre. Medido en Chrome: 60 fps en el mapa (unos 0,7 ms por fotograma; con la sequía, 2 ms) y en combate; el chip de vídeo de las animaciones (`GbaPpu.ts`) lee los fondos baldosa a baldosa y aclara y oscurece sin funciones de por medio (de 2-6 ms a 1,6 ms por fotograma, con la misma imagen píxel a píxel). Los tests largos (`world.test.ts`, `battleAnims.test.ts`) dejan respirar a Vitest (`breathe` de `harness.ts`): sin eso su proceso dejaba de contestar y el despliegue podía darse por fallido. Si el juego no puede cargar sus datos (sin conexión, un fichero que falta), la página lo dice y deja reintentar en vez de quedarse en negro (`data-load-error` en `index.astro`). Visto en el navegador lo que quedaba por ver: la Megaevolución con el dibujo de antes hasta el destello, la sequía de la Ruta 114, la escena entera de Rayquaza, el concurso con las animaciones nuevas y un combate del Alto Mando con la IA nueva. **Encontrado en las FASES 24 y 25 (pantallas y objetos que son una aproximación o faltan):** *hecho en la tanda 13.* Opciones de pokeemerald-expansion (revisión de `include/config/*.h` del 2026-12-21): *hechas (2026-12-21)* el tinte del mapa según la hora (`OW_ENABLE_DNS`), los sprites de hembra (`P_GENDER_DIFFERENCES`), el aviso de fin del Repelente y su menú (`I_REPEL_LURE_MENU`), los gritos de ambiente (`OW_AMBIENT_CRIES`), la derrota de la Gen 4+ (`OW_WHITEOUT_CUTSCENE`, y de paso `EventScript_WhiteOut` al perder, que tampoco se lanzaba), cambiar el mote y recordar movimientos desde la ficha (`P_SUMMARY_SCREEN_RENAME`/`_MOVE_RELEARNER`; los colores de naturaleza ya estaban), el teclado que pasa a minúsculas (`AUTO_LOWERCASE_KEYBOARD`), la intro de RHH (`EXPANSION_INTRO`), curar las cajas del PC (`OW_PC_HEAL`) y la animación de la máquina del Centro Pokémon con las bolas sin huevos (`OW_IGNORE_EGGS_ON_HEAL`; `OW_PC_PRESS_B` ya estaba). Última tanda (2026-12-21): las sombras de todos los objetos (`OW_OBJECT_VANILLA_SHADOWS` a FALSE), el sprite de hembra en la eclosión y el grito de la intro de RHH (el de `SPECIES_NONE`, que es el de Porygon); en el tinte por hora no hay luces que separar (ningún tileset de Esmeralda usa `lightPalettes`, `customLightColor` ni `swapPalettes`) y ahora también tiñe los sprites del clima. Las opciones de combate de `battle.h` que faltaban están hechas (tandas 3 a 6); `ASSUME_STATUS_MOVES_HAS_TUNING` y `RANDOMIZE_SWITCHIN_ANY_VALID` de `ai.h` solo afinan flags de IA que ningún entrenador de Esmeralda lleva. Las opciones de generación (`B_*` = `GEN_LATEST`) ya las sigue el motor de la FASE 15.

### ACTUALIZACIÓN A POKEEMERALD-EXPANSION 1.18 (2026-12-23, después de la FASE 26)

el código partía del commit `0c7181b26` (28-11-2026) y está al día con `7d5c5cbbe` (225 commits: la 1.18.0 y los arreglos de la 1.18.1). Datos y gráficos extraídos otra vez. Portado: los indicadores de cada habilidad de `gAbilitiesInfo` (`Ability.flags`: no copiable, no intercambiable, ignorable…), los efectos de estado con cambios de características separados, objetos que curan confusión y enamoramiento, Presión solo si el movimiento le afecta, no repetir Martillo Colosal ni Luna Carmesí, Mil Flechas, Frío Polar, Tóxico, Lanzamiento, Don Natural, Ausente, redondeo de las curaciones, habilidades que faltaban (Recogida y Recogemiel tras el combate…), las evoluciones con condición (Feebas por belleza, críticos, retroceso, usar un movimiento…), la IA (en dobles los dos no van a por el mismo si uno ya lo debilita, críticos, Rencor, Más Psique), Safari Ball ×1,5, el indicador del clima al elegir acción, `goto_if_between`, elegir del PC empezando por el equipo, y que un entrenador de combate doble no se acerque si solo hay un Pokémon que pueda luchar. Tests en `core/test/expansion118.test.ts`. No se aplica porque va apagado o no se usa en Esmeralda: elegir equipo antes de combatir (BXPY), el minijuego de minería, las reglas `GEN_CHAMPIONS`, la compresión de sprites, el menú de depuración y lo del cable. Para la próxima vez: `git log 7d5c5cbbe..HEAD` en `../pokeemerald-expansion`, `npm run data:extract` y repasar los avisos nuevos.

## Parte 2: detalle de cada fase

### Data pipeline (FASE 2)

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

### Motor de dominio (FASE 3)

Implementaciones en `packages/core/src/domain`:

- `mechanics/`: stats, experiencia y EV, etapas, punto fijo 4.12, captura y huida.
- `services/impl/DefaultDamageCalculator`: fórmula de daño de expansion (gen 9 por defecto).
- `services/impl/GridOverworldEngine`: giro, colisiones, elevación, bordillos, warps, conexiones, disparadores, encuentros y repelente.
- `services/impl/battle/TurnBasedBattleEngine`: combates individuales por turnos (orden por prioridad/Velocidad, estados, clima, retroceso, absorción, cambios, objetos, captura, huida, experiencia, subida de nivel, IA básica).
- `createDomainServices(catalog, random)` crea los tres servicios listos para `createGameApplication`.

Los tests están en `packages/*/test` y se ejecutan todos con `npm test` (Vitest, configurado en `vitest.config.ts` de la raíz).

### Overworld en Phaser (FASE 4)

- `OverworldScene` carga bajo demanda el `.tmj` y el tileset de cada mapa (capas `below` / `above`),
  pinta NPCs y objetos, y anima lo que decide el dominio: pasos interpolados (andar/correr),
  giros, choques, saltos de bordillo, destello de encuentro y textos de scripts.
- El jugador y los NPCs son sprites originales dibujados por código (`graphics/CharacterSprites.ts`).
- Controles (`input/KeyMap.ts`): flechas o WASD = cruceta · Z / Intro / Espacio = A · X / Esc = B (mantener B o
  Mayús = correr) · Retroceso / Q = START · C = SELECT.
- `MovePlayerUseCase` espera a la animación de cada paso: mantener la tecla pulsada da un movimiento fluido.
- Warps (puertas y alfombras de salida), conexiones entre mapas y fundidos. Si el mapa de destino
  aún no está exportado, se muestra un aviso y el jugador no se mueve.

### Combate en Phaser (FASE 5)

- `BattleScene` reproduce los eventos del `BattleEngine`: entrada de Pokémon, ataques, parpadeo al recibir daño,
  barras de PS y EXP animadas, estados, cambios de características, clima, debilitados, subidas de nivel y captura.
- Menús con teclado (los botones del mando, ver «Teclado y opciones») o ratón/dedo: LUCHAR, MOCHILA, POKéMON, HUIR,
  movimientos con PP y tipo, objetos de la mochila y cambio de Pokémon (también el obligatorio al debilitarse).
- Textos de combate en español (`battle/battleTexts.ts`); los nombres de Pokémon, movimientos y objetos salen de los datos.
- Los sprites de Pokémon salen de tu copia de pokeemerald (vía pipeline); fondo, recuadros y la Ball son originales.
- `items.json` (Poké Balls, Pociones, curas de estado, Revivir, Repelentes) lo genera el pipeline.
- Partida nueva: 5 Poké Balls y 3 Pociones. Derrota (provisional): el equipo se recupera al volver al mapa.

### Web: Astro + Tailwind (FASE 6)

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

### Scripts y diálogos (FASE 7)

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

#### Nombres, chica o chico, y audio (FASE 7, segunda parte)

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

### Entrenadores (FASE 8)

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

### Mundo hasta Dewford (FASE 9)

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

### Sistemas de apoyo (FASE 10)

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

### Revisión de arquitectura y extras (2026-12-09)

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

### Movimientos de campo (FASE 11)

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

### Interfaz del jugador (FASE 12)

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

### Historia I, hasta la 3ª medalla (FASE 13)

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

### Web a pantalla completa y menús dentro del juego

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

### Antes de la FASE 14: personajes, inicial, mando y película de introducción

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

#### Todas las especies y sus formas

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

#### Cambios de forma de Hoenn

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

- El teclado y las opciones están en el `README.md`.

### Crianza y guardería (FASE 14) — hecha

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

### Combate avanzado (FASE 15) — hecha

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

### Historia II, hasta la 5ª medalla (FASE 16) — hecha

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

### Arreglos del principio del juego (2026-12-16)

- **La madre con las Deportivas**: no salía a la calle a darlas. Los objetos del mapa se ocultaban según los flags
  antes de `ON_TRANSITION`; en el original se crean después, y ese script es el que la pone delante de casa. Ahora la
  visibilidad se recalcula tras `ON_TRANSITION` (`GameSession.refreshObjectVisibility`).
- **Mote al capturar**: tras la captura se pregunta "¿Quieres ponerle un mote a X?" y se abre la pantalla de nombre
  (también si va al PC, antes del aviso de que se ha enviado).
- **Poké Ball lanzada**: se ve el sprite de la bola que se lanza (`assets/balls/<bola>.png`, cerrada y abierta al
  atrapar o al escaparse el Pokémon) en vez de un círculo dibujado.
- **Borde de los mapas**: fuera del mapa ya no se ve negro, sino el borde de su layout (`border.bin`, los 2×2
  metatiles repetidos como en `GetBorderBlockAt`), por debajo de los mapas conectados.

### Bases secretas (FASE 17) — hecha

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

### Historia III: hasta la 6ª medalla (FASE 18) — hecha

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

### Zona Safari (FASE 19) — hecha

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

### Concursos (FASE 20) — hecha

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

### Historia IV (FASE 21) — hecha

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

### Opciones de pokeemerald-expansion (revisión del 2026-12-21)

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

### Historia V: Liga y post-game (FASE 22) — hecha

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

### Frente Batalla (FASE 23) — hecha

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

### Formas y mecánicas de expansion (FASE 24) — hecha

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

### Audio (FASE 25) — hecha

- **Sintetizador**: los reproductores de efectos del original (la lluvia no corta el sonido del menú), bucles, reverberación,
  paneo, mono o estéreo, y los modos de grito (débil, al caer, eco…) con la música más baja mientras suenan.
- **Mapa**: la lluvia suena mientras llueve y se calla en los menús; la música se apaga antes de cambiar; las llamadas del
  POKéNAV tienen su ventana con el icono que gira; el bardo de Mauville canta (partida `25-mauville-bard`).
- **Combate**: el aviso de pocos PS, los sonidos de cada lado, la experiencia, los botes de la bola y la música de victoria a su
  tiempo.
- **Falta**: nada de esta fase.

### Calidad y publicación (FASE 26) — hecha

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

### Actualización a pokeemerald-expansion 1.18 (2026-12-23)

De `0c7181b26` a `7d5c5cbbe` (225 commits). Datos extraídos otra vez y reglas portadas: qué habilidades se pueden copiar,
cambiar o ignorar, PP de Presión, curaciones, Lanzamiento, Don Natural, Ausente, evoluciones con condición (Feebas ya
evoluciona por belleza), Recogida tras el combate, la IA de entrenadores y el indicador del clima al elegir acción. El
detalle, y lo que queda (menú de información del combate, Comandar: FASE 27), en `CLAUDE.md`.

### FASE 27: mapas que faltan y novedades de expansion 1.18

- **Tanda 1 (islas de evento)**: Isla Sur, Isla Origen, Isla Lejana e Isla Ombligo (28 mapas), con el camino entero: enseñar los
  billetes en el puerto de Calagua (uno, varios a la vez, y el Mapa Viejo con el señor Briney), el viaje y la vuelta. Cada
  legendario con su música y sus tres finales (capturado, debilitado o huido). Lo genérico, en `core`: el puzle de la roca
  (`StepLimitPuzzle`), el Pokémon que se esconde en la hierba (`HideAndSeek`), objetos que estallan (`field.shatters`), sonidos
  repetidos (`specials.soundLoops`), `seteventmon` (con su marca de encuentro fatídico), `MAP_SCRIPT_ON_RETURN_TO_FIELD` y dar un
  billete con sus flags (`giveEventTicket`, acción `event_ticket.give`, que de momento nadie llama). Los datos, en
  `data-pipeline/src/extractors/eventIslands.ts`. De paso: la hierba alta se mueve al pisarla y tapa los pies
  (`overworld/GrassFx.ts`), y chocar ya no cuenta como paso (Zona Safari, S.S. Tidal, hielo fino…).
- **Tanda 2 (salas de conexión)**: los dos coliseos, el Centro de Intercambio, el Rincón de Récords y el Salón Unión se cargan sin
  errores (`apps/web/test/world.test.ts` trata con todo lo que hay en ellos); sentarse a jugar es de la FASE MULTIJUGADOR.
- **Tanda 3 (menú de información del combate)**: con **L** al elegir acción (el recuadro "BATTLE STATUS" lo recuerda): la vista
  general, con una tarjeta por combatiente, y la ficha de cada uno con tipos, estado, objeto y habilidad (los del jugador), los
  cambios de características y los efectos activos con sus turnos y su descripción. Las reglas, en `core`
  (`domain/battle/BattleInfo.ts`: también lo que alarga un objeto del rival, que no se sabe hasta que pasa de cinco turnos); la
  pantalla, en `battle/BattleInfoScreen.ts`; los ajustes `B_INFO_*`, en `GameConfig.battleInfo`. De paso, los iconos de tipo de la
  ficha ya salen cada uno con su color (todos usaban la misma paleta).
- **Tanda 4 (Comandar y Orden Lista)**: Tatsugiri se mete en la boca de Dondozo (`impl/battle/Commander.ts`): no actúa ni le dan,
  ninguno de los dos puede cambiar, y Orden Lista sube una característica según la forma. Su animación también cambia.
- **Tanda 5 (evoluciones con un gesto propio)**: girar sobre uno mismo (`SpinTracker`: hacia dónde y cuánto rato, Milcery) y las que
  pide un script (`tryspecialevo`: Yamask de Galar y Kubfu; ningún script de Esmeralda lo usa). Las evoluciones gastan ya el
  objeto que piden, el que lleva el Pokémon y los de la mochila.
- **Tanda 6 (cierre)**: partidas `27-harbor-tickets` a `27h-evolutions`, pruebas en el navegador y documentación.
- **Falta**: conseguir los cuatro billetes (se decidirá más adelante) y lo que se hace en las salas de conexión con otros jugadores
  (FASE MULTIJUGADOR).

### FASE 28: funciones opcionales de expansion

- **Tanda 1 (base)**: el catálogo de funciones opcionales (`core/src/domain/config/Features.ts`), de qué `#define` sale cada una
  (`data-pipeline/src/extractors/features.ts`), las que van con una flag o una variable del juego, y `?features=` para encenderlas en
  desarrollo.
- **Tanda 2 (quien sigue al jugador)**: el primer Pokémon que puede luchar va detrás del jugador: sale de su Ball al andar, salta los
  bordillos, cruza a pie a otro mapa, va detrás en las escenas, se guarda en bici y en el agua, y contesta según su ánimo (142 mensajes
  y sus movimientos). Opciones: la forma del clima, copiar a los salvajes, el vaivén, la Ball de cada uno y quién puede salir. Y un
  personaje que acompaña (`setfollowernpc`, `createfollowernpc`…), que se guarda en la partida, puede prohibir la bici, volar, nadar o
  bucear, sale por la puerta detrás del jugador y lucha a su lado. Sin opción: evolucionar tras mil pasos el primero (Pawmo, Bramblin,
  Rellor) y los estanques, que ya no son agua de mar (su fondo de combate es el de estanque).
- **Tanda 3 (encuentros salvajes)**: salvajes que se ven y andan por el mapa (salen en la pantalla, seis comportamientos, el errante, el
  del brote y el del sitio de pesca raro, y al chocar empieza el combate), tablas según la hora, dos salvajes a la vez (y el acompañante
  luchando con el jugador), enemigos naturales, salvajes con la IA de los entrenadores, sin encuentros, sin capturar y sin huir, forzar o
  impedir los variocolor, y la pesca en cadena, por amistad, por orillas y por hora. Sin opción, porque faltaban en Esmeralda: el
  **Feebas de la Ruta 119** (sus seis casillas, según la frase de moda) y el **Amuleto Iris** y el cebo, que tiran más veces el variocolor.
- **Tanda 4 (DexNav)**: su pantalla en el menú START, buscar a uno (o al registrado, con R), acercarse despacio
  con A sin espantarlo, lo que se va sabiendo de él según el nivel de búsqueda, el modo detector, la cadena (nivel, estrellas y
  variocolor) y los niveles de búsqueda. Sin opción, porque estaba mal: nadando se va deprisa, como en el original, y buceando no se corre.
- **Tanda 5 (Pokédex HGSS)**: la lista con las barras de estadísticas, INFO, ÁREA, STATS (cría, combate, concursos
  y todos los movimientos), EVO (de quién sale, en qué evoluciona y cómo) y sus FORMAS, GRITO y TAMAÑO, con su tema oscuro. Mejorado
  sobre el original: las formas de Unown salen todas (allí, 13) y los textos largos de EVO no se pisan. En ÁREA, arriba y abajo cambian la hora si
  los encuentros dependen de ella; `pokedex_screen.json` lleva ahora las tablas por mapa (`wild`) en vez de las zonas de cada especie.
- **Tanda 6 (bayas)**: mutaciones, humedad, abonos, malas hierbas, plagas (con su combate), seis etapas, plantas que no se
  secan y las horas, cosechas y colores de cada generación. Distinto del original: con seis etapas la flor va detrás de los capullos (allí se
  la salta y el árbol tarda menos) y echar a una plaga da su premio (allí nadie llama a esa función). Sin opción, porque faltaba o estaba
  mal: plantar una baya hablando con la tierra no hacía nada (`VAR_ITEM_ID` no contaba como variable temporal), y usar desde la mochila la
  regadera (también con el Sudowoodo del Frente) o una baya mirando a la tierra (`itemTargets`).
- **Tanda 7 (mapa e interfaz)**: cartel del mapa de Blanco y Negro con hora, recuadro con el nombre del que habla, escalones lentos, entrenadores que
  no ven, dobles con un Pokémon, reloj de juego, semilla diaria, guardar en la Zona Safari, Pirámide al azar, texto instantáneo y avance
  automático; Treparrocas y Despejar, volar desde el mapa (R), Buscapelea, Zahorí de Rubí Omega y Zafiro Alfa, objetos de las rocas y
  descripción de los objetos. Sin opción, porque estaba mal: **las Poké Balls del suelo no daban su objeto** (`GetItemBallIdAndAmountFromTemplate`
  no hacía nada desde la 1.18; ahora el mapa trae `item`), los argumentos de script separados con un espacio se leían como uno solo (varios
  `applymovement`), los tutores del Frente no enseñaban nada, los movimientos de Mew y el cartel, que ahora sale en cada cambio de mapa salvo en
  las zonas `quietSections`.
- **Tanda 8 (ficha y movimientos)**: IV y EV (con nota o número, por separado o solo en las cajas), teratipo, recordar movimientos huevo, de MT y de
  tutor, tipos que cambian, olvidar MO, MT reutilizables, objetos de evolución desde la mochila, reglas del Pokérus, sin datos de concurso y
  dibujos, iconos y huellas de Game Boy Advance. Sin opción, porque faltaba o estaba mal: cambiar de sitio los movimientos en la ficha (con su
  línea CANCELAR), la ventana STATUS en todas las páginas, el número de cintas, el Pokérus en la ficha y en el equipo (y que los huevos no lo
  cojan solos), el icono de tipo de los huevos, seguir en el Recordador tras aprender uno desde la ficha, el tipo de Teraexplosión y Garrote
  Liana en el menú de combate, la eficacia con los tipos de ahora, las MO no se pueden dar y cinco huellas que salían en el estilo antiguo.
- **Tanda 9 (experiencia y dificultad)**: topes de nivel y de EV, Repartir Experiencia para todo el equipo, dificultad por variable, equipos sacados de un
  grupo, habilidad al azar, sin mochila, sin desmayo y las formas de ser de la IA que no usa nadie (y las de los salvajes listos de nivel 60
  y 80). Sin opción, porque faltaba o estaba mal: los Recios y el Brazal Firme no daban más EV, al nivel 100 no se ganaban, los Pokémon de
  entrenador sin habilidad puesta llevan siempre la primera, la mitad de Repartir Experiencia se hace antes de los multiplicadores, el Amuleto
  Experiencia, que la IA se retire si nada de lo que tiene merece la pena y que sepa que un movimiento de estado no afecta a ese tipo.
- **Tanda 10 (reglas de combate)**: combate inverso, cláusula del sueño, quemadura por frío, equipos de tres, la IA por el jugador, capturar tras ganar,
  combates aéreos, Dinamax y Teraorbe por flags, estadísticas por amistad y la generación de 169 reglas. Sin opción, porque faltaba o estaba
  mal: Retribución y Frustración no miraban la amistad, la Velocidad que cambia a mitad de turno no movía el orden (8.ª), Teletransporte no
  cambiaba de Pokémon, Mofa y Otra Vez duraban al revés según quién actuara antes, la Patada Salto no se estrellaba contra un inmune, Respiro
  no quitaba el tipo Volador, Allanamiento no pasaba el sustituto, Brecha Negra la usaba cualquiera, Escaldar no descongelaba al rival, Vasta
  Guardia y Anticipo fallaban al repetirse, Cambio de Banda y Mismo Destino no, Eructo se podía elegir sin baya, el veneno grave no se
  quedaba en normal al acabar, Calcinación no quemaba gemas y Sellar fallaba sin movimientos en común.
- **Tanda 11 (presentación del combate)**: tipos junto al recuadro, eficacia según la Pokédex, PS del rival en tanto por ciento, qué va a usar el compañero, fondos
  de campo y partículas nuevas, entrada sin deslizamiento, B a HUIR, mensajes de Dinamax y de los movimientos Z sin efecto, datos del rival en el
  menú de información y lo que esperan los textos. Sin opción, porque faltaba o estaba mal: **el combate con pareja del Centro Espacial de
  Algaria no se hacía** (el extractor abría la macro `multi_2_vs_2`, que el motor entiende entera, y la historia seguía como si se hubiera
  ganado), enseñar los dos equipos antes de un combate con compañero y el final del recuadro de dobles con los PS en números. En expansion,
  `B_NEW_HORN_ATTACK_PARTICLE` y `B_NEW_MORNING_SUN_STAR_PARTICLE` no se notan (paleta y dibujo iguales); la primera aquí sí usa su dibujo nuevo.
- **Tanda 12 (Elegir equipo antes de combatir y minería)**: `bringxpicky` (bxpy.c) comprueba el equipo (cuántos, especies y objetos repetidos, prohibidos), enseña los dos equipos con las dos apariencias, deja mirar la ficha de los rivales según la hoja de equipo, la IA de cada entrenador elige a los suyos puntuando cada cruce y el equipo vuelve como estaba (o no, con `bringPick.retainChanges`). El minijuego de minería (mining_minigame.c) entero; en el original un `return` mal puesto deja los objetos siempre en la esquina de su zona y aquí salen en cualquier sitio que quepa. La IA gana las banderas de saber, suponer y predecir. Comprobado en el navegador: la pantalla de elegir (dos páginas, menú, ficha con «???») y la minería hasta el derrumbe.
- **Tanda 13 (Rojo Fuego y Verde Hoja: mapa y movimiento)**: el pipeline lee el decompilado como `FIRERED` (`--version=firered`: tamaños de tileset y atributos de 32 bits propios, entrenadores de `trainers_frlg.party`, avatares de Red y Leaf). Casillas que hacen girar, lados cerrados (`MB_IMPASSABLE_*`), escaleras de lado y con warp, escaleras mecánicas, agujeros e interruptores de Fuerza, hielo de la Cueva Gélida, muebles con su script, carteles que se leen al andar con su marco, ascensores por piso, cubos de basura con dos interruptores, teletransportador, bici única, vistas previas de los sitios, mapas de Kanto y de las Islas Sete, barcos rápidos y la salida del S.S. Anne. De paso, en Esmeralda: los pasos forzados giran y avanzan a la vez (antes, al entrar de lado, solo giraban y se paraban), los lados cerrados y las escaleras mecánicas de sus Centros funcionan, el mapa de la región ya no tiene las zonas de Kanto y las macros de guion que usan otras macros se expanden enteras.
- **Tanda 14 (Rojo Fuego y Verde Hoja: sistemas de juego)**: Zona Safari con cebo y rocas (el salvaje come o se enfada, y cambia lo fácil que es capturarlo) y 600 pasos; los fantasmas de la Torre Pokémon, a los que nadie ataca hasta llevar la Scope Silph, y el Marowak que se descubre; el primer combate comentado por el profesor (sin fallos ni críticos hasta que toca, con su cuadro y el fondo oscurecido) y `trainerbattle_earlyrival` con curación al perder; el anciano que captura un Weedle sin Pokémon propio; la Torre Entrenador (ocho pisos, cuatro retos, reloj, premio y tablón); la guardería de uno solo; tutores con su menú y el del inicial; masajes, encargo de Villa Hermosa, muñecos de Lorelei, club de fans de Azafrán, orden de medallas y Pokédex de Kanto. En los guiones, `loadword` y `callstd` con texto, y los alias `.equ`.
- **Tanda 15 (Rojo Fuego y Verde Hoja: pantallas)**: el compilador de C del pipeline, que hacía las animaciones de combate, ahora hace también pantallas enteras: el copyright y la película con Gengar y Nidorino, la portada con Charizard y los créditos con los paisajes de Kanto, sobre un chip de vídeo con fondos afines. La presentación de Oak completa: guía de los botones, el aventurero con Pikachu, Nidoran♀ saliendo de su bola, chico o chica, el nombre y el del rival, y el jugador que encoge. Salón de la Fama de Rojo Fuego, con la escena de la Meseta Añil antes de los créditos; ficha de entrenador con las fotos del equipo (cuatro tonos) y las pegatinas. De paso: las personas de la pantalla de nombre andan en el sitio, las caras del jugador ya no son fijas de Esmeralda, y las entradas en el Salón de la Fama ya no se cuentan dos veces.
- **Tanda 16 (Partidas y documentación)**: tabla de las funciones opcionales en el README (cerca de 260 y las reglas por generación), con una prueba que obliga a tenerla al día, y una prueba que juega siete mapas y un combate de gimnasio con todas encendidas a la vez y con las reglas de cada generación.

## Pruebas a fondo

- **Tanda 1 (guiones y movimientos)**: se extraen todos los movimientos (faltaban 66 que ninguna especie de Esmeralda aprende, pero que Metrónomo puede sacar) y se hacen los que no tenían efecto: Embargo, Telequinesis, Caída Libre, los Votos juntos (arcoíris, mar de fuego y pantano), Poltergeist, Gas Corrosivo, Superioridad, Desahogo, Celos Ardientes, Canto Encantador, Ruido Psíquico, Bramido Dragón, Hora Feliz y Celebración. Fallos arreglados: los movimientos de Tierra daban a los que flotan con Levitón o Globo Helio; Indefenso no alcanzaba a los que se esconden (Excavar, Vuelo…); en el Frente, al no tener bastantes Pokémon válidos, no decía cuántos de los capturados están prohibidos ni enseñaba la lista.
- **Tanda 2 (reglas de combate)**: los Pokémon de otro entrenador (y los propios conseguidos a mucho nivel) ya pueden **no obedecer** según las medallas: usan otro movimiento, se duermen, se golpean o no hacen nada. Poder Secreto, Adaptación y Camuflaje dependen del campo y del sitio del combate (`battleEnvironments`, con lo de cada generación); Paliza pega una vez por cada uno del equipo; también se evoluciona tras perder; el Dicha (Serene Grace) dobla lo de la Roca del Rey; Último Lugar ordena por velocidad a los relegados. Reglas por generación nuevas: `secretPowerEffect`, `naturePowerMoves`, `camouflageTypes`, `beatUp`, `metronomeMoves`, `sereneGraceBoost`, `badgeBoost`, `obedienceMechanics`, `evolutionAfterWhiteout`, `pressureAllies`, `brickBreak`, `quashTurnOrder`, `snatch` y `rageBuilds`.
- **Tanda 3 (mapa)**: efectos del suelo (`GroundFx.ts`, `groundEffects.ts`): reflejos en estanques, charcos y hielo, que tiemblan y quedan tapados por la orilla (capa `cover` de los mapas con agua que refleja) y caen más abajo desde los puentes altos; huellas, marcas de rueda y de Pokémon, montones de arena, ondas, chapoteos, hierba corta, aguas termales, burbujas y lo que levanta quien cae de un salto. Los personajes se mueven también mientras el jugador anda, y como en el original: los que hacen un recorrido no paran, los que andan o corren en el sitio, los que imitan al jugador en la hierba de la Ruta 119, los entrenadores que se vuelven hacia quien corre cerca y los ninjas escondidos bajo la ceniza o tras un árbol o una roca pintados. Poké Ball junto a la barra de los salvajes ya capturados. Fallos arreglados: **en Malvalanova y en el Barco Abandonado no salían salvajes** (su suelo se leía como una puerta); no se podía entrar en un mapa con un árbol de una baya que comparte dibujo con otra (Pinia, en la Ruta 120); la salida de la Cueva Cardumen es empujando hacia fuera; quien se movía sin rango en el mapa no daba un paso; el fondo del combate en la cumbre de un monte, en la Ruta 113, con tormenta de arena, bajo un puente y pescando; en bici no se pasa por los troncos de Pacífida ni por los puentes de Arborada; los entrenadores vencidos de la Pirámide no deambulaban; y al saltar un bordillo sobre la hierba no salía la hierba.
- **Tanda 4 (objetos y recorrido en el navegador)**: `allItems.test.ts` usa todo lo que se puede usar fuera de combate con quien le hace falta, y `bootstrap.test.ts` comprueba que el arranque de la web pasa todos los métodos del dibujante. Fallos arreglados: con SELECT no hacían nada el estuche de Pokécubos, la Poké Flauta ni los objetos que cambian de forma o fusionan (`useItemOnScreen`), y tampoco avisaba donde no se pueden usar los demás; el destello gris de una escena no se veía (`blendFlash` no llegaba); separar una fusión con el equipo lleno lo decía en español; y los personajes se paran con un cuadro de texto o un menú delante. Vistos en el navegador: reflejos, huellas, aguas termales, ninjas (árbol y ceniza), recorridos, Poké Ball de capturado, Dinamax desde el menú de ataques, estuche con SELECT, Mapa y Buscapelea.

## Todas las reglas de combate, la IA que faltaba, la minería y el museo (2026-12-24)

- **Reglas `B_*` por generación**: las que faltaban (Puño Certero, Ausente, orden de Pareja de Baile, Vínculo, Anticura, Relevo con trampas,
  relevo tras debilitarse a mitad de turno, Conversión 2, confusión tras Golpe, Alboroto, Transformación, Desarme, el clima del mapa, lo que se
  ve al salir…) y las de momento de Champions. Los datos de cada generación (movimientos, tipos y habilidades) los saca `generations.ts` a
  `battle_generations.json`; `RuledData` los cambia por dentro sin recargar. En OPCIONES, BATTLE RULES (`RuleChoice.ts`, `battleRulesOption.ts`).
- **Fallos que salieron, con las reglas de la 9.ª**: Conversión 2 miraba el último golpe recibido; Golpe seguía tras fallar; Alboroto no
  despertaba a nadie; Otra Vez no obligaba hasta el turno siguiente; con Anticura se gastaban las bayas; Potencia Bruta no evitaba el daño de la
  Vidasfera ni paraba Retirada; Truco ataba a quien recibía un objeto de elección; Desarme y Ladrón dejaban los objetos cambiados al acabar;
  Puño Certero gastaba PP; el clima del mapa se podía quitar; los puntos de esfuerzo no se notaban hasta subir de nivel, y al subir varios
  niveles se decía uno a uno.
- **IA**: `AI_FLAG_DEEP_PARTNER_THINKING` (`BattleAi.deepChoice`) y `AI_FLAG_KNOW_OPPONENT_PARTY` (`AiMind.partyKnowledge`; en el original
  tampoco la usa ninguna decisión, solo la ficha de depuración).
- **Minería**: `mining.ownMessageBox`. En expansion la opción está al revés de su nombre: TRUE pone el cuadro propio.
- **Museo de Ciudad Plateada**: `exhibit.open` / `exhibit.close` y `GameDefinition.exhibits`, sin dibujos.

## División en motor y juegos (2026-12-24)

- **Paquetes**: `adapters-phaser` desaparece. Lo genérico es `pokeengine` (con el arranque, `runGame`, y los guardados, que estaban en la web);
  lo de Esmeralda, `pokeemerald`; lo de Rojo Fuego, `pokefirered`. La web solo elige el juego y lo sirve. En las entradas de arriba,
  `adapters-phaser` es hoy `pokeengine`, y `emerald/`, `pokeemerald`.
- **Sin nombres propios en `core` ni en `pokeengine`**: la señora de Lilycove es `Lady`; el puente de Fortree, `swayingBridge`; las Carpas, por
  la instalación a la que se parecen; la Pokédex y el mapa de Hoenn, los regionales; `birch`, `professor`; la escena de Rayquaza pasa a
  `pokeemerald` (`GameDefinition.scenes`); los fondos de combate de los equipos, el Alto Mando y los legendarios (`GameConfig.battleScenes`),
  los protagonistas (`playerGraphics`), las noticias de la tele (`pokeNews.places`) y los mapas del Frente (`frontier.places`) llegan por
  datos. Las partidas guardadas con los nombres antiguos se convierten al cargarlas.
- **Ficheros por capas**: 17 700 comunes en `pokeengine/public` y 1 400 de Esmeralda en el suyo. El catálogo de Pokémon solo lo puede tener el
  motor; con el número regional aparte (`regional_dex.json`), Esmeralda y Rojo Fuego tienen el mismo, byte a byte.
- **Extractor**: escribe en `data-pipeline/out` y `distribute.ts` reparte; los demás juegos solo guardan lo que cambia respecto al motor.
  Extrayendo desde cero salió un fallo de orden: los muñecos y cojines del mapa dependían de los adornos de una pasada anterior.
- **JSDoc** en las 1698 clases, métodos y funciones que no lo tenían.
- **Pruebas que lo vigilan**: `architecture`, `names`, `jsdoc` (motor) y `distribute` (extractor).

## Rojo Fuego (2026-12-28)

- **Contenido**: 417 mapas de Kanto y las Islas Sete, extraídos de `pokeemerald-expansion` leída como Rojo Fuego (`IS_FRLG`). Los exclusivos de
  Verde Hoja comparten hueco al 50 %. Buscapelea, errantes, fondos de combate y músicas: función del motor con los datos de cada juego.
- **Sacado de `pret/pokefirered`** (en expansion no funciona): Memorín, Poké Tele, Tubo MT-MO, Saco Bayas, ayuda con L y R, resumen de la
  aventura y los cuadros de los fósiles.
- **Pruebas**: `kantoStory.test.ts` juega la historia en 46 capítulos, de Oak al Almacén Rocket, y escribe las 21 partidas de prueba; `world`
  habla con todos, lee cada cartel y pisa cada disparador también en Kanto.
- **Fallos que salieron jugándola**: elegir el inicial reventaba (`givemon` con la especie en una variable); las MT y MO que regalan no
  llegaban a la mochila (los guiones las nombran por su número: `machineNumbers`); «ITEMS POCKET POCKET»; no salía la ventana del Pokémon
  (`showmonpic`); y el rival del primer combate usaba su IA normal.
- **Ranuras por juego** (`GameDefinition.saves`): los dos juegos compartían las tres ranuras y guardar en uno habría pisado las del otro.

## Pruebas al azar, de navegador y del Frente entero (2026-12-28)

- **Pruebas nuevas**: los dos juegos jugados al azar con semilla (`randomAnswers*`, `screens.ts`), todas las habilidades y los efectos de
  concurso, los movimientos Z y Dinamax, la IA con cada movimiento, un reto entero en cada recinto del Frente y las Carpas (`frontierRuns`),
  la tele, los adornos, el PC, la guardería y los personajes que cambian de papel. En Chromium, las pantallas que abren los guiones, el título,
  los menús, las escenas del mapa, los objetos de la mochila y lo que pone la página.
- **Fallos que salieron y se arreglaron**: la Carpa de Slateport no dejaba elegir los Pokémon de alquiler ni combatir (desde la división en
  motor y juegos); la tragaperras se quedaba colgada al querer salir; los mapas de pared de Kanto y el manual de las Deportivas no tenían
  texto; el programa de la Torre no decía nada en la tele (`sTVBravoTrainerBattleTowerTextGroup` salía vacío); soltar un grupo del PC en un
  hueco más pequeño podía perder Pokémon.
- **También se arregló**: el dibujo en bloques al cambiar de forma dos veces seguidas en el equipo, y las listas largas que se abren por una fila que
  no cabe (la caja 13 del PC), que no enseñaban la fila marcada.
- **Portada de la web**: se elige entre Esmeralda y Rojo Fuego (`GamePicker.astro`, `games.ts`, `openPage.ts`), con ratón, toque o flechas. El motor
  se descarga al elegir. Al reiniciarse, se sigue en el mismo juego; con «atrás» se vuelve a la portada. Sus textos, en `web-en.json`.

## HeartGold, primera tanda (2026-12-28)

- **Extractor propio** (`data-pipeline/src/heartgold/`): lee los formatos de Nintendo DS (NARC, modelos y texturas de Nitro, matrices de mapas,
  SDAT) y los datos del decompilado. Los 518 mapas en 3D se dibujan desde arriba y se parten en casillas de 16×16; los guiones se
  traducen a las órdenes del motor, y la música, a su sintetizador. Sin tocar `core` ni `pokeengine`.
- **Juego**: portada con Ho-Oh, bienvenida de Oak, chico o chica, iniciales de Johto, 16 gimnasios, Alto Mando, S.S. Aqua, Kanto y Rojo. Parejas de
  entrenadores en combate doble, ascensores, errantes, intercambios y tiendas que crecen con las medallas.
- **Pruebas**: `johtoStory` (99 capítulos, escribe las partidas), `johtoPlaces`, y `world`, `saves` y `scriptCoverage` también en Johto; el extractor,
  con un HeartGold en miniatura inventado.
- **También en Esmeralda**: al empezar partida, las opciones de chico y chica salían a veces con la clave del texto.
- Lo que queda y las dudas, en el `README.md` («HeartGold»).

## Premios del Casino de Azulona (2026-12-29)

- **Pinsir**, el premio que solo daba Verde Hoja (2500 fichas, nivel 18), se añade a los de Rojo Fuego, el tercero por precio. Como siete filas
  no caben encima del mensaje, es una lista con desplazamiento de seis (`ShowScrollableMultichoice`), sin tocar el motor (`lib/sharedPrizes.ts`).
- **Fallo que salió**: el extractor no entendía los `#if` / `#ifdef` de los guiones y dejaba las dos ramas. En el Casino mezclaba las dos versiones
  (quien pedía Dratini se llevaba a Pinsir); en Esmeralda y Rojo Fuego, el aviso del PC nombraba a BILL y a LANETTE a la vez.
- **Y en los menús**: faltaban las opciones con texto `sText_` («NO THANKS», las bebidas de la niña sedienta, los fósiles) y el precio salía
  pegado al nombre («TM134,000 COINS»).

## Rojo Fuego: el color del texto y su tragaperras (2026-12-29)

- **Color del texto según quien habla**: los hombres en azul, las mujeres en rojo, y los carteles y avisos, en el de siempre. Sale del dibujo del
  personaje (`sTextColorTable`) o de la orden `textcolor` del guion. `SpeechColors.ts` en core, `lib/speechColors.ts` en el pipeline.
- **Tragaperras de Rojo Fuego** (`slot_machine.c` de pokefirered): tres rodillos, cinco líneas según la apuesta (de 1 a 3 fichas), las seis
  probabilidades de máquina, la tabla de combinaciones y los Clefairy. ABAJO mete una ficha, R apuesta el máximo, A para los rodillos y B se levanta.
  `LineSlots.ts` en core, `LineSlotsScreen.ts` en el motor y `lib/lineSlots.ts` y `extractors/lineSlots.ts` en el pipeline. No se ha pasado
  `biasCooldown`: en el original se calcula y no cambia nada.
- Las dos son añadidos: un juego sin `speechColors` ni `gameCorner.lineSlots` en su configuración sigue como estaba.

## Vistas previas de los sitios: cuánto tardan (2026-12-29)

- `showMapPreview` acepta `fade` (fotogramas al entrar y al irse); sin él, los 280 ms de antes. El pipeline lo lee de los fundidos de expansion:
  las cuevas entran en 12 y se van en 8; las que ni son cueva ni se funden con el mapa, 12 y 32.

## HeartGold, segunda tanda (desde el 2026-12-29)

En el motor, solo añadidos que Esmeralda y Rojo Fuego no encienden.

- **Torbellino, Golpe Cabeza y Treparrocas fuera del combate.** Casillas nuevas `whirlpool` (navegando no se pasa si no es con el movimiento) y
  `shake_tree`; `field.scripts.whirlpool` y `shakeTree` dicen qué guion sale al mirarlas (`heartgold/fieldMoves.ts`). Lo que cae del árbol lo decide
  `domain/world/ShakeTrees.ts` con la tabla del original (`headbutt.json`): depende de la última cifra del número de entrenador. Treparrocas ya
  estaba en el motor y solo se ha encendido.
- **Ficha con cualquier número de medallas** (`trainerCard.badges`): de ocho en ocho, con izquierda y derecha. La página de Kanto sale al conseguir
  la primera de allí. Los dibujos son los del original, encogidos (`heartgold/cells.ts` lee los dibujos hechos de piezas de DS). También cuentan al
  guardar y en el menú principal.
- **Día de la semana y hora de verdad** (`clock.weekday` y `clock.hour`): los del dispositivo. Antes cada partida empezaba en lunes.
- **Tantos huecos de texto como hagan falta** (`STR_VAR_n`, también en las opciones de un menú; el 4 sigue siendo el texto ya montado) y órdenes
  `getobjectxy` y `getobjectfacing`: dónde está cualquiera del mapa y hacia dónde mira. El extractor ya no lleva la cuenta en variables.
- **El agua, la orilla y las flores se mueven** (`heartgold/waves.ts`, de `data/fldtanime.narc`): cada punto del mapa dibujado recuerda de qué texturas
  animadas depende y cada casilla sale con sus momentos, que anima el `TileAnimator` que ya había. Una hoja de más de 4096 puntos de alto va al doble de ancho.
- **Puentes por encima y por debajo** (`heartgold/bridges.ts`): el tablero va en la capa de arriba y las alturas son las de GBA (4 en las cabeceras, 15 en
  medio, 0 de paso). En el motor, `field.surfUnderBridges` (apagado en los demás juegos).
- **Música de combate de Kanto** (`audio.regionalBattle`, `battleMusic.ts`): en sus mapas y desde que se llega a Ciudad Carmín, como el original.
- **Pokégear: agenda, llamadas y revanchas.** En el motor, un teléfono genérico (`GameConfig.phone`; `domain/phone/Phone.ts`, `PhoneService` y
  `menus/PhoneScreen.ts`): se llama a los apuntados, se ordenan y se mueven, y ellos llaman cada diez minutos como mucho o cuando pasa algo (el huevo, las
  cajas llenas, cada cincuenta capturados…). Lo que dice cada uno son guiones que escribe el extractor (`heartgold/phone.ts`, `phoneScripts.ts` y
  `phoneConfig.ts`). Los entrenadores dan su número al vencerlos, quedan para otro combate y guardan regalos; los líderes quedan en el Dojo.
- **Tren magneto.** Lleva de Trigal a Azafrán y de vuelta (antes no hacía nada), con la película del original: los mismos modelos en 3D, pintados a 240 × 160, sin
  suavizar y con los colores de GBA. Lo que hay detrás vale para otras escenas: el extractor prepara el modelo con su animación (`heartgold/scene3d.ts` y `films.ts`), el
  motor lo pinta (`core/domain/scene3d/Scene3D.ts`) y `GameConfig.films` dice los planos, que lanza `special` con `film.play`.
- **La llegada de Ho-Oh y la de Lugia.** La danza de las bailarinas con la campana flotando, las hojas o las olas, la cámara recorriendo el sitio, la película en 3D
  del original (la de Ho-Oh cambia con la hora) y él bajando del cielo. Con lo mismo se ven las trampas de la guarida del Team Rocket, las alas de colores y la luz del
  faro. En el motor es genérico: `GameConfig.mapStage` (`core/domain/scene3d/MapStage.ts`, `overworld/MapEffects.ts`) y las acciones `map_effect.show`, `map_effect.hide`,
  `camera.pan_to` y `object.descend`; los datos, en `heartgold/mapStage.ts`. Los encuadres y los sitios de las cosas están ajustados a los 240 × 160 de GBA, y la luz de
  los modelos va simplificada.
- **Trajes.** El del Team Rocket, para colarse en su guarida, y el del Pokéathlon (`GameConfig.outfits` y `domain/player/Outfit.ts`): una bandera, sus dibujos de mapa y
  lo que no se puede hacer con él puesto (con el del Team Rocket, ni bici, ni caña, ni volar, ni escaparse). Los guiones preguntan cómo va el jugador con `player.look_state`.
- **Casino con Voltorb Flip.** El juego de levantar cartas, con sus ochenta tableros, sus niveles y sus marcas. En el motor es genérico
  (`GameConfig.gameCorner.flipCards`, `domain/gamecorner/FlipCards.ts` y `overworld/FlipCardsScreen.ts`). Las dos pantallas de DS van en una: el tablero, con las cartas
  más juntas para que quepa en 160 de alto, y al lado las fichas y los botones; las marcas se abren con SELECT. En el monedero caben 50 000 fichas. Todas las máquinas
  de los casinos llevan a él, como en la versión inglesa.
- **Concurso de Captura de Bichos.** Martes, jueves y sábados: se entra con un Pokémon, 20 Balls y 20 minutos de los de verdad, y al acabar (tiempo, bolas,
  derrota o RETIRARSE) se juzga lo capturado contra cinco rivales. En el motor es genérico y va por `GameConfig.catchContest` (`domain/catchContest`, acciones
  `catch_contest.*`); en el combate, el sitio de la mochila es para lanzar la bola. El cambio de un capturado por otro se pregunta en el cuadro del combate y no en
  una pantalla con las dos fichas. De paso: los mapas cuya cabecera lleva una coma detrás (solo el Parque Nacional) no hacían nada al entrar.
- **Bonguris y las Balls de Kurt.** Los 31 árboles dan uno al día: en el mapa hay dos dibujos en el mismo sitio, el vacío y encima el del fruto, que se quita
  al cogerlo (bandera `FLAG_DAILY_APRICORN_<n>`). Los Bonguris van en la mochila, como en los juegos de GAME BOY; la Caja Bonguris los enseña, y a Kurt se le
  elige de cuáles y cuántos (`specials.collection`: `items.look`, `items.choose` e `items.total`). No se ve el fruto saltar hasta el jugador ni temblar el árbol.
- **Los ahorros de mamá.** En el motor, `GameConfig.savings` (`domain/savings/Savings.ts`): parte de cada premio va a un bote, con el que se compra lo que
  diga el juego. Mamá guarda la cuarta parte, llama cuando compra algo y lo da el repartidor de las tiendas; en casa se mete y se saca, cifra a cifra. Su
  número está siempre en la agenda, como en el original (antes no salía).
- **Radio del Pokégear.** En el motor, una radio genérica (`GameConfig.radio`; `domain/radio/Radio.ts`, `RadioService`, `menus/RadioScreen.ts` y
  `radioReel.ts`): un dial con emisoras que se cogen con ruido al lado de su sitio, programas que se turnan cada hora, anuncios, y música que sigue
  sonando al guardarla hasta que cambia la del mapa. El extractor (`heartgold/radio.ts`) saca los once programas con sus condiciones. La marcha y la
  nana hacen lo que las flautas; las músicas de Hoenn y Sinnoh cambian los salvajes (`EncounterTable.broadcasts`); la Poké Flauta despierta a
  Snorlax (`radio.playing`), y la contraseña de Buena vale para la Tarjeta Azul. El dial es de los juegos de GAME BOY: en DS se arrastraba con el lápiz.
- **Pantalla del nombre**: el dibujo del protagonista usa la medida que dice el índice de personajes (los de HeartGold son de 32 de ancho).
- **La película de introducción.** En el motor hay un guion gráfico genérico: capas con su dibujo, su escena en 3D o su color, que se mueven, se ven por una
  ventana y se cierran en círculo (`core/domain/cinema/Storyboard.ts` y `pokeengine/cinema/StoryPlayer.ts`). El de HeartGold (`heartgold/introMovie.ts`) sigue
  los tiempos de las cinco escenas del original, a una sola pantalla: en cada momento se ve la que lleva lo importante, y las dos manos con su Poké Ball
  van una encima de otra. Las partículas de los iniciales se echan a andar y se pintan al extraer (`heartgold/particles.ts`). Se salta con A o START después
  de los derechos. No está el destello del sol que en DS ocupaba la pantalla de arriba al final.
- **Los mecanismos de los gimnasios.** El motor tiene «máquinas de mapa» (`core/domain/world/MapMachines.ts` y `pokeengine/overworld/MachineLayer.ts`): cosas
  grandes que están en uno de varios sitios según una variable, abren y cierran casillas y pueden llevar encima al jugador; y «destellos», que se encienden al
  chocar con una casilla o al pisarla. Van dentro de los datos de cada mapa, así que Esmeralda y Rojo Fuego no los tienen. En HeartGold (`heartgold/machines.ts`):
  el ascensor de Pegaso, las arañas y los interruptores de Azalea, la cascada y la manivela de Cianosa, las tres plataformas sobre la lava de Endrino (el
  extractor calcula todos los sitios a los que puede llegar cada una, `platforms.ts`), los cubos y las verjas de Carmín, los muros invisibles de Fucsia y las
  flechas de Verde. A las médium de Iris se les apaga la vela al vencerlas. Los dibujos salen de los modelos en 3D, pintados como el resto del mapa.
- **Los fotógrafos y el álbum.** Cada foto guarda la escena y no un dibujo, como el original: el sitio, el equipo (o el líder con el que se posa y el primer
  Pokémon) y la fecha; al mirarla se vuelve a montar en su mapa (`core/domain/photos/Photos.ts`, `PhotoService.ts` y `pokeengine/overworld/PhotoScreens.ts`).
  Los 93 sitios salen de `photo_data.json` (`heartgold/photos.ts`, `GameConfig.photos`). El álbum está en el PC del jugador cuando hay alguna foto: 36, en tres
  hojas de la libreta del original, y se pueden ver, cambiar de sitio y borrar. En DS el pie de la foto salía en la pantalla de arriba; aquí, en una ventana.
- **Los sellos de las Poké Balls.** Se consiguen con los guiones que los dan (la granja de la Ruta 39 y quien regala tres al azar) y se pegan en doce cápsulas desde
  el PC del jugador (BALL CAPSULES): hasta ocho por cápsula, en el sitio que se quiera, con la mano y la cruceta en vez del lápiz táctil. Se puede probar, poner a un
  Pokémon, quitársela y cambiarlas de sitio (`core/domain/seals/Seals.ts`, `SealService.ts` y `pokeengine/overworld/SealCaseScreen.ts`). En el combate, la bola
  suelta los sellos en vez de sus partículas (`pokeengine/battle/SealFx.ts`), también las de los rivales que llevan cápsula. Lo que suelta cada uno se pinta al
  extraer con las partículas del original (`heartgold/seals.ts`). Al dejar al Pokémon en una caja se le quita. La tienda de sellos no la usa ningún guion.
- **La Zona Safari a gusto del jugador.** Seis huecos y doce zonas, que se cambian de sitio o por otra desde el tablero del vestíbulo. El extractor pinta las doce
  zonas en la misma hoja (`heartgold/safariZone.ts`, con lo que asoma de la zona de debajo en sus últimas filas) y el motor monta el mapa al entrar
  (`core/domain/world/MapBlocks.ts`). Se ponen hasta treinta objetos por zona, que atraen a otros Pokémon, más cuantos más días lleven
  (`core/domain/safari/SafariAreas.ts`, `SafariAreaService.ts` y `pokeengine/overworld/SafariAreaScreens.ts`). El guarda llama con su segunda prueba, con los lotes
  de objetos y cuando hay Pokémon nuevos. No se cuentan los pasos. Jugar en la zona de un amigo queda para la fase multijugador.
- **El Frente Batalla.** Las cinco instalaciones, en individual y en dobles, con aliados en la Torre, sus rachas, sus puntos, sus jefes, descansar y seguir otro día, las
  tiendas de puntos y el juez de los genes. Las salas no son mapas del original, sino escenas: el extractor pinta cada una (`heartgold/rooms.ts`), lee sus guiones, que van en
  otro lenguaje (`roomScripts.ts`), y los traduce a los del motor (`roomTranslate.ts`). Las reglas están en `core/domain/challenge` y `core/application/challenge`, y se
  llaman desde los guiones con la orden `challenge`; los datos, en `challenges.json`, que solo tiene HeartGold. La tabla de la Mansión y la ruleta, en
  `pokeengine/menus/ChallengeBoards.ts`. Pruebas: `johtoFrontier.test.ts` y `test-browser/frontier.test.ts`.
- **Las preguntas de sí o no de los guiones.** En HeartGold la pregunta va aparte del texto y el motor la daba por contestada que sí sin enseñarla: las pruebas de
  partida no lo veían porque contestan ellas. Ahora sale el menú (`GameConfig.askAfterText`; apagado en los otros juegos).
- **El Pokéathlon.** Las cinco copas y la Suprema, con sus diez pruebas jugadas con los botones, los equipos rivales, los premios y la ceremonia; las medallas, los récords,
  los trofeos y las salas que se abren con ellos; las estatuas de los campeones; las dos tiendas de puntos; y el zumo de Bonguris, comprado en su puesto o hecho andando con la
  batidora de la Caja Bonguris. Las reglas de cada prueba están en `core/domain/athletics` (cada `step` es un fotograma) y las lleva `AthleticsService` con la orden de guion
  `athletics`; se pintan en `pokeengine/menus/AthleticsField.ts` y `AthleticsScreens.ts`, y los datos van en `athletics.json`, que solo tiene HeartGold. Pruebas:
  `johtoAthletics.test.ts` y `test-browser/athletics.test.ts`.
- **Los precios de los mostradores del Frente Batalla** no se veían en la lista; ahora salen a la derecha.
- **Lo de Plata, en la misma partida.** Los Pokémon salvajes que solo salían en SoulSilver comparten hueco al 50 % con los de HeartGold (`heartgold/encounters.ts`). Los legendarios
  de las dos versiones están todos (`heartgold/bothVersions.ts`, que cambia los guiones antes de traducirlos): Don Pokémon da los dos orbes, la puerta de la Torre Oculta lleva
  primero a Kyogre, después a Groudon y al final a Rayquaza, y Máximo suelta a Latias y a Latios. La orden `movewarp` del motor cambia de sitio una entrada del mapa.
- **Personajes que son modelos en 3D.** En unos veinticinco mapas (la Torre Radio, el cuartel del Team Rocket, el Alto Mando, las Ruinas Alfa…) salía un bebé donde iba una puerta, una
  caja, un libro o un agujero, y las barreras de los controles no se veían. Ahora se pinta su modelo (`heartgold/modelPeople.ts`).
- **Los encuentros cambian con la hora** (`encounters.byTime`): no estaba encendido y los Pokémon nocturnos no salían nunca.
- **La Pokédex.** El ÁREA enseñaba el mapa de Hoenn; ahora, los de Johto y Kanto, que se cambian con SELECT (`regionMaps` de `pokedex_screen.json`). La valoración del Prof. Oak ya no
  cuenta a los singulares.
- **La máquina de curar.** La pared del piso de arriba tapaba la máquina y su pantalla en los Centros Pokémon; ya se ven. Las bolas se ponen en ella, en el sitio y al ritmo del original
  (`heartgold/ballMachines.ts` y `places`, `offsets` y `pace` de `ballMachines`), y también en el pedestal del Salón de la Fama. El jugador deja sus Poké Balls en el mostrador y las recoge
  (paso de movimiento `hand_over`).
- **Lo que la gente hace con los Pokémon.** Estaban en los mapas pero no hacían nada: la guardería de la Ruta 34, el borrador, el recordador y los maestros de movimientos de
  Endrino, los intercambios, el Spearow con carta y el Shuckle prestados, los fósiles del museo, las formas de Rotom y de Deoxys, las cintas, los masajes de amistad y las casas que
  preguntan por el sexo, el tipo o el Poder Oculto. El motor tiene una orden de guion nueva, `mon <función> <variable> <argumentos>` (`core/application/pokemon/MonOrders.ts`), y el
  extractor las traduce a ella (`heartgold/monScripts.ts`). Pruebas: `monOrders.test.ts`, `monScripts.test.ts` y `johtoMons.test.ts`.
- **Los puzles de las Ruinas Alfa y sus salas ocultas.** Cada cámara tiene su puzle de dieciséis piezas que se cogen (A), se giran (L y R) y se dejan en su sitio; al
  resolverlo se abre el suelo. En la pared del fondo se lee una palabra en letras Unown, y la sala de detrás se abre con la Cuerda Huida, Destello, una Piedra Agua o llevando a
  Ho-Oh. En el motor: `domain/puzzle/TilePuzzle.ts`, `overworld/TilePuzzleScreen.ts`, las acciones `tile_puzzle.open` y `plaque.show` y `field.spotReactions` (un objeto o un
  movimiento que en una casilla lanza un guion). De paso, los guiones que preguntan si alguien acompaña al jugador ya no leen lo que quedara de la pregunta anterior: algunos se
  cortaban. Pruebas: `tilePuzzle.test.ts` (core, extractor y navegador) y `johtoRuins.test.ts`.
- **Lo de cada día y las tarjetas de rascar.** Apariciones masivas (veinte sitios; las cuenta la radio), pesca nocturna, los Unown salvajes solo con las letras de los puzles
  resueltos, la lotería, los récords de tamaño de los Magikarp, la Casa del Entrenador (combate a nivel 50 con el equipo prestado), el tutorial de captura, las frases de moda y el
  diploma. Algunas cosas de «una vez al día» no se renovaban nunca: sus banderas llevan ahora nombre de diarias. En el Frente, las tarjetas de rascar: tres por punto, se rascan tres
  casillas de nueve con el cursor. En el motor: `domain/world/Swarms.ts`, `domain/world/LetterWilds.ts`, `domain/gamecorner/ScratchCards.ts`, `overworld/ScratchCardsScreen.ts`, la
  orden `friendlybattle` y la acción `scratch_cards.play`. Pruebas: `johtoDaily.test.ts`, `swarms.test.ts` y `scratchCards.test.ts` (core, extractor y navegador).
- **Repaso de los guiones de Johto.** Las máquinas de récords del Frente dicen la racha de ahora y la mejor. Fallos encontrados y arreglados en el extractor: más de cien guiones
  daban cuatro unidades en vez de una (tomaban la cantidad por el número de un objeto); los objetos que pasan por dos variables (Piedra Lunar de los Clefairy, Lago de la
  Furia) salían con el número de la DS; y había nombres sin valor (MT Explosión de la Ruta 5, los palos del Farfetch'd, el resultado de Sudowoodo, los bolsillos).
  `johtoScripts.test.ts` vigila que no vuelva a quedar ninguno y `johtoPlaces.test.ts` juega el baile de los Clefairy.
- **Interiores de Johto y Kanto sin torcer (HeartGold).** Al poner el suelo de cada casilla en su sitio, lo que tocaba dos alturas salía deformado: paredes junto a una
  escalera (la casa del protagonista, la Torre Radio), columnas (gimnasio de Ciudad Malva), arcos (el de Trigal), escaleras mecánicas y vitrinas. Ahora esas piezas suben
  enteras (`heartgold/pieces.ts`) y las cuestas que acaban en el aire no cuentan. Comparados los 518 mapas de antes y de después: cambian 131, todos de interior (y la guarida Rocket y el Faro de Ciudad Olivo).
- El menú START de HeartGold no lleva las explicaciones de Rojo Fuego: con ocho opciones no caben.
- **Vistas en pantalla las funciones que solo tenían tests:** combate aéreo, la IA jugando por el jugador, elegir equipo y combatir, volar desde el mapa, Oak con la chica y los
  créditos de Rojo Fuego hasta THE END (`test-browser/optionalScreens.test.ts`).
- **Combate, varias cosas que no eran como en expansion** (salieron al escribir pruebas): Viento Afín no activaba Surcavientos ni Energía Eólica de los de su lado, y a un salvaje con
  Ventosas, Perro Guardián o Arraigo se le echaba con Rugido (tampoco se decía por qué aguantaba con Arraigo). Pruebas nuevas de los casos raros: `battleCorners.test.ts`,
  `battleBag.test.ts`, `frontierCorners.test.ts` y `lady.test.ts` (core), y `rareRoutines.test.ts`,
  `rareCommands.test.ts` y `rareScripts.test.ts` (web). Con las protecciones: Amago, Golpe Umbrío y los demás que las atraviesan no las quitaban ni lo decían, y sí los paraban Vasta Guardia y
  Anticipo; Escudo Tatami no hacía nada; Truco Defensa podía fallar al repetirse; el último en moverse podía protegerse; Llama Protectora paraba también los de estado; y las que cubren a todo el
  lado decían el texto de protegerse uno. Con Lanzamiento: la Flecha Venenosa no envenenaba, las hierbas no hacían efecto y Polvo Escudo y la Capa Furtiva no lo paraban. Las semillas
  de campo y Mimetismo solo reaccionaban si el campo lo ponía una habilidad, no un movimiento (`battleGear.test.ts`; la IA, en `aiCorners.test.ts`). `setwildbattle` ignoraba al segundo salvaje
  (species2, level2, item2): ahora el combate es doble. Los menús raros del combate, en `battleMenus.test.ts`. Al escribir
  una carta salía el título «PROFILE» y no lleva ninguno (`itemCorners.test.ts`). Más pantallas y rincones con pruebas: `mapCorners`, `sceneCorners`,
  `partyCorners`, `storageMenus` (Chromium), `proxies` (motor) y `ccCorners` (extractor).
  `missingData` habla con todo el mundo faltando cada vez un dato distinto: se sigue o se dice cuál falta. Y reglas sueltas en `moveCorners`, `worldRules`,
  `breedingCorners`, `tileSteps` (núcleo) y `bagCommands` y `escalators` (partida entera).
  `turnCorners` son los rincones del turno; `quietServices` (la tele, el cuentacuentos, el apostador del Frente, las llamadas) y `loneOrders`,
  las órdenes que solo usa algún guion suelto. `runnerCorners` juega sin alguna pantalla (`without` en `harness.ts`) y prueba la Fábrica, los aprendices y la
  Cueva Insular; `extractRun` y `commands`, las órdenes de extraer y validar.
  `roulette` tira la ruleta miles de veces; `wildCorners`, el DexNav cuando algo sale mal y el Ditto que copia a un salvaje;
  `searchAndCasino` (Chromium), el buscador de la Pokédex y el casino.
  `battleExtras` sacó dos fallos: **Danza Lunar no hacía nada** (desde expansion 1.18 tiene efecto propio) y **la Hierba Copia subía siempre 1**
  en vez de lo que hubiera subido el rival. Ahora una prueba usa todos los movimientos y falla si alguno se queda sin efecto.
  `runnerRest` y `stepCorners` (e2e): la Villa, el Domo, los reporteros, la bici, Golpe Roca, el PC lleno, la tragaperras de líneas, las baldosas,
  las puertas giratorias, las rocas que caen y los carteles. `smallCorners` y `ruleCorners` (core): reglas sueltas del dominio.
  `battleOddities` (core): Dinamax con sustituto, trampas de acero, Pulpoceración y Poder Oculto antiguo. `missingFiles` (pipeline): si al
  decompilado le falta un fichero, el extractor lo dice y sigue. `askTheGame` y `towerWalks` (e2e): las consultas de las
  pantallas, y los entrenadores de la Villa y de la Pirámide, con su salida. `brokenReads`: con una lectura
  rota (objetos, mapas, frases, bayas…) se habla con todos los personajes de todas las partidas y nada se para. `dexnav`: R, el detector y las cuevas.
- **MT y tutores para cualquier juego (2026-12-30).** `species.json` trae todo lo que se le puede enseñar a cada especie según expansion (antes, solo lo de las MT de Esmeralda) y cada juego
  se queda con lo de sus máquinas y tutores al cargar (`taughtHere`). En HeartGold ya aprenden las 33 máquinas que no aprendía nadie, y enseñan los tres tutores del Frente (`moveTutors`,
  `mon tutor_*`), que además no decían sus frases. Esmeralda y Rojo Fuego enseñan exactamente lo mismo que antes. Pruebas en `machines.test.ts`.
- **EVENTOS y una sola partida (2026-12-30).** El motor tiene un menú EVENTS con los eventos especiales que traiga cada juego (`GameConfig.specialEvents`): los billetes de las islas, el huevo de
  Pichu con Surf y la Cueva Cambiante, que ya tiene sus nueve tablas (`encounterSets`). Los reparte el personaje de los Centros Pokémon, con los guiones del original (los de Rojo Fuego salen de
  `pret/pokefirered`). Cada juego pasa a tener una partida, como el original; si la suya está vacía y había otra en las ranuras de antes, se copia la más reciente sin borrar ninguna. Además: en
  Esmeralda se navega por debajo de los puentes, con sus salvajes; el cuentacuentos de Malvalona pregunta; y el ÁREA de la Pokédex de Rojo Fuego usa sus mapas. Pruebas en `specialEvents`, `saveSlots`, `waterBridges` y
  `itemCorners` y `dexArea` (Chromium).
- **Eventos de HeartGold y `givemon` completo (2026-12-30).** El repartidor de las tiendas entrega la Piedra Misteriosa, un Pichu variocolor, Celebi, Shaymin y los dos Arceus, y con ellos salen las
  escenas del original (Latios, Pichu Picoreja, Giovanni, la Gracídea y las Ruinas Sinjoh). `givemon` lee todos los datos de expansion: antes solo miraba la especie y el nivel, y el Castform del
  Instituto Meteorológico venía sin su Agua Mística. Pruebas en `giftMon`, `gifts` y `johtoEvents`.
- **Detalles de HeartGold (2026-12-30).** Las cuatro porterías de la prueba de la pelota, cada una girada a su esquina; las estatuas de la sala de la amistad, de piedra (`stone`) y con su Pokémon:
  tomaban el dibujo antes de que el guion lo pusiera y salía otro personaje. El gimnasio de Iris, a oscuras, con luz alrededor de cada vela (`lights` del mapa, `LightLayer`). Los dos de la guardería pasean
  por el jardín (`pen`: un cercado por el que se mueven aunque el suelo sea macizo). El marinero del S.S. Aqua se gira hacia quien viene del barco (orden `camefrom`). La carta del Spearow se lee
  (`letter`). Todo son añadidos del motor que los otros juegos no usan. Pruebas en `johtoLooks` (Chromium), `johtoMons` y `johtoPlaces`.
- **El Frente Batalla de HeartGold, con su presentación (2026-12-30).** Cada jefe entra con su franja, el «VS», su retrato y su nombre, como en el original (transición `showcase`; `Trainer.showcase` y
  `ChallengeData.brainShowcases` dicen los dibujos). Las partículas de las salas se pintan al extraer y las sueltan los guiones con la orden `particles` (`ParticleFx`): el estallido con el que llega
  Thorton, las luces de la máquina del arcade, los destellos del Castillo y los de la Mansión. Los récords salen en su pantalla, con la ventana del Frente de Esmeralda: la racha y la mejor marca, los
  cambios de la Fábrica, los puntos del Castillo y, en la Mansión, los de cada Pokémon. Pruebas en `johtoFrontier` (Chromium), `challengeRecords`, `challengeService` y `challengeShows`.
- **Las contraseñas de Primo (2026-12-30).** EVENTS dice las cuatro palabras de cada premio para la partida guardada, y Primo las pide de dos en dos, como en el original: ocho fondos de caja y tres
  huevos. La cuenta es la de `primo_password.c`, pero con las palabras del chat fácil de GBA, así que las contraseñas de un cartucho no valen aquí. Los fondos de regalo son un añadido del motor
  (`wallpapers.bonus` y `bonusWallpapers` de la partida). Pruebas en `passwords` (core y pipeline) y `johtoPasswords` (e2e y Chromium).
- **Las escenas del Pokémon que sigue al jugador en HeartGold, y las hojas brillantes (2026-12-30).** Al hablarle hace lo mismo que en el original: 2.598 reglas miran cómo está (PS, estado, naturaleza,
  amistad, ánimo, lo que lleva) y dónde (mapa, casilla, hora, tiempo, gente cerca, objetos escondidos) y eligen una de sus 1.023 escenas, con sus gestos, bocadillos, gritos, textos y preguntas
  (`FollowerTalk`, `follower_talk.json`; función del motor `followers.scenes`, apagada en los otros juegos). Su ánimo se guarda y se le pasa andando. Algunas dan accesorios de la Caja Moda
  (`Wardrobe`, `wardrobe.json`) y otras, una hoja brillante: se ven en su ficha, y con las cinco el amigo de Pueblo Primavera hace la corona y da el diploma, en la pantalla del de la Pokédex.
  **Arreglado de paso:** el diploma regional de Rojo Fuego y el de HeartGold decían HOENN. Pruebas en `followerTalk` y `wardrobe` (core y pipeline) y `johtoFollower` (e2e y Chromium).
- **La Caja Moda (2026-12-30).** En el estudio del subterráneo de Ciudad Trigal se viste a un Pokémon del equipo con hasta diez accesorios y uno de los fondos, y la foto queda en el marco del jugador
  con una palabra del chat fácil de título. En la DS se arrastra con el lápiz; aquí se elige en una lista y se coloca con la cruceta: SELECT lo pasa por detrás del Pokémon o vuelve a mover lo ya
  puesto, y L y R cambian entre accesorios y fondos (`DressUpScreen.ts`, `Wardrobe.photos`, orden de guion `wardrobe`). Pruebas en `wardrobe` (core y pipeline) y `johtoFashion` (e2e y Chromium).
- **La voz de Chatot (2026-12-30).** Cháchara, en el menú del equipo, graba un segundo con el micrófono, y Chatot grita con eso en el mapa y en los combates (en la Pokédex, no). Se guarda en la
  partida como en la DS: 2.000 muestras de 16 niveles (`VoiceCry.ts`, `voiceCry`; orden de guion `voicecry`), subidas al máximo porque el micrófono del navegador da poco volumen; si no se oye nada, no
  aprende nada. Se olvida al dejar al último Chatot en la guardería. Lo que confunde el ataque sigue siendo lo de expansion (100 %), no lo de la DS, que dependía de la voz. Pruebas en `voiceCry` (core y
  Chromium), `recordSecond` (Chromium, con un pitido de verdad), `johtoChatot` y `fieldMoves`.
- **Las cuevas de HeartGold, derechas (2026-12-30).** Una pared que pasa por suelos a distinta altura se corta por sus bordes y cada trozo se levanta desde el suyo (`heartgold/cuts.ts`), así que ya
  no sale inclinada junto a las cataratas. Se hace en catorce cuevas elegidas mirándolas una a una (`CUT_CAVES`); las casillas no cambian, solo el dibujo. Y en la Zona Safari, lo que asoma de una zona
  por los lados (las copas de los árboles) se ve en la de al lado: `MapBlocks.sides`, como `seams` para lo de debajo. Pruebas en `cuts`, `safariZone` y `safariAreas`.
- **Combates que empiezan con algo puesto, y Pokémon dominantes (2026-12-30).** De expansion: `setstartingstatus`, `settotemboost` y sus atajos `totemboost_*`, y «Starting Status» en `trainers.party`.
  Se pide con `BattleSetup.opening` (`BattleOpening.ts`) y lo pone `OpeningEffects.ts` antes de que actúen las habilidades de salida: campos, zonas, Viento Afín, lo de los Votos, trampas (que hieren ya a
  los primeros) y clima, por unos turnos o para siempre. Un combate que así ya queda decidido se cierra como cualquier otro (`ExecuteBattleTurnUseCase.settle`). Las órdenes que ningún juego del original
  usa van en `MoreOrders.ts`. Pruebas en `battleOpening` (core y web), `battleInfo` y `startingStatuses`.
- **Pokémon por guion (2026-12-30).** De expansion: entrenamiento extremo (`hyperTrained`, `trainedIvs`: cuenta como 31 sin cambiar los IV), Gigamax, teratipo, naturaleza de menta, habilidad, estado y PS,
  Pokédex, `checkspecies`, IV y EV en textos, `createmon` (para el jugador o para el rival, también dos), `setwilddoubleflag`, `pickpartymon` y códigos escritos (`secretCodes`). `chooseboxmon` ya aparta también a
  los que no pueden olvidar, recordar o evolucionar. En `MonOrders.ts` y `MoreOrders.ts`; pruebas en `hyperTraining`, `monOrders` y `customMons`.
- **Órdenes de guion sobre el mundo (2026-12-30).** De expansion: la hora, el azar (`RandomPools.ts`, con las reglas de cada juego), posiciones, casillas por rectángulos, menús al vuelo, el PC de objetos,
  apariciones masivas, `cant_see`, `warpteleport`, `forcesave`, combates en pareja por partes y `ai_vs_ai_battle`. Las que solo traducen argumentos van en `MoreOrders.ts` y las que hacen algo, en
  `WorldOrders.ts`. `hideplayer` no hacía nada: ahora esconde al jugador al subir a un barco. Pruebas en `worldOrders` (web) y `randomPools` (core y pipeline).
- **Puertas que se abren (2026-12-30).** De expansion (`field_door.c`): suenan y se abren al entrar, se cierran detrás del jugador y, al salir, ya están abiertas y se cierran; por una boca de cueva se
  sale andando igual, sin puerta. El pipeline saca sus dibujos con los colores de cada mapa (`lib/doors.ts`, `assets/doors`), `Doors.ts` decide y `DoorLayer.ts` las pinta. También las órdenes `opendoor`,
  `closedoor`, `setdooropen`, `setdoorclosed`, `waitdooranim`, `warpdoor` y la puerta doble del pasillo por parejas (`field.twinDoor`). Pruebas en `doors` (core, pipeline, web y Chromium).
- **Frases de los entrenadores en mitad del combate (2026-12-30).** De expansion (`trainer_slide.c`): el rival o el compañero entra, dice algo y se va, en 25 momentos y una vez cada uno. Los textos van por
  entrenador en `data/trainer_slides-en.json` de cada juego (`id`, o `id@hard` en otra dificultad; también compañeros y rivales del Frente) y se unen al cargar (`withSlides`). Cuándo toca lo decide
  `SlideCues.ts` y lo enseña `BattleScene.trainerSpeaks`. Expansion no trae ninguna escrita; HeartGold sí (al salir su último Pokémon y al quedarle la mitad de PS). Pruebas en `trainerSlides` (core, pipeline y Chromium).
- **IA propia de cada juego (2026-12-30).** De expansion (`setdynamicaifunc`, `setdynamicswitchaifunc` y `setdynamicmonchoiceaifunc`): el juego registra sus funciones en `GameDefinition.battleAi` (`CustomAi`) y
  un guion pide una, por su nombre, para el próximo combate. Ven lo mismo que la IA (`AiSituation`), no más. Pruebas en `customAi` (core) y `battleOpening` (web).
- **Varias zonas Safari, árboles de frutos y tiendas con condiciones (2026-12-30).** De expansion. Safari (`SafariZones.ts`): `safari_enter <zona>` empieza con las reglas de esa zona, `safari_exit` lleva a su
  salida y `getactivesafari` dice en cuál se está; una zona puede no dejar escapar, echar a la entrada si caen todos o combatir con el equipo propio. Árboles (`FruitTrees.ts`): dan frutos una vez al día
  (`ApricornTreeScript`). Tiendas (`ShopCriteria.ts`): venden según medallas, banderas o variables. Pruebas en `rareRoutines`, `treesAndShops` (core y web), `safaris` y `fruitTrees` (pipeline).
- **Reglas por generación fuera del combate (2026-12-30).** De expansion, 33 ajustes que antes llevaban un valor fijo (`mechanics.*`, `FieldRules.ts`): correr bajo techo, veneno al andar (`FieldPoison.ts`), menú y botón B
  de las cajas, Sincronía y demás habilidades del primero, crianza, evoluciones, EV, repelentes, pesca y movimientos de concurso (por `battle_generations.json`). Y sueltos: comederos y capturas críticas del Safari,
  menú de repelentes, 1 PS de base, metros y kilos, y huecos de la Pokédex. Al hacerlo salieron cuatro fallos, ya arreglados: las evoluciones por amistad no pedían ninguna (se extraían con 0 en vez de 160), los
  legendarios no traían sus tres IV perfectos, Kadabra no evolucionaba con la Piedra Eterna y al evolucionar a nivel 1 se aprendían los movimientos de nivel 1. Pruebas en `fieldRules` (core, web y Chromium).
- **Combates grabados, luces de noche y todo lo común en el motor (2026-12-30).** De expansion. Los combates del Frente se graban (`RecordedBattleUseCase.ts`, `BattleRecord.ts`: lo que se enseñó, unos 75 KB) y se
  vuelven a ver en el Pase Frontera. `dynmultistack` enseña al lado el objeto o el Pokémon marcado. De noche se encienden las luces que tenga el mapa (`NightLights.ts`, `NightLightLayer.ts`). El pipeline saca
  todas las canciones, los personajes, los objetos y las fotos aunque ningún juego los use, así que lo que estaba solo en Rojo Fuego ha pasado al motor. Ajustes nuevos: `overworld.restlessPokemon` y
  `overworld.shadowIntensity` (las sombras iban más oscuras que en expansion). Pruebas en `recordedBattle`, `pictureMenus`, `restlessPokemon`, `nightLights` y `engineComplete`.
- **La prueba de las tragaperras y el micrófono de Chatot (2026-12-30).** La de las tragaperras fallaba por el azar de la propia prueba, no por el juego: ahora la jugada va fijada. El micrófono se prueba en
  Chromium con el falso que trae el navegador (`recordSecond`); con uno de verdad no se ha probado.
- **Al día con expansion, hasta `12264780` (2026-12-30).** Dieciséis commits. Han traído cambios aquí: Sincronía devuelve el estado a quien lo causó de verdad (Búnker, Muro Llameante, Elec. Estática, Pico Cañón…,
  con `by` en `tryStatus`); los retratos del segundo rival y del compañero entran desde 128 px; Feebas ya no sale en el ÁREA de Rojo Fuego; Tajo Metralla y Hachazo Pétreo no dejan trampas si quien golpea cae;
  y los textos de Camelo, Ciclón Primavera y Arraigo y el orden de la Pokédex por peso y altura. Lo demás ya estaba bien o no afecta (combates en pareja, Palafin, Cobardía, Maldición, confusión), y tiene su prueba.
  **Al comprobarlo salieron huecos que la comparación por nombres no veía, ya hechos:** la habilidad Ilusión (`Illusion.ts`, `Illusions.ts`); la amistad con Cascabel Alivio, Lujo Ball, líderes y Liga, y
  las caídas ante rivales mucho mayores (`Friendship.ts`, `friendshipContext.ts`); Cambio Banda, con el que uno actuaba dos veces y su compañero ninguna; Camelo, que subía el Ataque y no el Ataque
  Especial; y el Shuriken de Agua de Greninja Ash, siempre de 3 golpes. Pruebas en `illusion` (core y Chromium), `allySwitch`, `causesAndSwaps`, `friendship`, `friendshipBattle` y `kantoFeebas`.
