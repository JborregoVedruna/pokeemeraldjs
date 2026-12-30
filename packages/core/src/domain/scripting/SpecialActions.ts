/**
 * Acciones genéricas que un script puede pedir con `special` / `specialvar`.
 *
 * `core` no conoce los nombres de los `special` de ningún juego: cada juego dice en su configuración
 * (`GameConfig.specials.actions`) qué acción hace cada uno de sus `special` (en Esmeralda, p. ej.,
 * `GetDaycareState` → `daycare.state`). Las tablas de datos (`genderedStrings`, `menus`, `metatileTables`…) y las
 * funcionalidades con su propia tabla (`rotatingNpc.specials`, `easyChat.trendyPhrase.specials`) siguen aparte.
 *
 * Convención de nombres: `<sistema>.<qué hace>`. Los registros que se nombran por número (VAR_0x8004…) son
 * los argumentos que fija el script antes del `special`.
 */
export const SPECIAL_ACTIONS = [
  // ---- equipo y dinero (specialvar)
  'party.count', 'party.count_non_egg', 'party.count_alive', 'party.count_alive_except_0x8004', 'money.enough_for_0x8005',
  'money.subtract_0x8005', 'party.double_battle_state', 'party.heal', 'party.choose_mon', 'party.has_starter', 'party.has_pokerus',
  // ---- consultas del jugador
  'player.facing', 'pokedex.info', 'pokedex.rated_regional', 'pokedex.rated_national', 'pokedex.regional_complete', 'pokedex.rating', 'pokedex.enable_national',
  'trainer_card.stars', 'battle.outcome', 'special_event.waiting',
  // ---- bicis y Camino Bici
  'bike.current', 'bike.swap_registered', 'cycling_road.begin', 'cycling_road.finish', 'cycling_road.record', 'cycling_road.update',
  // ---- pantallas y menús del motor
  'clock.view', 'clock.set', 'starter.choose', 'pc.storage', 'pc.player', 'pc.bedroom', 'region_map.show', 'pokenav.tutorial',
  'menu.scrollable', 'message.string_var_4', 'easy_chat.screen', 'easy_chat.profile',
  // ---- guardería y huevos
  'daycare.mon_nicknames', 'daycare.state', 'daycare.reject_egg', 'daycare.give_egg', 'daycare.store_mon', 'daycare.cost',
  'daycare.levels_gained', 'daycare.take_mon', 'daycare.level_menu', 'daycare.compatibility', 'daycare.mail_check',
  'daycare.selected_mon_name', 'egg.hatch',
  // ---- televisión
  'tv.player_house_news', 'tv.parent_string', 'tv.screen_off', 'tv.screen_on', 'tv.random_show', 'tv.show', 'tv.news',
  'tv.trainer_search_show', 'tv.reporters_on_air', 'tv.lotto_winner',
  // ---- bayas, polvo de bayas
  'berry.data', 'berry.name', 'berry.count', 'berry.choose', 'berry.plant', 'berry.pick', 'berry.remove', 'berry.water',
  'fruit_tree.look', 'fruit_tree.pick',
  // ---- el veneno al andar: dice a quién ha dejado sin PS (o a quién se le ha pasado) y si hay que volver al último Centro
  'party.field_poison',
  'sky_battle.try', 'mining.play',
  // ---- el puzle de piezas VAR_0x8004 (al resolverlo pone su bandera), y el cartel dibujado VAR_0x8004 hasta pulsar un botón
  'tile_puzzle.open', 'plaque.show',
  // ---- las tarjetas de rascar: deja en sus variables lo que ha tocado en cada una
  'scratch_cards.play',
  // ---- servicios de otros juegos: Torre Entrenador, fantasma, tutores, guardería de uno, encargos…
  'trainer_tower.call', 'battle.ghost', 'party.choose_for_tutor', 'party.choose_for_daycare', 'trainer_tower.outside_lobby',
  'daycare.single_has', 'daycare.single_store', 'daycare.single_levels', 'daycare.single_cost', 'daycare.single_take',
  'pokedex.mark_seen', 'dossier.unlock_note', 'dossier.set_look', 'pokedex.is_national', 'party.has_species', 'party.has_own_species', 'mon.massage', 'request.sample', 'trophies.update', 'starter_move.offer', 'starter_move.learned', 'slots.random_machine', 'starter.species', 'trainer_card.brags', 'pokedex.count',
  // ---- mapas de otros juegos: cubos, teletransportador, barcos, bici y agua a la fuerza
  'trash_cans.set', 'teleporter.housing', 'teleporter.cable', 'elevator.current_floor', 'elevator.menu_position', 'ferry.number', 'ferry.left_of_sailor', 'ferry.sail', 'cruise_ship.depart', 'exhibit.open', 'exhibit.close', 'player.mount_bike', 'player.start_surfing', 'player.stop_surfing', 'player.fall',
  // ---- menú de destinos del barco (specials.travelMenu), la flecha del cartel en braille (VAR_0x8004 y VAR_0x8005: su sitio;
  // VAR_0x8006: 0 sale, 1 se quita), lo que dice el profesor según cuántos Pokémon se tengan (VAR_0x8004) y elegir a quién enseñar
  'travel.menu', 'travel.selected', 'braille.cursor', 'pokedex.rate_count', 'pokedex.national_complete', 'party.choose_for_relearner',
  'berry.water_anim', 'item_ball.load', 'rock_smash.roll', 'rock_smash.item', 'dowsing.quiet', 'dowsing.update',
  'berry.has_any', 'berry.can_water', 'berry.has_mulch', 'berry.choose_mulch', 'berry.apply_mulch', 'berry.has_weed',
  'berry.pull_weed', 'berry.has_pests',
  'berry_powder.has_enough', 'berry_powder.take', 'berry_powder.show', 'berry_powder.hide', 'berry_crush.rankings',
  // ---- la ayuda que se abre con L o R: qué sitio es este (VAR_0x8004: su número), guardarlo, volver al guardado y volver al del mapa
  'help.set', 'help.backup', 'help.restore', 'help.from_map',
  // ---- el teléfono: preparar los textos y las variables de una llamada (VAR_0x8004: el contacto) y los huecos libres de las cajas
  'phone.prepare', 'phone.box_space',
  // ---- la radio: si suena la música con ese número (VAR_0x8004)
  'radio.playing',
  // ---- los ahorros: su cuadro (VAR_0x8004: 1, se pone; 0, se quita), meter o sacar (VAR_0x8004: 1, sacar), qué regalo espera y recogerlo
  'savings.box', 'savings.move', 'savings.gift', 'savings.collect',
  // ---- la colección de objetos: mirarla, elegir de cuáles y cuántos (VAR_0x8004 y VAR_0x8005; 0, ninguno) y cuántos hay en total
  'items.look', 'items.choose', 'items.total',
  // ---- el concurso de capturas: empezar, acabar, juzgar (puesto, premio y especie en VAR_0x8004-6), quién quedó en el puesto VAR_0x8004
  // (rival, especie y puntos en VAR_0x8005-7), si el rival VAR_0x8004 se presenta, los minutos que quedan, y el nombre (en el hueco
  // VAR_0x8004) y el mote del que se ha quedado el jugador
  'catch_contest.start', 'catch_contest.end', 'catch_contest.judge', 'catch_contest.entry', 'catch_contest.entered', 'catch_contest.time_left', 'catch_contest.mon_name', 'catch_contest.rename', 'party.first_able', 'player.look_state', 'player.refresh_look', 'film.play', 'map_effect.show', 'map_effect.hide', 'camera.pan_to', 'object.descend',
  // ---- las máquinas del mapa (plataformas, verjas…): el viaje de la casilla que se pisa, y poner la número VAR_0x8004 en el sitio VAR_0x8005
  'machine.ride', 'machine.move', 'photos.take', 'photos.full',
  // ---- los sellos de las Poké Balls: cuántos hay del número VAR_0x8004, dar VAR_0x8005 de él, dar tres al azar (en VAR_0x8004, 5 y 6) y escribir su nombre
  'seals.count', 'seals.give', 'seals.give_random', 'seals.name',
  // La Zona Safari a gusto del jugador: si cabe un objeto, ponerlo, cuál hay delante, quitarlo, cómo se llama, cambiar las zonas, la prueba del guarda, su espera, salir y lo nuevo.
  'safari_areas.check', 'safari_areas.place', 'safari_areas.front', 'safari_areas.remove', 'safari_areas.name', 'safari_areas.customize', 'safari_areas.passed', 'safari_areas.wait', 'safari_areas.leave', 'safari_areas.news',
  // ---- haberse curado en un Centro, para contarlo al continuar la partida
  'recap.rest',
  // ---- quien sigue al jugador
  'follower.update', 'follower.remove',
  // ---- encuentros
  'wild.rock_smash', 'wild.shake_tree',
  // ---- frase del fondo de pantalla del PC
  'wallpaper_phrase.buffer', 'wallpaper_phrase.naming', 'wallpaper_phrase.unlock',
  // ---- casino y MT
  'slots.machine_luck', 'roulette.play', 'tm.buffer_move_name', 'hidden_item.taken', 'coins.can_add',
  // ---- Pokémon elegido (VAR_0x8004, o del PC)
  'chosen_mon.species', 'chosen_mon.nickname', 'chosen_mon.ot_id_not_player', 'chosen_mon.ot_name_not_player',
  'chosen_mon.rename', 'chosen_mon.is_egg', 'name_rater.show',
  // ---- cámara (VAR_0x8004 vertical, VAR_0x8005 horizontal, VAR_0x8006 sacudidas, VAR_0x8007 espera)
  'camera.shake',
  // ---- reporteros de la televisión (Gabby y Ty)
  'interviewers.before', 'interviewers.after', 'interviewers.battle_num', 'interviewers.last_quote', 'interviewers.last_trivia',
  'interviewers.local_ids',
  // ---- teleférico (VAR_0x8004 = 0 sube; si no, baja)
  'cable_car.warp', 'cable_car.ride',
  // ---- intercambios con personajes
  'trade.requested_species', 'trade.chosen_species', 'trade.create', 'trade.scene',
  // ---- primer Pokémon del equipo
  'lead_mon.friendship', 'lead_mon.cool', 'lead_mon.beauty', 'lead_mon.cute', 'lead_mon.smart', 'lead_mon.tough',
  'lead_mon.nicknamed', 'lead_mon.has_effort_ribbon', 'lead_mon.evs_maxed', 'lead_mon.give_effort_ribbon',
  // ---- PC de Pokémon
  'pc.box_to_send', 'pc.box_full_message',
  // ---- Recordador de Movimientos (el Pokémon elegido con chooseboxmon)
  'move_relearner.has_move', 'move_relearner.teach',
  // ---- revanchas (el entrenador del último trainerbattle, o VAR_0x8004)
  'trainer.rematch_ready', 'trainer.should_rematch', 'trainer.registered',
  // ---- combates con pareja: guardar el equipo, elegir la mitad y volver a cargarlo
  'party.save', 'party.choose_half', 'party.reduce_selected', 'party.load',
  // ---- bases secretas (secret_base.c): el hueco de delante (VAR_0x8007), si tiene base, hacerla suya, entrar,
  // dejarla (o mudarse desde dentro o desde fuera), el nombre del sitio, los muñecos y cojines y el PC
  'secret_base.type_in_front', 'secret_base.has_base', 'secret_base.set', 'secret_base.enter', 'secret_base.enter_new',
  'secret_base.clear_and_leave', 'secret_base.move_out', 'secret_base.move_out_outside', 'secret_base.map_name',
  'secret_base.decoration_sprites', 'secret_base.pc_turn_off', 'secret_base.shield_or_tv',
  'rotating_gate.init', 'rotating_gate.show',
  'lady.id', 'lady.gfx', 'lady.favor_state', 'lady.favor_request', 'lady.favor_other_player', 'lady.favor_item_name', 'lady.favor_player_name', 'lady.favor_did_like', 'lady.favor_open_bag', 'lady.favor_does_like', 'lady.favor_threshold', 'lady.favor_prize', 'lady.favor_complete', 'lady.quiz_state', 'lady.quiz_author', 'lady.quiz_author_is_lady', 'lady.quiz_waiting', 'lady.quiz_show_question', 'lady.quiz_get_answer', 'lady.quiz_is_correct', 'lady.quiz_correct_answer', 'lady.quiz_prize_name', 'lady.quiz_prize_item', 'lady.quiz_complete', 'lady.quiz_give_prize', 'lady.quiz_clear_answer', 'lady.quiz_open_bag', 'lady.quiz_pick_new', 'lady.quiz_clear_question', 'lady.quiz_set_custom', 'lady.quiz_take_prize', 'lady.quiz_record', 'lady.quiz_set_waiting', 'lady.contest_given', 'lady.contest_show_go_on_air', 'lady.contest_category', 'lady.contest_buffer_names', 'lady.contest_mon_species', 'lady.contest_set_given', 'lady.contest_open_case', 'lady.contest_show_on_air', 'tv.contest_category_string',
  'safari.enter', 'safari.exit', 'contest.try_enter', 'contest.mon_condition', 'contest.rand', 'contest.buffer_names', 'contest.player_id', 'contest.winner_id', 'contest.buffer_winner_mon', 'contest.buffer_winner_trainer', 'contest.give_ribbon', 'contest.has_won_before', 'contest.should_ready_artist', 'contest.trainer_gfx', 'contest.show_mon_pic', 'contest.hide_mon_pic', 'contest.is_wireless', 'contest.multiplayer_id', 'contest.hall_warp', 'contest.save_museum_painting', 'contest.give_artist_ribbon', 'contest.count_museum_paintings', 'blender.start', 'blender.show_records', 'records.hide', 'pokeblock.first_free_slot', 'safari.feeder_in_front', 'safari.feeder_place', 'storage.has_free_space',
  'tv.interview_before', 'tv.interview_after', 'tv.hide_fan_club_interviewer', 'tv.fan_club_special_on_air', 'tv.trainer_fan_club_on_air',
  'fan_club.is_fan', 'fan_club.count', 'fan_club.lose_from_play_time', 'fan_club.buffer_trainer_name', 'fan_club.game_clear', 'fan_club.gain_from_counter',
  // ---- fin del juego: el Salón de la Fama y los créditos (GameClear) y el Salón de la Fama del PC
  'game.clear', 'game.credits', 'hall_of_fame.pc', 'trainer_card.photo',
  // ---- puzles de braille (ShouldDoBrailleRegicePuzzle)
  'puzzle.lap_step',
  // ---- el S.S. Tidal (SetSSTidalFlag, ResetSSTidalFlag, LookThroughPorthole)
  // ---- la roca que cambia de sitio (DoDeoxysRockInteraction, SetDeoxysRockPalette) y el Pokémon que se esconde en la
  // hierba (SetMewAboveGrass: VAR_0x8004 0 = sale de ella, 1 = ya está fuera; DestroyMewEmergingGrassSprite)
  // y dar un billete de evento con sus flags (VAR_0x8004: cuál; VAR_RESULT: 0 dado, 1 ya lo tuvo, 2 no cabe)
  'event_ticket.give', 'puzzle.step_limit', 'puzzle.step_limit_show', 'hide_and_seek.above_grass', 'hide_and_seek.clear_grass',
  'cruise.start', 'cruise.end', 'cruise.porthole',
  // ---- el diploma de la Pokédex (Special_ShowDiploma)
  'diploma.show',
  // ---- los errantes (InitRoamer)
  'roamer.init',
  // ---- el tiempo anormal (CreateAbnormalWeatherEvent, GetAbnormalWeatherMapNameAndType)
  'abnormal_weather.create', 'abnormal_weather.map_name_type',
  // ---- la Colina Entrenador (CallTrainerHillFunction, ShowTrainerHillRecords, FacilityTrainerBattle)
  'trainer_hill.call', 'trainer_hill.records', 'trainer_hill.battle',
  // ---- SaveGame: guardar desde un script (vestíbulos del Frente Batalla, la Colina Entrenador)
  'save.game',
  // ---- el Frente Batalla (CallFrontierUtilFunc)
  'frontier.util', 'frontier.banned_list', 'frontier.get_points', 'frontier.give_points', 'frontier.take_points', 'frontier.points_window',
  'frontier.close_points_window', 'frontier.choose_party', 'camera.offset_for_battle',
  'tower.call', 'tower.elevator_floors', 'tower.hide_reporter', 'frontier.facility_battle',
  'palace.call', 'arena.call', 'factory.call', 'dome.call', 'dome.confetti', 'pike.call', 'pike.curtain', 'frontier.tutor_move_name', 'frontier.ranking_hall_show', 'frontier.ranking_hall_scroll', 'frontier.maniac_message', 'frontier.gambler_looking', 'frontier.gambler_go', 'frontier.nature_girl', 'frontier.iv_rater', 'apprentice.call', 'pyramid.call', 'pyramid.lobby_hint', 'pyramid.mons_have_items', 'pyramid.store_items', 'pyramid.choose_items', 'pyramid.toss_items', 'map.name_popup', 'tent.palace', 'tent.arena', 'tent.factory',
  'lottery.computer_on', 'lottery.computer_off', 'elevator.show_floor', 'elevator.close_window', 'elevator.move',
  'lottery.number', 'lottery.buffer_number', 'lottery.pick', 'player.trainer_id_ones_digit',
  'move_deleter.count', 'move_deleter.choose', 'move_deleter.buffer', 'move_deleter.last_surf', 'move_deleter.forget',
  // ---- adornos (decoration.c): el menú del PC (DECORAR, GUARDAR, TIRAR)
  'decoration.menu',
  // ---- semanas desde que se puso el reloj (GetWeekCount), derrota sin combate (SetCB2WhiteOut) y el Pokécubo que
  // le gusta al primero del equipo según su naturaleza (GetPokeblockNameByMonNature)
  'clock.week_count', 'clock.weekday', 'clock.hour', 'battle.white_out', 'lead_mon.favorite_pokeblock_name',
  // ---- fundido de la música del mapa (Script_FadeOutMapMusic) y efecto de los orbes (DoOrbEffect: VAR_RESULT 0 rojo a
  // la izquierda, 1 azul a la derecha, 2 rojo y 3 azul en el centro; FadeOutOrbEffect)
  'music.fade_out', 'orb_effect.start', 'orb_effect.fade_out',
  // ---- la cámara como objeto (SpawnCameraObject / RemoveCameraObject), la casilla del jugador en VAR_0x8004/5
  // (StorePlayerCoordsInVars) y el combate contra un legendario (BattleSetup_StartLegendaryBattle)
  'camera.spawn', 'camera.place', 'camera.remove', 'player.store_coords', 'battle.legendary',
  // ---- la escena de la historia a pantalla completa (specials.storyScene; VAR_0x8004, lo que se pide de ella)
  'scene.play',
  // ---- el hielo fino ya pisado vuelve agrietado al cargar el mapa (SetSootopolisGymCrackedIceMetatiles)
  'thin_ice.restore',
  // ---- el regalo semanal (GetDaysUntilPacifidlogTMAvailable / SetPacifidlogTMReceivedDay) y la isla Espejismo
  'weekly_gift.days_left', 'weekly_gift.set_received', 'mirage.is_present',
  // ---- lo que se mira o se cambia del elegido (VAR_0x8004) en guiones propios: tres IV o EV a los textos, la naturaleza de
  // la menta y la habilidad (VAR_RESULT), y los códigos que escribe el jugador
  'mon.offensive_evs', 'mon.defensive_evs', 'mon.offensive_ivs', 'mon.defensive_ivs', 'mon.set_mint', 'mon.set_ability', 'code.enter', 'code.check',
  // ---- repelentes al acabarse (sprays.c): el tipo, cuántos hay, el primero, el menú y usar el elegido
  'spray.last_type', 'spray.count', 'spray.first', 'spray.menu', 'spray.apply',
] as const;

export type SpecialAction = (typeof SPECIAL_ACTIONS)[number];

/** ¿Es una de las acciones que sabe hacer el motor? */
export const isSpecialAction = (value: string): value is SpecialAction => (SPECIAL_ACTIONS as readonly string[]).includes(value);
