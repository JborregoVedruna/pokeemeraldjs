/*
    Pegamento para saber qué casillas de cada juego de casillas se mueven (tileset_anims.c, que se compila dentro de este fichero para
    ver sus contadores): pone en marcha las animaciones de un par primario/secundario y las lleva fotograma a fotograma. Lo que
    cambia en la memoria de vídeo y en las paletas lo mira quien lo ejecuta (lib/tileAnimations.ts).
*/
#include "tileset_anims.c"

struct MapHeader gMapHeader;
struct PaletteFadeControl gPaletteFade;
u16 gPlttBufferUnfaded[PLTT_BUFFER_SIZE];

void Task_BattleTransition_Intro(u8 taskId) { }
/* La presentación del combate no está en marcha, y nada se está fundiendo. */
u8 FindTaskIdByFunc(TaskFunc func) { return TASK_NONE; }
void BlendPalette(u16 palOffset, u16 numEntries, u8 coeff, u32 blendColor) { }

static struct Tileset sTilesets[2];
static struct MapLayout sLayout;

/* Los números son los de gHostCallbacks (0, sin animación). Devuelve cada cuántos fotogramas vuelve a empezar cada contador. */
u32 HostStart(u32 primary, u32 secondary)
{
    sTilesets[0].callback = gHostCallbacks[primary];
    sTilesets[1].callback = gHostCallbacks[secondary];
    sLayout.primaryTileset = &sTilesets[0];
    sLayout.secondaryTileset = &sTilesets[1];
    gMapHeader.mapLayout = &sLayout;
    InitTilesetAnimations();
    return sPrimaryTilesetAnimCounterMax | (sSecondaryTilesetAnimCounterMax << 16);
}

void HostFrame(void)
{
    UpdateTilesetAnimations();
    TransferTilesetAnimsBuffer();
}

u32 HostPalettes(void) { return (u32)gPlttBufferUnfaded; }
