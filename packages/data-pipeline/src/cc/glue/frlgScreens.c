/*
    Pegamento entre las pantallas de Rojo Fuego (intro_frlg.c, title_screen_frlg.c) y pokejs. Se compila junto a los ficheros
    del decompilado (cc/engine.ts) y pone lo que allí depende del resto del juego: el arranque, los botones y a qué pantalla
    se pasa al acabar. Lo que empieza por Js lo pone el motor (ScreenMachine.ts).
*/
#include "global.h"
#include "bg.h"
#include "dma3.h"
#include "gpu_regs.h"
#include "intro.h"
#include "intro_frlg.h"
#include "main.h"
#include "main_menu.h"
#include "malloc.h"
#include "palette.h"
#include "random.h"
#include "scanline_effect.h"
#include "sound.h"
#include "sprite.h"
#include "task.h"
#include "title_screen.h"
#include "credits_frlg.h"
#include "event_data.h"
#include "field_camera.h"
#include "fieldmap.h"
#include "field_screen_effect.h"
#include "field_weather.h"
#include "gpu_regs.h"
#include "menu.h"
#include "overworld.h"
#include "tileset_anims.h"
#include "window.h"
#include "constants/rgb.h"
#include "constants/songs.h"

extern void JsCry(u32 species, s32 pan, s32 mode);
/* Los textos los escribe el motor (de los ficheros del idioma): el número de cada uno va en sus dos primeros bytes. */
extern void JsText(u32 text, u32 x, u32 y, u32 color);
extern void JsClearText(void);

/* Cómo ha acabado la pantalla. */
enum { SCREEN_RUNNING, SCREEN_PRESSED, SCREEN_TIMEOUT, SCREEN_NEXT };

static u32 sResult;

static void CB2_Done(void) { }
static void Finish(u32 result)
{
    sResult = result;
    SetMainCallback2(CB2_Done);
}

/* Lo que hay después de cada pantalla. */
void CB2_InitTitleScreen(void) { Finish(SCREEN_NEXT); }
void CB2_InitMainMenu(void) { Finish(SCREEN_PRESSED); }
void CB2_InitCopyrightScreenAfterTitleScreen(void) { Finish(SCREEN_TIMEOUT); }
void CB2_ExpansionIntro(void) { SetMainCallback2(CB2_SetUpIntroFrlg); }
void Task_HandleExpansionIntro(u8 taskId) { }
void CB2_InitResetRtcScreen(void) { Finish(SCREEN_PRESSED); }
void CB2_InitClearSaveDataScreen(void) { Finish(SCREEN_PRESSED); }
void CB2_InitBerryFixProgram(void) { Finish(SCREEN_PRESSED); }
bool8 CanResetRTC(void) { return FALSE; }
void CreateQuickstartHud(void) { }
void Quickstart(void) { }

/* Cable y GameCube: no los hay. */
void GameCubeMultiBoot_Main(struct GcmbStruct *pStruct) { }
void GameCubeMultiBoot_ExecuteProgram(struct GcmbStruct *pStruct) { }
void GameCubeMultiBoot_Init(struct GcmbStruct *pStruct) { }
void GameCubeMultiBoot_HandleSerialInterrupt(struct GcmbStruct *pStruct) { }
void GameCubeMultiBoot_Quit(void) { }
void ResetSerial(void) { }
void SerialCB(void) { }
void EnableInterrupts(u16 mask) { }
void DisableInterrupts(u16 mask) { }
void StartTimer1(void) { }
const u8 gMultiBootProgram_PokemonColosseum_Start[4] = {0};

void PlayCry_ByMode(enum Species species, s8 pan, u8 mode) { JsCry(species, pan, mode); }
void PlayCry_Normal(enum Species species, s8 pan) { JsCry(species, pan, 0); }

static void VBlankCB_Copyright(void)
{
    LoadOam();
    ProcessSpriteCopyRequests();
    TransferPlttBuffer();
}

static void CB2_Copyright(void)
{
    SetUpCopyrightScreenFrlg();
    AnimateSprites();
    BuildOamBuffer();
}

/* ---- Créditos: los mapas (Overworld_DoScrollSceneForCredits sin el resto del mundo). */
extern const struct MapLayout gHostLayouts[];
struct MapHeader gMapHeader;
struct SaveBlock1 gHostSave1;
struct SaveBlock2 gHostSave2;
struct SaveBlock1 *gSaveBlock1Ptr = &gHostSave1;
struct SaveBlock2 *gSaveBlock2Ptr = &gHostSave2;
u16 *gOverworldTilemapBuffer_Bg1;
u16 *gOverworldTilemapBuffer_Bg2;
u16 *gOverworldTilemapBuffer_Bg3;
bool8 gDisableMapMusicChangeOnMapLoad;
static const struct CreditsOverworldCmd *sPan;
static u8 ALIGNED(4) sTextTilemap[BG_SCREEN_SIZE];

static const struct BgTemplate sMapBgs[] =
{
    { .bg = 0, .charBaseIndex = 2, .mapBaseIndex = 31, .priority = 0 },
    { .bg = 1, .charBaseIndex = 0, .mapBaseIndex = 29, .priority = 1 },
    { .bg = 2, .charBaseIndex = 0, .mapBaseIndex = 28, .priority = 2 },
    { .bg = 3, .charBaseIndex = 0, .mapBaseIndex = 30, .priority = 3 },
};
static const struct WindowTemplate sNoWindows[] = { DUMMY_WIN_TEMPLATE };

bool8 FlagSet(u16 id) { return FALSE; }
bool8 FlagClear(u16 id) { return FALSE; }
void RunOnLoadMapScript(void) { }
void SetOccupiedSecretBaseEntranceMetatiles(struct MapEvents const *events) { }
void ClearMirageTowerPulseBlendEffect(void) { }

void CleanupOverworldWindowsAndTilemaps(void)
{
    JsClearText();
    FreeAllWindowBuffers();
    TRY_FREE_AND_SET_NULL(gOverworldTilemapBuffer_Bg3);
    TRY_FREE_AND_SET_NULL(gOverworldTilemapBuffer_Bg2);
    TRY_FREE_AND_SET_NULL(gOverworldTilemapBuffer_Bg1);
}

/* FadeSelectedPals y FadeScreen, sin el clima. */
void FadeSelectedPals(u8 mode, s8 delay, u32 palettes)
{
    if (mode == FADE_FROM_BLACK)
        BeginNormalPaletteFade(palettes, delay, 16, 0, RGB_BLACK);
    else
        BeginNormalPaletteFade(palettes, delay, 0, 16, RGB_BLACK);
}
void FadeScreen(u8 mode, s8 delay) { FadeSelectedPals(mode, delay, PALETTES_ALL); }

static void VBlankCB_Map(void)
{
    LoadOam();
    ProcessSpriteCopyRequests();
    FieldUpdateBgTilemapScroll();
    TransferPlttBuffer();
    TransferTilesetAnimsBuffer();
}

static void CameraCB_Pan(struct CameraObject *camera)
{
    camera->movementSpeedX = sPan->unk_0;
    camera->movementSpeedY = sPan->unk_2;
}

bool32 Overworld_DoScrollSceneForCredits(u8 *state, const struct CreditsOverworldCmd *script)
{
    s32 i;

    gMapHeader.mapLayout = &gHostLayouts[script[0].unk_4];
    gMapHeader.connections = NULL;
    gSaveBlock1Ptr->pos.x = script[1].unk_0;
    gSaveBlock1Ptr->pos.y = script[1].unk_2;
    sPan = &script[2];

    ResetTasks();
    ResetSpriteData();
    ResetPaletteFade();
    ResetBgsAndClearDma3BusyFlags(FALSE);
    InitBgsFromTemplates(0, sMapBgs, ARRAY_COUNT(sMapBgs));
    gOverworldTilemapBuffer_Bg1 = AllocZeroed(BG_SCREEN_SIZE);
    gOverworldTilemapBuffer_Bg2 = AllocZeroed(BG_SCREEN_SIZE);
    gOverworldTilemapBuffer_Bg3 = AllocZeroed(BG_SCREEN_SIZE);
    SetBgTilemapBuffer(1, gOverworldTilemapBuffer_Bg1);
    SetBgTilemapBuffer(2, gOverworldTilemapBuffer_Bg2);
    SetBgTilemapBuffer(3, gOverworldTilemapBuffer_Bg3);
    CpuFill32(0, sTextTilemap, sizeof(sTextTilemap));
    SetBgTilemapBuffer(0, sTextTilemap);
    InitWindows(sNoWindows);
    InitMap();
    ResetCameraUpdateInfo();
    ResetFieldCamera();
    InstallCameraPanAheadCallback();
    CopyPrimaryTilesetToVram(gMapHeader.mapLayout);
    CopySecondaryTilesetToVram(gMapHeader.mapLayout);
    /* Los tiles se copian en el acto: así se sueltan sus memorias. */
    while (FreeTempTileDataBuffersIfPossible())
        ProcessDma3Requests();
    LoadMapTilesetPalettes(gMapHeader.mapLayout);
    DrawWholeMapView();
    InitTilesetAnimations();
    SetGpuReg(REG_OFFSET_MOSAIC, 0);
    SetGpuReg(REG_OFFSET_WIN1H, WIN_RANGE(255, 255));
    SetGpuReg(REG_OFFSET_WIN1V, WIN_RANGE(255, 255));
    SetGpuReg(REG_OFFSET_DISPCNT, DISPCNT_MODE_0 | DISPCNT_OBJ_1D_MAP | DISPCNT_OBJ_ON | DISPCNT_WIN0_ON | DISPCNT_WIN1_ON);
    for (i = 0; i < 4; i++)
    {
        ShowBg(i);
        ChangeBgX(i, 0, BG_COORD_SET);
        ChangeBgY(i, 0, BG_COORD_SET);
    }
    FadeSelectedPals(FADE_FROM_BLACK, 0, 0x3FFFFFFF);
    gFieldCamera.callback = CameraCB_Pan;
    SetVBlankCallback(VBlankCB_Map);
    return TRUE;
}

void Overworld_CreditsMainCB(void)
{
    RunTasks();
    AnimateSprites();
    CameraUpdateNoObjectRefresh();
    UpdateCameraPanning();
    BuildOamBuffer();
    UpdatePaletteFade();
    UpdateTilesetAnimations();
    DoScheduledBgTilemapCopiesToVram();
}

void AddTextPrinterParameterized4(u8 windowId, u8 fontId, u8 left, u8 top, u8 letterSpacing, u8 lineSpacing, const u8 *color, s8 speed, const u8 *str)
{
    /* El rótulo de cada página va antes que los nombres: borra lo anterior. */
    if (left != 8)
        JsClearText();
    JsText(str[0] | (str[1] << 8), left, 32 + top, color[1]);
}
void Menu_LoadStdPalAt(u16 offset)
{
    /* Basta con que se sepa cuánto se ha fundido el texto. */
    gPlttBufferUnfaded[offset + 1] = gPlttBufferFaded[offset + 1] = RGB_WHITE;
}

/* Los cuatro que salen en grande, de frente. */
static const u32 sCharizardPic[] = INCGFX_U32("graphics/pokemon/charizard/anim_front.png", ".4bpp.smol");
static const u16 sCharizardPal[] = INCGFX_U16("graphics/pokemon/charizard/normal.pal", ".gbapal");
static const u32 sVenusaurPic[] = INCGFX_U32("graphics/pokemon/venusaur/anim_front.png", ".4bpp.smol");
static const u16 sVenusaurPal[] = INCGFX_U16("graphics/pokemon/venusaur/normal.pal", ".gbapal");
static const u32 sBlastoisePic[] = INCGFX_U32("graphics/pokemon/blastoise/anim_front.png", ".4bpp.smol");
static const u16 sBlastoisePal[] = INCGFX_U16("graphics/pokemon/blastoise/normal.pal", ".gbapal");
static const u32 sPikachuPic[] = INCGFX_U32("graphics/pokemon/pikachu/anim_front.png", ".4bpp.smol");
static const u16 sPikachuPal[] = INCGFX_U16("graphics/pokemon/pikachu/normal.pal", ".gbapal");

u16 CreateTrainerCardMonIconSprite(enum Species species, bool8 isShiny, u32 personality, bool8 isFrontPic, u16 destX, u16 destY, u8 paletteSlot, u8 windowId)
{
    const u32 *pic = species == SPECIES_CHARIZARD ? sCharizardPic : species == SPECIES_VENUSAUR ? sVenusaurPic : species == SPECIES_BLASTOISE ? sBlastoisePic : sPikachuPic;
    const u16 *pal = species == SPECIES_CHARIZARD ? sCharizardPal : species == SPECIES_VENUSAUR ? sVenusaurPal : species == SPECIES_BLASTOISE ? sBlastoisePal : sPikachuPal;

    BlitBitmapRectToWindow(windowId, (const u8 *)pic, 0, 0, 64, 64, destX, destY, 64, 64);
    LoadPalette(pal, BG_PLTT_ID(paletteSlot), PLTT_SIZE_4BPP);
    return 0;
}
void PlayCry_NormalNoDucking(enum Species species, s8 pan, s8 volume, u8 priority) { JsCry(species, pan, 0); }

/* Los créditos empiezan con el mapa del final ya a la vista: aquí, en negro, con sus fondos listos para el rótulo. */
static void StartCredits(u32 gender)
{
    gSaveBlock2Ptr->playerGender = gender;
    ResetBgsAndClearDma3BusyFlags(FALSE);
    InitBgsFromTemplates(0, sMapBgs, ARRAY_COUNT(sMapBgs));
    CpuFill32(0, sTextTilemap, sizeof(sTextTilemap));
    SetBgTilemapBuffer(0, sTextTilemap);
    InitWindows(sNoWindows);
    ResetPaletteFade();
    SetGpuReg(REG_OFFSET_DISPCNT, DISPCNT_OBJ_1D_MAP | DISPCNT_OBJ_ON);
    ShowBg(0);
    SetVBlankCallback(VBlankCB_Copyright);
    CB2_StartCreditsSequence();
}

/* 0, el copyright y la película; 1, la portada; 2 y 3, los créditos, con el chico o con la chica. */
void HostScreen(u32 screen, u32 seed)
{
    InitGpuRegManager();
    InitHeap(gHeap, HEAP_SIZE);
    SeedRng(seed);
    sResult = SCREEN_RUNNING;
    gMain.state = 0;
    gMain.vblankCallback = NULL;
    if (screen >= 2)
        StartCredits(screen - 2);
    else
        SetMainCallback2(screen == 0 ? CB2_Copyright : CB2_InitTitleScreenFrlg);
}

/* Un fotograma: los botones recién pulsados y los que siguen pulsados. Devuelve cómo ha acabado, o 0. */
u32 HostFrame(u32 newKeys, u32 heldKeys)
{
    gMain.newKeys = newKeys;
    gMain.heldKeys = heldKeys;
    gMain.newAndRepeatedKeys = newKeys;
    if (sResult == SCREEN_RUNNING)
        gMain.callback2();
    if (gMain.vblankCallback != NULL)
        gMain.vblankCallback();
    CopyBufferedValuesToGpuRegs();
    ProcessDma3Requests();
    return sResult;
}
