import { JOHTO, type Spot } from './harness';
import type { Chapter, Journey, JourneyStart } from './kantoStory';

/** Dónde empieza HeartGold: el cuarto del protagonista, en Pueblo Primavera. */
export const JOHTO_START: JourneyStart = { base: JOHTO, mapId: 'NewBarkPlayerHouse2F', position: { x: 6, y: 6 }, facing: 'down', rivalName: 'SILVER' };

type At = readonly [mapId: string, x: number, y: number, facing: Spot['facing']];
const LAB = 'NewBarkElmsLab1F';
const [B2F, B3F] = ['TeamRocketHeadquartersB2F', 'TeamRocketHeadquartersB3F'];
/** Hablar con quien lleva un gimnasio; antes se guarda la partida delante. */
const gym = (title: string, mapId: string, x: number, y: number, badge: number, tm: string, name: string): Chapter => ({
  title, play: (j) => j.talk(mapId, x, y), leaves: [`FLAG_BADGE${String(badge).padStart(2, '0')}_GET`, tm],
  save: { name, at: [mapId, x, y + 1, 'up'], about: `Delante de ${title}.` },
});
/** Hablar con alguien o pisar un sitio, y lo que queda. */
const talk = (title: string, mapId: string, x: number, y: number, leaves: readonly string[], from?: Spot['facing']): Chapter => ({ title, play: (j) => j.talk(mapId, x, y, from), leaves });
const step = (title: string, mapId: string, x: number, y: number, going: Spot['facing'], leaves: readonly string[]): Chapter => ({ title, play: (j) => j.step(mapId, x, y, going), leaves });
const enter = (title: string, [mapId, x, y, facing]: At, leaves: readonly string[]): Chapter => ({ title, play: (j) => j.arrive(mapId, x, y, facing), leaves });
/** Con la partida que hay que guardar al llegar. */
const saved = (chapter: Chapter, name: string, at: At, about: string): Chapter => ({ ...chapter, save: { name, at, about } });
/** Anda por unas casillas, sin salir del mapa (los puzles se borran al volver a entrar), y habla con lo que tenga delante. */
const route = async (j: Journey, ...spots: readonly (readonly [x: number, y: number])[]): Promise<void> => {
  for (const [x, y] of spots) if (!(await j.game.goTo(x, y))) throw new Error(`No se llega a ${x},${y} desde ${j.game.at()}`);
  await j.game.send({ type: 'player.interact' });
};
/** Los Farfetch'd del Encinar: se les hace mirar a otro lado pisando ramas y se les coge por la espalda. */
const FARFETCHD: Chapter = {
  title: "los Farfetch'd del Encinar",
  play: async (j) => {
    await j.arrive('IlexForest', 38, 50, 'up');
    await j.game.send({ type: 'player.interact' });
    await route(j, [38, 58], [43, 58], [43, 50], [43, 48], [44, 45], [45, 43], [49, 43], [49, 48], [49, 43], [45, 43], [44, 47], [44, 49], [45, 49]);
    await j.arrive('IlexForest', 24, 60, 'left');
    await route(j, [22, 61], [24, 60], [24, 57], [29, 57], [29, 47], [22, 47], [22, 56]);
  },
  leaves: ['FLAG_FOUND_FIRST_FARFETCHD', 'FLAG_FOUND_SECOND_FARFETCHD', 'FLAG_GOT_HM01', 'objeto:hm_cut'],
};
/** Varios seguidos. */
const all = (...plays: readonly ((j: Journey) => Promise<void>)[]) => async (j: Journey): Promise<void> => {
  for (const play of plays) await play(j);
};

/** HeartGold, de Pueblo Primavera a la Liga y las medallas de Kanto. */
export const JOHTO_CHAPTERS: readonly Chapter[] = [
  enter('mamá da la mochila', ['NewBarkPlayerHouse1F', 4, 5, 'down'], ['VAR_SCENE_PLAYERS_HOUSE_1F=1', 'FLAG_GOT_BAG']),
  enter('Marill choca al salir de casa', ['NewBark', 23, 13, 'down'], ['VAR_SCENE_PLAYERS_HOUSE_1F=2']),
  step('Elm no deja salir del laboratorio', LAB, 4, 10, 'up', ['FLAG_ELMS_LAB_PREVENT_PLAYER_ESCAPE']),
  talk('el inicial', LAB, 8, 4, ['FLAG_GOT_STARTER', 'VAR_SCENE_ELMS_LAB=1']),
  step('el ayudante da las pociones', LAB, 4, 11, 'down', ['VAR_SCENE_ELMS_LAB=2', 'objeto:potion']),
  enter('Lyra delante del laboratorio', ['NewBark', 12, 10, 'down'], ['VAR_SCENE_NEW_BARK_TOWN_OW=2']),
  talk('el Pokégear', 'NewBarkPlayerHouse1F', 6, 7, ['FLAG_GOT_POKEGEAR']),
  step('el teléfono de Elm', 'NewBark', 4, 14, 'left', ['VAR_SCENE_NEW_BARK_WEST_EXIT=1']),
  saved(step('el guía de Ciudad Cerezo', 'Cherrygrove', 54, 13, 'left', ['FLAG_SYS_B_DASH', 'VAR_SCENE_CHERRYGROVE_CITY_OW=1']), '01-new-bark', ['NewBark', 23, 14, 'down'], 'Pueblo Primavera, con el inicial: hay que ir a casa del Sr. Pokémon.'),
  step('la caja de Bonguris', 'Route30', 14, 66, 'up', ['VAR_SCENE_ROUTE_30_OW=1']),
  enter('el huevo del Sr. Pokémon y la Pokédex', ['Route30MrPokemonHouse', 6, 11, 'up'], ['FLAG_SYS_POKEDEX_GET', 'objeto:mystery_egg', 'VAR_SCENE_ELMS_LAB=3']),
  enter('la llamada de Elm', ['Route30', 9, 6, 'down'], ['FLAG_GOT_ELMS_PANIC_CALL']),
  step('el rival en Ciudad Cerezo', 'Cherrygrove', 63, 14, 'right', ['VAR_SCENE_CHERRYGROVE_CITY_OW=4']),
  enter('el robo en el laboratorio', [LAB, 4, 12, 'up'], ['VAR_SCENE_ELMS_LAB=4']),
  talk('las Poké Ball del ayudante', LAB, 9, 12, ['VAR_SCENE_ELMS_LAB=5'], 'left'),
  step('las Poké Ball de Lyra', 'Route29', 90, 12, 'left', ['objeto:poke_ball']),
  saved(talk('Li, en la Torre Bellsprout', 'SproutTower3F', 9, 6, ['objeto:tm_flash']), '02-violet', ['Violet', 40, 36, 'down'], 'Ciudad Malva.'),
  gym('Pegaso', 'VioletGym', 14, 4, 1, 'FLAG_GOT_TM51_FROM_FALKNER', '03-gym-falkner'),
  enter('la llamada del huevo', ['Violet', 40, 36, 'down'], ['VAR_SCENE_VIOLET_CITY_OW=2']),
  talk('el huevo de Togepi', 'VioletPokemart', 6, 8, ['FLAG_GOT_EGG_FROM_ELMS_ASSISTANT', 'VAR_SCENE_ELMS_LAB=7']),
  saved(talk('Protón, en el Pozo Slowpoke', 'SlowpokeWellB1F', 15, 3, ['FLAG_BEAT_AZALEA_ROCKETS']), '04-azalea', ['Azalea', 16, 14, 'down'], 'Pueblo Azalea, con el Team Rocket en el pozo.'),
  gym('Antón', 'AzaleaGym', 9, 5, 2, 'FLAG_GOT_TM89_FROM_BUGSY', '05-gym-bugsy'),
  step('el rival en Pueblo Azalea', 'Azalea', 11, 14, 'left', ['VAR_UNK_4075=2']),
  FARFETCHD,
  saved({
    title: 'Blanca', leaves: ['FLAG_BADGE03_GET', 'FLAG_GOT_TM45_FROM_WHITNEY'],
    // Al perder se pone a llorar: hay que irse, volver y hablarle otra vez.
    play: all((j) => j.talk('GoldenrodGym', 13, 4), (j) => j.step('GoldenrodGym', 13, 11, 'down'), (j) => j.talk('GoldenrodGym', 13, 4)),
  }, '06-goldenrod', ['GoldenrodGym', 13, 5, 'up'], 'Delante de Blanca, en Ciudad Trigal.'),
  talk('la regadera', 'GoldenrodFlowerShop', 3, 5, ['objeto:squirt_bottle']),
  talk('Sudowoodo', 'Route36', 63, 22, ['FLAG_HIDE_ROUTE_36_SUDOWOODO', 'objeto:berry_pots']),
  talk('Golpe Roca', 'Route36', 74, 22, ['objeto:hm_rock_smash']),
  step('el rival en la Torre Quemada', 'BurnedTower1F', 22, 18, 'up', ['VAR_UNK_40A6=1']),
  step('las tres bestias', 'BurnedTowerB1F', 20, 15, 'up', ['VAR_UNK_40A1=1']),
  saved(talk('el recluta del teatro', 'EcruteakDanceTheater', 7, 6, ['FLAG_UNK_23A']), '08-ecruteak', ['Ecruteak', 45, 56, 'down'], 'Ciudad Iris.'),
  step('Surf', 'EcruteakDanceTheater', 3, 8, 'down', ['FLAG_GOT_HM03', 'objeto:hm_surf']),
  gym('Morti', 'EcruteakGym', 9, 5, 4, 'FLAG_GOT_TM30_FROM_MORTY', '09-gym-morty'),
  step('el rival en Ciudad Olivo', 'Olivine', 16, 15, 'down', ['VAR_UNK_4078=1']),
  saved(talk('Yasmina, en el faro', 'OlivineLighthouseLightRoom', 7, 8, ['VAR_SCENE_LIGHTHOUSE_JASMINE=1']), '10-olivine', ['Olivine', 16, 34, 'down'], 'Ciudad Olivo.'),
  talk('la SecrePoción', 'CianwoodPharmacy', 5, 5, ['FLAG_GOT_SECRETPOTION']),
  {
    ...gym('Aníbal', 'CianwoodGym', 13, 10, 5, 'FLAG_GOT_TM01_FROM_CHUCK', '11-gym-chuck'),
    // Hasta que no se cierra la cascada con la manivela, no hace caso.
    play: async (j) => {
      await j.arrive('CianwoodGym', 10, 3, 'up');
      await j.game.send({ type: 'player.interact' });
      await route(j, [13, 12], [13, 11]);
    },
  },
  enter('Vuelo', ['Cianwood', 13, 41, 'down'], ['FLAG_GOT_HM02', 'objeto:hm_fly']),
  step('Eusine y Suicune', 'Cianwood', 16, 14, 'up', ['VAR_UNK_4076=2']),
  talk('la medicina de Amphy', 'OlivineLighthouseLightRoom', 7, 8, ['VAR_SCENE_LIGHTHOUSE_JASMINE=2']),
  enter('Yasmina vuelve al gimnasio', ['Olivine', 16, 20, 'down'], ['VAR_SCENE_LIGHTHOUSE_JASMINE=3']),
  gym('Yasmina', 'OlivineGym', 6, 5, 6, 'FLAG_GOT_TM23_FROM_JASMINE', '12-gym-jasmine'),
  saved(talk('el Gyarados rojo', 'LakeOfRage', 45, 39, ['objeto:red_scale']), '13-mahogany', ['Mahogany', 22, 24, 'down'], 'Pueblo Caoba.'),
  talk('Lance, en el lago', 'LakeOfRage', 48, 51, ['VAR_UNK_40A8=1']),
  enter('Lance en la tienda de recuerdos', ['MahoganySouvenirShop', 5, 8, 'up'], ['VAR_UNK_40A8=2']),
  saved(enter('Lance cura al equipo en la guarida', [B2F, 8, 29, 'right'], ['VAR_UNK_40A9=1']), '14-rocket-hideout', ['TeamRocketHeadquartersB1F', 46, 4, 'left'], 'La guarida del Team Rocket, debajo de la tienda de Pueblo Caoba.'),
  enter('Lance se adelanta', [B3F, 47, 29, 'left'], ['VAR_UNK_40AC=1']),
  {
    title: 'el rival en la guarida', leaves: ['VAR_UNK_40AC=3'],
    // Los dos reclutas que saben la contraseña.
    play: all((j) => j.talk(B3F, 35, 15), (j) => j.talk(B3F, 12, 25), (j) => j.step(B3F, 17, 18, 'right')),
  },
  step('Petrel, haciéndose pasar por Giovanni', B3F, 20, 12, 'up', ['VAR_UNK_40AC=4']),
  step('el Murkrow, por el B2', B2F, 8, 4, 'right', ['VAR_UNK_40AC=5']),
  step('el Murkrow, por el B3', B3F, 47, 4, 'left', ['VAR_UNK_40AC=6']),
  step('el Murkrow, de vuelta', B2F, 47, 29, 'left', ['VAR_UNK_40AC=7']),
  step('el Murkrow abre la puerta', B2F, 27, 27, 'up', ['VAR_UNK_40AC=8']),
  step('Atenea, con Lance', B2F, 27, 19, 'up', ['VAR_UNK_40AC=9']),
  {
    title: 'los Electrode y Torbellino', leaves: ['VAR_UNK_40AC=10', 'FLAG_ROCKET_HIDEOUT_CLEARED', 'objeto:hm_whirlpool'],
    play: all((j) => j.talk(B2F, 18, 12, 'left'), (j) => j.talk(B2F, 18, 14, 'left'), (j) => j.talk(B2F, 18, 16, 'left')),
  },
  gym('Fredo', 'MahoganyGymLeaderRoom', 7, 4, 7, 'FLAG_GOT_TM07_FROM_PRYCE', '15-gym-pryce'),
  enter('el Team Rocket toma la Torre Radio', ['Mahogany', 20, 20, 'down'], ['VAR_SCENE_ROCKET_TAKEOVER=2', 'FLAG_ROCKET_TAKEOVER_ACTIVE']),
  saved(step('el disfraz de recluta', 'GoldenrodTunnelB1F', 15, 7, 'right', ['VAR_SCENE_ROCKET_TAKEOVER=3']), '16-radio-tower', ['Goldenrod', 40, 30, 'down'], 'Ciudad Trigal, tomada por el Team Rocket.'),
  {
    title: 'el rival descubre el disfraz', leaves: ['VAR_SCENE_ROCKET_TAKEOVER=4'],
    // El recluta se aparta de la escalera al hablarle.
    play: all((j) => j.talk('GoldenrodRadioTower1F', 23, 5), (j) => j.game.goTo(23, 6).then(() => j.game.walk('up'))),
  },
  talk('el falso director', 'GoldenrodRadioTower5F', 5, 13, ['objeto:basement_key']),
  step('el rival en el túnel', 'GoldenrodTunnelB2F', 19, 5, 'left', ['VAR_UNK_40A0=1']),
  talk('el director y la tarjeta', 'GoldenrodTunnelWarehouse', 20, 13, ['objeto:card_key']),
  talk('Arquero y el Ala Arcoíris', 'GoldenrodRadioTowerObservationDeck', 8, 3, ['FLAG_BEAT_RADIO_TOWER_ROCKETS', 'VAR_SCENE_ROCKET_TAKEOVER=5', 'objeto:rainbow_wing']),
  saved({ title: 'Débora no da la medalla', play: (j) => j.talk('BlackthornGym', 12, 3), leaves: ['FLAG_UNK_0D1'] }, '17-gym-clair', ['BlackthornGym', 12, 4, 'up'], 'Delante de Débora, en Ciudad Endrino.'),
  enter('la prueba de la Guarida Dragón', ['DragonsDenShrine', 6, 21, 'up'], ['FLAG_BADGE08_GET', 'VAR_SCENE_ELMS_LAB=8']),
  step('la MT de Débora', 'DragonsDen', 27, 14, 'down', ['FLAG_GOT_TM59_FROM_CLAIR']),
  enter('la Master Ball de Elm', [LAB, 4, 12, 'up'], ['VAR_SCENE_ELMS_LAB=9', 'objeto:master_ball']),
  step('el recluta del teatro de Ciudad Iris', 'Ecruteak', 45, 46, 'down', ['VAR_UNK_410C=4']),
  enter('las cinco chicas kimono', ['EcruteakDanceTheater', 7, 10, 'up'], ['VAR_UNK_410C=6']),
  saved(step('la danza de las chicas kimono', 'BellTowerRoof', 10, 13, 'up', ['VAR_UNK_40FA=2']), '18-ho-oh', ['BellTowerRoof', 10, 15, 'up'], 'La cima de la Torre Campana, con las chicas kimono.'),
  talk('Ho-Oh', 'BellTowerRoof', 10, 9, ['VAR_SCENE_NEW_BARK_EAST_EXIT=3']),
  step('el rival en la Calle Victoria', 'VictoryRoad3F', 38, 13, 'up', ['VAR_UNK_40C5=1']),
  saved({
    title: 'el Alto Mando', leaves: ['FLAG_DEFEATED_WILL', 'FLAG_DEFEATED_KOGA', 'FLAG_DEFEATED_BRUNO', 'FLAG_DEFEATED_KAREN'],
    // Se entra andando: la puerta se cierra detrás.
    play: async (j) => {
      for (const [name, y] of [['Will', 10], ['Koga', 11], ['Bruno', 10], ['Karen', 10]] as const) {
        await j.arrive(`PokemonLeague${name}Room`, 6, 21);
        await route(j, [6, y + 1]);
      }
    },
  }, '19-elite-four', ['PokemonLeagueEntrance', 10, 14, 'up'], 'Meseta Añil, delante de la puerta del Alto Mando.'),
  {
    title: 'Lance, el Salón de la Fama y los créditos', leaves: ['FLAG_SYS_GAME_CLEAR', 'VAR_SCENE_PLAYERS_HOUSE_1F=3'],
    play: async (j) => {
      await j.step('PokemonLeagueLanceRoom', 6, 10, 'up');
      if (!j.game.over) await j.arrive('PokemonLeagueHallOfFame', 6, 21, 'up');
      if (j.game.over) await j.afterCredits();
    },
  },
  enter('la llamada de Elm', ['NewBarkPlayerHouse1F', 4, 5, 'down'], ['VAR_SCENE_PLAYERS_HOUSE_1F=4']),
  talk('el billete del S.S. Aqua', LAB, 6, 5, ['FLAG_GOT_SS_TICKET_FROM_ELM', 'objeto:ss_ticket']),
  saved({ title: 'la niña perdida del S.S. Aqua', play: all((j) => j.arrive('SSAqua1F', 24, 18), (j) => j.game.goTo(23, 14).then(() => undefined)), leaves: ['VAR_UNK_40CB=2'] }, '20-ss-aqua', ['SSAquaOlivinePortInterior', 7, 11, 'up'], 'El puerto de Ciudad Olivo, con el billete del S.S. Aqua.'),
  step('el marinero del sótano', 'SSAquaB1F', 38, 17, 'left', ['FLAG_UNK_0ED']),
  talk('el marinero dormido', 'SSAqua1FSoutheastRooms', 7, 10, ['VAR_UNK_40CB=3']),
  talk('la niña, con el capitán', 'SSAquaCaptainRoom', 10, 4, ['VAR_UNK_40CB=4']),
  talk('la niña, escondida', 'SSAquaB1F', 1, 13, ['VAR_UNK_40CB=6', 'objeto:metal_coat'], 'right'),
  gym('el teniente Surge', 'VermilionGym', 6, 4, 11, 'FLAG_GOT_TM34_FROM_LT_SURGE', '21-gym-surge'),
  gym('Sabrina', 'SaffronGym', 15, 13, 14, 'FLAG_GOT_TM48_FROM_SABRINA', '22-gym-sabrina'),
  {
    title: 'la central, sin una pieza', leaves: ['VAR_UNK_411C=1'],
    play: all((j) => j.talk('Route10PowerPlantBroken', 13, 8), (j) => j.step('Route10PowerPlantBroken', 14, 16, 'down')),
  },
  enter('el recluta del gimnasio de Misty', ['CeruleanGym', 10, 20, 'up'], ['VAR_SCENE_ROUTE_24_ROCKET=1']),
  talk('el recluta del puente', 'Route24', 16, 17, ['VAR_SCENE_ROUTE_24_ROCKET=3']),
  talk('la pieza', 'CeruleanGym', 3, 10, ['VAR_SCENE_ROUTE_24_ROCKET=4', 'objeto:machine_part'], 'up'),
  talk('la central, arreglada', 'Route10PowerPlantBroken', 13, 8, ['FLAG_RESTORED_POWER', 'objeto:tm_charge_beam']),
  step('Misty y su novio', 'Route25', 106, 8, 'right', ['VAR_UNK_4088=2']),
  gym('Misty', 'CeruleanGym', 10, 1, 10, 'FLAG_GOT_TM03_FROM_MISTY', '23-gym-misty'),
  gym('Erika', 'CeladonGym', 7, 3, 12, 'FLAG_GOT_TM19_FROM_ERIKA', '24-gym-erika'),
  gym('Sachiko', 'FuchsiaGym', 7, 16, 13, 'FLAG_GOT_TM84_FROM_JANINE', '25-gym-janine'),
  gym('Brock', 'PewterGym', 7, 4, 9, 'FLAG_GOT_TM80_FROM_BROCK', '26-gym-brock'),
  gym('Blaine', 'SeafoamIslandsCinnabarGym', 13, 12, 15, 'FLAG_GOT_TM50_FROM_BLAINE', '27-gym-blaine'),
  talk('Azul, en Isla Canela', 'CinnabarIsland', 12, 14, ['FLAG_UNK_129']),
  gym('Azul', 'ViridianGym', 5, 4, 16, 'FLAG_GOT_TM92_FROM_BLUE', '28-gym-blue'),
  enter('la llamada de Oak', ['Viridian', 38, 30, 'down'], ['VAR_UNK_4096=2']),
  talk('Oak y Treparrocas', 'PalletTownOaksLab', 8, 6, ['objeto:hm_rock_climb']),
  saved(talk('Rojo', 'MountSilverCaveSummit', 8, 6, ['FLAG_UNK_25F']), '29-red', ['MountSilverCaveSummit', 8, 7, 'up'], 'La cima del Monte Plateado, delante de Rojo.'),
];
