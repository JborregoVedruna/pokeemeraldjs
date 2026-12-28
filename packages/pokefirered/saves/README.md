# Partidas de Rojo Fuego para probar

Partidas guardadas en distintos puntos de la historia de Kanto y las Islas Sete. Se cargan en desarrollo con
`?game=firered&save=<nombre>` en la URL (por ejemplo `http://localhost:4321/?game=firered&save=03-gym-brock`): el juego se salta el
título y empieza en ese punto. Con `&at=<Mapa>,x,y[,dirección]` se empieza en otro sitio. También se pueden importar desde
OPCIONES > IMPORTAR PARTIDA.

Las escribe el test que juega la historia entera (`apps/web/test/kantoStory.test.ts`), así que lo que llevan —flags, objetos, dinero— es lo
que deja jugar de verdad hasta ahí. Para volver a hacerlas: `WRITE_KANTO_SAVES=1 npx vitest run --project e2e apps/web/test/kantoStory.test.ts`.

| Partida | Dónde | Equipo (nivel) |
| --- | --- | --- |
| `01-pallet` | Pueblo Paleta, tras ganar al rival: hay que ir a la tienda de Ciudad Verde. | swampert (100), golem (100), starmie (100) |
| `02-viridian` | Ciudad Verde, con la Pokédex (el anciano ya deja pasar). | swampert (100), golem (100), starmie (100) |
| `03-gym-brock` | Delante de Brock. | swampert (100), golem (100), starmie (100) |
| `04-mt-moon-fossils` | Monte Moon, antes de Miguel y los fósiles. | swampert (100), golem (100), starmie (100) |
| `05-cerulean` | Ciudad Celeste, un poco antes del rival. | swampert (100), golem (100), starmie (100) |
| `06-gym-misty` | Delante de Misty. | swampert (100), golem (100), starmie (100) |
| `07-vermilion` | Ciudad Carmín, delante del S.S. Anne con el billete. | swampert (100), golem (100), starmie (100) |
| `08-gym-surge` | Gimnasio de Ciudad Carmín, a la entrada (con los cubos por mirar). | swampert (100), golem (100), starmie (100) |
| `09-celadon` | Casino de Ciudad Azulona, antes de encontrar el Escondite Rocket. | swampert (100), golem (100), starmie (100) |
| `10-gym-erika` | Delante de Erika. | swampert (100), golem (100), starmie (100) |
| `11-pokemon-tower` | Torre Pokémon, antes del rival, con el Scope Silph. | swampert (100), golem (100), starmie (100) |
| `12-gym-koga` | Delante de Koga. | swampert (100), golem (100), starmie (100) |
| `13-silph-co` | Silph S.A., planta 11, antes de Giovanni. | swampert (100), golem (100), starmie (100) |
| `14-gym-sabrina` | Delante de Sabrina. | swampert (100), golem (100), starmie (100) |
| `15-gym-blaine` | Delante de Blaine. | swampert (100), golem (100), starmie (100) |
| `16-one-island` | Isla Prima, con el Tri-Ticket y el meteorito de Celio. | swampert (100), golem (100), starmie (100) |
| `17-gym-giovanni` | Delante de Giovanni. | swampert (100), golem (100), starmie (100) |
| `18-elite-four` | Meseta Añil, delante de la puerta del Alto Mando. | swampert (100), golem (100), starmie (100) |
| `19-champion` | Tras los créditos, delante del laboratorio: Oak da la Pokédex Nacional con 60 capturados. | swampert (100), golem (100), starmie (100) |
| `20-four-island` | Cueva Glacial, antes de Lorelei y los Rocket. | swampert (100), golem (100), starmie (100) |
| `21-rocket-warehouse` | Isla Penta, delante del Almacén Rocket con las dos contraseñas. | swampert (100), golem (100), starmie (100) |
