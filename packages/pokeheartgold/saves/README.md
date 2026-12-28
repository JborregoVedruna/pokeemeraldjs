# Partidas de HeartGold para probar

Partidas guardadas en distintos puntos de la historia de Johto y Kanto. Se cargan en desarrollo con `?game=heartgold&save=<nombre>` en la URL
(por ejemplo `http://localhost:4321/?game=heartgold&save=03-gym-falkner`): el juego se salta el título y empieza en ese punto. Con
`&at=<Mapa>,x,y[,dirección]` se empieza en otro sitio. También se pueden importar desde OPCIONES > IMPORTAR PARTIDA.

Las escribe el test que juega la historia entera (`apps/web/test/johtoStory.test.ts`), así que lo que llevan —flags, objetos, dinero— es lo
que deja jugar de verdad hasta ahí. Para volver a hacerlas: `WRITE_JOHTO_SAVES=1 npx vitest run --project e2e apps/web/test/johtoStory.test.ts`.

| Partida | Dónde | Equipo (nivel) |
| --- | --- | --- |
| `01-new-bark` | Pueblo Primavera, con el inicial: hay que ir a casa del Sr. Pokémon. | swampert (100), golem (100), starmie (100) |
| `02-violet` | Ciudad Malva. | swampert (100), golem (100), starmie (100) |
| `03-gym-falkner` | Delante de Pegaso. | swampert (100), golem (100), starmie (100) |
| `04-azalea` | Pueblo Azalea, con el Team Rocket en el pozo. | swampert (100), golem (100), starmie (100) |
| `05-gym-bugsy` | Delante de Antón. | swampert (100), golem (100), starmie (100) |
| `06-goldenrod` | Delante de Blanca, en Ciudad Trigal. | swampert (100), golem (100), starmie (100) |
| `08-ecruteak` | Ciudad Iris. | swampert (100), golem (100), starmie (100) |
| `09-gym-morty` | Delante de Morti. | swampert (100), golem (100), starmie (100) |
| `10-olivine` | Ciudad Olivo. | swampert (100), golem (100), starmie (100) |
| `11-gym-chuck` | Delante de Aníbal. | swampert (100), golem (100), starmie (100) |
| `12-gym-jasmine` | Delante de Yasmina. | swampert (100), golem (100), starmie (100) |
| `13-mahogany` | Pueblo Caoba. | swampert (100), golem (100), starmie (100) |
| `14-rocket-hideout` | La guarida del Team Rocket, debajo de la tienda de Pueblo Caoba. | swampert (100), golem (100), starmie (100) |
| `15-gym-pryce` | Delante de Fredo. | swampert (100), golem (100), starmie (100) |
| `16-radio-tower` | Ciudad Trigal, tomada por el Team Rocket. | swampert (100), golem (100), starmie (100) |
| `17-gym-clair` | Delante de Débora, en Ciudad Endrino. | swampert (100), golem (100), starmie (100) |
| `18-ho-oh` | La cima de la Torre Campana, con las chicas kimono. | swampert (100), golem (100), starmie (100) |
| `19-elite-four` | Meseta Añil, delante de la puerta del Alto Mando. | swampert (100), golem (100), starmie (100) |
| `20-ss-aqua` | El puerto de Ciudad Olivo, con el billete del S.S. Aqua. | swampert (100), golem (100), starmie (100) |
| `21-gym-surge` | Delante del teniente Surge. | swampert (100), golem (100), starmie (100) |
| `22-gym-sabrina` | Delante de Sabrina. | swampert (100), golem (100), starmie (100) |
| `23-gym-misty` | Delante de Misty. | swampert (100), golem (100), starmie (100) |
| `24-gym-erika` | Delante de Erika. | swampert (100), golem (100), starmie (100) |
| `25-gym-janine` | Delante de Sachiko. | swampert (100), golem (100), starmie (100) |
| `26-gym-brock` | Delante de Brock. | swampert (100), golem (100), starmie (100) |
| `27-gym-blaine` | Delante de Blaine. | swampert (100), golem (100), starmie (100) |
| `28-gym-blue` | Delante de Azul. | swampert (100), golem (100), starmie (100) |
| `29-red` | La cima del Monte Plateado, delante de Rojo. | swampert (100), golem (100), starmie (100) |
