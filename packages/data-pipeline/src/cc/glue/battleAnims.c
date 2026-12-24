/*
    Pegamento entre las animaciones de combate del original y pokejs. Se compila junto a los ficheros del decompilado
    (cc/compiler.ts) y sustituye lo que allí depende del resto del juego: los datos de los Pokémon, los recuadros de PS,
    la carga de sus dibujos y el arranque de la pantalla. Lo que empieza por Js lo pone el motor (AnimMachine.ts).
*/
#include "global.h"
#include "battle.h"
#include "battle_anim.h"
#include "battle_bg.h"
#include "battle_gfx_sfx_util.h"
#include "battle_gimmick.h"
#include "battle_interface.h"
#include "battle_main.h"
#include "battle_util.h"
#include "bg.h"
#include "contest.h"
#include "data.h"
#include "decompress.h"
#include "dma3.h"
#include "gpu_regs.h"
#include "graphics.h"
#include "main.h"
#include "malloc.h"
#include "move.h"
#include "palette.h"
#include "pokemon.h"
#include "random.h"
#include "scanline_effect.h"
#include "sound.h"
#include "sprite.h"
#include "task.h"
#include "constants/battle_anim.h"
#include "constants/moves.h"
#include "constants/rgb.h"
#include "rtc.h"
#include "field_weather.h"
#include "constants/songs.h"

extern void JsLoadPic(void *dest, u32 species, bool32 isFront);
extern const u16 *JsPalette(u32 species, bool32 isFront);
extern void JsCry(u32 species, s32 pan, s32 mode);

/* Lo que se sabe de cada combatiente. */
struct HostMon
{
    u32 species;
    u32 personality;
    u32 shiny;
    u32 hp;
    u32 maxHP;
    u32 ball;
    u32 moveType;
};

struct HostMon gHostMons[MAX_BATTLERS_COUNT];
struct SpeciesInfo gSpeciesInfo[NUM_SPECIES + 1];
u32 gHostMoveType;
u32 gHostMoveCategory;
u32 gHostMoveTarget;
u32 gHostWeather;
struct BattleStruct gHostBattleStruct;
u16 gHostPicPalette[16];

struct Pokemon *GetBattlerMon(enum BattlerId battler) { return (struct Pokemon *)&gHostMons[battler]; }
struct Pokemon *GetBattlerParty(enum BattlerId battler) { return (struct Pokemon *)&gHostMons[battler]; }
struct Pokemon *GetIllusionMonPtr(enum BattlerId battler) { return NULL; }
enum Species GetIllusionMonSpecies(enum BattlerId battler) { return SPECIES_NONE; }
enum Species GetBattlerVisualSpecies(enum BattlerId battler) { return gHostMons[battler].species; }

u32 GetMonData2(struct Pokemon *mon, s32 field)
{
    struct HostMon *m = (struct HostMon *)mon;
    switch (field)
    {
    case MON_DATA_SPECIES: return m->species;
    case MON_DATA_PERSONALITY: return m->personality;
    case MON_DATA_IS_SHINY: return m->shiny;
    case MON_DATA_HP: return m->hp;
    case MON_DATA_MAX_HP: return m->maxHP;
    case MON_DATA_POKEBALL: return m->ball;
    }
    return 0;
}
u32 GetMonData3(struct Pokemon *mon, s32 field, u8 *data) { return GetMonData2(mon, field); }
void SetMonData(struct Pokemon *mon, s32 field, const void *dataArg) { }
bool32 IsMonShiny(struct Pokemon *mon) { return ((struct HostMon *)mon)->shiny; }
enum Species SanitizeSpeciesId(enum Species species) { return species; }
enum Species GetUnownSpeciesId(u32 personality) { return SPECIES_UNOWN; }
enum Species GetFormSpeciesId(enum Species speciesId, u8 formId) { return speciesId; }
enum Species GetGMaxTargetSpecies(enum Species species) { return species; }
bool32 IsPersonalityFemale(enum Species species, u32 personality) { return FALSE; }

void HandleLoadSpecialPokePic(bool32 isFrontPic, void *dest, s32 species, u32 personality) { JsLoadPic(dest, species, isFrontPic); }
void LoadSpecialPokePic(void *dest, s32 species, u32 personality, bool8 isFrontPic) { JsLoadPic(dest, species, isFrontPic); }
const u16 *GetMonFrontSpritePal(struct Pokemon *mon) { return JsPalette(((struct HostMon *)mon)->species, TRUE); }
const u16 *GetMonSpritePalFromSpeciesAndPersonality(enum Species species, bool32 isShiny, u32 personality) { return JsPalette(species, TRUE); }

/* Recuadros de PS: los dibuja la escena. */
void UpdateOamPriorityInAllHealthboxes(u8 priority, bool32 hideHPBoxes) { }
void UpdateHealthboxAttribute(u8 healthboxSpriteId, struct Pokemon *mon, u8 elementId) { }
void UpdateNickInHealthbox(u8 healthboxSpriteId, struct Pokemon *mon) { }
void TryAddPokeballIconToHealthbox(u8 healthboxSpriteId, bool8 noStatus) { }
void UpdateIndicatorVisibilityAndType(u32 healthboxId, bool32 invisible) { }
void SetHealthboxSpriteVisible(u8 healthboxSpriteId) { }
void SetHealthboxSpriteInvisible(u8 healthboxSpriteId) { }
enum BattleCoordTypes GetBattlerCoordsIndex(enum BattlerId battler) { return IsDoubleBattle() ? BATTLE_COORDS_DOUBLES : BATTLE_COORDS_SINGLES; }
u8 CreateBattlerHealthboxSprites(enum BattlerId battler) { return MAX_SPRITES; }

/* Reglas del combate que consultan algunas animaciones. */
enum Gimmick GetActiveGimmick(enum BattlerId battler) { return GIMMICK_NONE; }
bool32 IsGigantamaxed(enum BattlerId battler) { return FALSE; }
enum Type GetBattlerTeraType(enum BattlerId battler) { return TYPE_NONE; }
u16 GetTeraTypeRGB(enum Type type) { return RGB_WHITE; }
enum Ability GetBattlerAbility(enum BattlerId battler) { return ABILITY_NONE; }
enum HoldEffect GetBattlerHoldEffect(enum BattlerId battler) { return HOLD_EFFECT_NONE; }
u32 GetAttackerWeather(enum BattlerId battler) { return gHostWeather; }
u32 GetWeather(void) { return gHostWeather; }
enum Type GetBattleMoveType(enum Move move) { return gHostMoveType; }
enum DamageCategory GetBattleMoveCategory(enum Move move) { return gHostMoveCategory; }
enum MoveTarget GetBattlerMoveTargetType(enum BattlerId battler, enum Move move) { return gHostMoveTarget; }
bool32 IsAnyTerrainAffected(void) { return gFieldTimers.terrain != B_TERRAIN_NONE; }
u32 GetBattlerAffectionHearts(enum BattlerId battler) { return 5; }
u8 GetCurrentMapBattleScene(void) { return 0; }
void SwitchTwoBattlersInParty(enum BattlerId battler1, enum BattlerId battler2) { }
u32 GetNumberOfActiveOWEs(void) { return 0; }
void RemoveOldestGeneratedOWE(void) { }
void CB2_Overworld(void) { }
bool32 IsGhostBattleWithoutScope(void) { return FALSE; }
void BattleAnimateFrontSprite(struct Sprite *sprite, enum Species species, bool8 noCry, u8 panMode) { }
void BattleAnimateBackSprite(struct Sprite *sprite, enum Species species) { }
u8 GetTrainerClassFromId(u16 trainerId) { return 0; }

/* Gritos. */
void PlayCry_ByMode(enum Species species, s8 pan, u8 mode) { JsCry(species, pan, mode); }
void PlayCry_DuckNoRestore(enum Species species, s8 pan, u8 mode) { JsCry(species, pan, mode); }
void PlayCry_Normal(enum Species species, s8 pan) { JsCry(species, pan, 0); }
void PlayCry_ReleaseDouble(enum Species species, s8 pan, u8 mode) { JsCry(species, pan, mode); }

void HostContestBgs(void);

u32 RandomWeightedArray(enum RandomTag tag, u32 sum, u32 n, const u16 *weights) { return RandomWeightedArrayDefault(tag, sum, n, weights); }
struct Time gLocalTime;
void HostTime(u32 hours, u32 minutes)
{
    gLocalTime.hours = hours;
    gLocalTime.minutes = minutes;
}

/* Hoja de sprites comprimida: aquí ya no lo está. */
extern void *malloc_and_decompress(const void *src, u32 *size);
u16 LoadCompressedSpriteSheetUsingHeap(const struct CompressedSpriteSheet *src)
{
    struct SpriteSheet sheet;
    void *buffer = malloc_and_decompress(src->data, NULL);
    u16 start;
    sheet.data = buffer;
    sheet.size = src->size;
    sheet.tag = src->tag;
    start = LoadSpriteSheet(&sheet);
    Free(buffer);
    return start;
}

/* Los dibujos nuevos de las animaciones (B_NEW_*): un bit por cada función, en el orden de PARTICLES (AnimPlayer.ts). */
struct HostParticle { u32 bit; u32 tag; const u32 *gfx; const u16 *pal; };
static const u32 sNewElectricTiles[] = INCGFX_U32("graphics/battle_anims/backgrounds/new_electric_terrain.png", ".4bpp.smol");
static const u16 sNewElectricPalette[] = INCGFX_U16("graphics/battle_anims/backgrounds/new_electric_terrain.pal", ".gbapal");
static const u32 sNewElectricMap[] = INCGFX_U32("graphics/battle_anims/backgrounds/new_electric_terrain.bin", ".smolTM");
static const u32 sNewGrassyTiles[] = INCGFX_U32("graphics/battle_anims/backgrounds/new_grassy_terrain.png", ".4bpp.smol");
static const u16 sNewGrassyPalette[] = INCGFX_U16("graphics/battle_anims/backgrounds/new_grassy_terrain.pal", ".gbapal");
static const u32 sNewGrassyMap[] = INCGFX_U32("graphics/battle_anims/backgrounds/new_grassy_terrain.bin", ".smolTM");
static const u32 sNewMistyTiles[] = INCGFX_U32("graphics/battle_anims/backgrounds/new_misty_terrain.png", ".4bpp.smol");
static const u16 sNewMistyPalette[] = INCGFX_U16("graphics/battle_anims/backgrounds/new_misty_terrain.pal", ".gbapal");
static const u32 sNewMistyMap[] = INCGFX_U32("graphics/battle_anims/backgrounds/new_misty_terrain.bin", ".smolTM");
static const u32 sNewPsychicTiles[] = INCGFX_U32("graphics/battle_anims/backgrounds/new_psychic_terrain.png", ".4bpp.smol");
static const u16 sNewPsychicPalette[] = INCGFX_U16("graphics/battle_anims/backgrounds/new_psychic_terrain.pal", ".gbapal");
static const u32 sNewPsychicMap[] = INCGFX_U32("graphics/battle_anims/backgrounds/new_psychic_terrain.bin", ".smolTM");

void HostNewLook(u32 mask, bool32 terrains)
{
    static const struct HostParticle sParticles[] =
    {
        { 0, ANIM_TAG_SWORD, gBattleAnimSpriteGfx_NewSword, gBattleAnimSpritePal_NewSword },
        { 1, ANIM_TAG_SEED, gBattleAnimSpriteGfx_NewLeechSeed, gBattleAnimSpritePal_NewLeechSeed },
        { 2, ANIM_TAG_HORN_HIT, gBattleAnimSpriteGfx_NewHornHit, gBattleAnimSpritePal_NewHornHit }, /* En expansion solo cambia la paleta, que es igual: el dibujo nuevo no se usaba. */
        { 3, ANIM_TAG_ROCKS, gBattleAnimSpriteGfx_NewRocks, gBattleAnimSpritePal_NewRocks },
        { 4, ANIM_TAG_LEAF, gBattleAnimSpriteGfx_NewLeaf, gBattleAnimSpritePal_NewLeaf },
        { 5, ANIM_TAG_SMALL_EMBER, gBattleAnimSpriteGfx_NewEmbers, gBattleAnimSpritePal_NewEmbers },
        { 6, ANIM_TAG_EYE, gBattleAnimSpriteGfx_NewEye, gBattleAnimSpritePal_NewEye },
        { 7, ANIM_TAG_SHARP_TEETH, gBattleAnimSpriteGfx_NewTeeth, gBattleAnimSpritePal_NewTeeth },
        { 8, ANIM_TAG_HANDS_AND_FEET, gBattleAnimSpriteGfx_NewHandsAndFeet, gBattleAnimSpritePal_NewHandsAndFeet },
        { 9, ANIM_TAG_SPIKES, gBattleAnimSpriteGfx_NewSpikes, gBattleAnimSpritePal_NewSpikes },
        { 9, ANIM_TAG_TOXIC_SPIKES, gBattleAnimSpriteGfx_NewSpikes, NULL },
        { 10, ANIM_TAG_ROUND_SHADOW, gBattleAnimSpriteGfx_NewFly, gBattleAnimSpritePal_NewFly },
        { 11, ANIM_TAG_NAIL, gBattleAnimSpriteGfx_NewNail, NULL },
        { 12, ANIM_TAG_POKEBALL, gBattleAnimSpriteGfx_NewPokeball, gBattleAnimSpritePal_NewPokeball },
        { 13, ANIM_TAG_GREEN_STAR, gBattleAnimSpriteGfx_NewGreenStar, gBattleAnimSpritePal_NewGreenStar },
        { 14, ANIM_TAG_IMPACT, NULL, gBattleAnimSpritePal_NewImpact },
    };
    u32 i;

    for (i = 0; i < ARRAY_COUNT(sParticles); i++)
    {
        struct BattleAnimation *anim = (struct BattleAnimation *)&gBattleAnimTable[GET_TRUE_SPRITE_INDEX(sParticles[i].tag)];
        if (!(mask & (1u << sParticles[i].bit)))
            continue;
        if (sParticles[i].gfx != NULL)
            anim->pic.data = sParticles[i].gfx;
        if (sParticles[i].pal != NULL)
            anim->palette.data = sParticles[i].pal;
    }
    /* Surf: ANIM_SURF_PAL_SURF pasa a ser la paleta nueva. */
    if (mask & (1u << 15))
        CpuCopy16(gBattleAnimSpritePal_NewSurf, (void *)gBattleAnimBgPalette_Surf, 32);
    if (terrains)
    {
        struct BattleAnimBackground *bgs = (struct BattleAnimBackground *)gBattleAnimBackgroundTable;
        bgs[BG_ELECTRIC_TERRAIN].image = sNewElectricTiles;
        bgs[BG_ELECTRIC_TERRAIN].palette = sNewElectricPalette;
        bgs[BG_ELECTRIC_TERRAIN].tilemap = sNewElectricMap;
        bgs[BG_GRASSY_TERRAIN].image = sNewGrassyTiles;
        bgs[BG_GRASSY_TERRAIN].palette = sNewGrassyPalette;
        bgs[BG_GRASSY_TERRAIN].tilemap = sNewGrassyMap;
        bgs[BG_MISTY_TERRAIN].image = sNewMistyTiles;
        bgs[BG_MISTY_TERRAIN].palette = sNewMistyPalette;
        bgs[BG_MISTY_TERRAIN].tilemap = sNewMistyMap;
        bgs[BG_PSYCHIC_TERRAIN].image = sNewPsychicTiles;
        bgs[BG_PSYCHIC_TERRAIN].palette = sNewPsychicPalette;
        bgs[BG_PSYCHIC_TERRAIN].tilemap = sNewPsychicMap;
    }
}

static void SetUpVideo(void)
{
    ResetPaletteFade();
    CpuFill32(0, (void *)(VRAM), VRAM_SIZE);
    ResetBgsAndClearDma3BusyFlags(0);
}

static void ShowBgs(void)
{
    s32 i;
    for (i = 0; i < 4; i++)
        ShowBg(i);
    SetGpuReg(REG_OFFSET_MOSAIC, 0);
    SetGpuReg(REG_OFFSET_BLDCNT, 0);
    SetGpuReg(REG_OFFSET_BLDALPHA, 0);
    SetGpuReg(REG_OFFSET_BLDY, 0);
    SetGpuReg(REG_OFFSET_WININ, WININ_WIN0_BG_ALL | WININ_WIN0_OBJ | WININ_WIN0_CLR | WININ_WIN1_BG_ALL | WININ_WIN1_OBJ | WININ_WIN1_CLR);
    SetGpuReg(REG_OFFSET_WINOUT, WINOUT_WIN01_BG_ALL | WINOUT_WIN01_OBJ | WINOUT_WIN01_CLR | WINOUT_WINOBJ_BG_ALL | WINOUT_WINOBJ_OBJ | WINOUT_WINOBJ_CLR);
    SetGpuReg(REG_OFFSET_DISPCNT, DISPCNT_OBJWIN_ON | DISPCNT_WIN0_ON | DISPCNT_OBJ_ON | DISPCNT_OBJ_1D_MAP | DISPCNT_BG0_ON | DISPCNT_BG1_ON | DISPCNT_BG2_ON | DISPCNT_BG3_ON);
}

/* Orden Lista mira quién da las órdenes (AnimTask_GetCommanderType), esté donde esté gEffectBattler. */
void HostCommander(u32 species)
{
    s32 i;

    for (i = 0; i < MAX_BATTLERS_COUNT; i++)
        gBattleStruct->battlerState[i].commanderSpecies = species;
}

/* CB2_InitBattleInternal y CB2_StartContest sin lo que no se ve en una animación. */
void HostInit(u32 environment, u32 terrain, u32 battlers, bool32 contest, u32 seed)
{
    s32 i;

    InitGpuRegManager();
    InitHeap(gHeap, HEAP_SIZE);
    SeedRng(seed);
    gMain.inBattle = !contest;
    gBattleStruct = &gHostBattleStruct;
    AllocateBattleSpritesData();
    AllocateMonSpritesGfx();
    if (contest)
    {
        gContestResources = AllocZeroed(sizeof(struct ContestResources));
        gContestResources->contest = AllocZeroed(sizeof(struct Contest));
        gContestResources->status = AllocZeroed(sizeof(struct ContestantStatus) * CONTESTANT_COUNT);
        gContestResources->moveAnim = AllocZeroed(sizeof(struct ContestMoveAnimData));
        gContestResources->contestBgTilemaps[1] = AllocZeroed(0x1000);
        gContestResources->contestBgTilemaps[3] = AllocZeroed(0x1000);
        gContestResources->animBgTileBuffer = AllocZeroed(0x2000);
        gBattleAnimBgTileBuffer = gContestResources->animBgTileBuffer;
        gBattleAnimBgTilemapBuffer = gContestResources->contestBgTilemaps[1];
    }
    else
    {
        gBattleAnimBgTileBuffer = AllocZeroed(0x2000);
        gBattleAnimBgTilemapBuffer = AllocZeroed(0x1000);
    }
    SetUpVideo();
    ScanlineEffect_Clear();
    if (contest)
    {
        HostContestBgs();
        LoadContestBgAfterMoveAnim();
    }
    else
    {
        InitBgsFromTemplates(0, gBattleBgTemplates, 4);
        SetBgTilemapBuffer(1, gBattleAnimBgTilemapBuffer);
        SetBgTilemapBuffer(2, gBattleAnimBgTilemapBuffer);
    }
    ResetSpriteData();
    ResetTasks();
    FreeAllSpritePalettes();
    gReservedSpritePaletteCount = MAX_BATTLERS_COUNT;
    ShowBgs();
    if (!contest)
    {
        /* Así los deja BattleIntroSlide al acabar. */
        SetBgAttribute(1, BG_ATTR_CHARBASEINDEX, 0);
        SetBgAttribute(2, BG_ATTR_CHARBASEINDEX, 0);
        SetGpuReg(REG_OFFSET_BG1CNT, BGCNT_PRIORITY(0) | BGCNT_CHARBASE(0) | BGCNT_16COLOR | BGCNT_SCREENBASE(28) | BGCNT_TXT256x512);
        SetGpuReg(REG_OFFSET_BG2CNT, BGCNT_PRIORITY(0) | BGCNT_CHARBASE(0) | BGCNT_16COLOR | BGCNT_SCREENBASE(30) | BGCNT_TXT512x256);
    }
    gBattleEnvironment = environment;
    gFieldTimers.terrain = terrain;
    gBattlersCount = battlers;
    if (battlers == 4)
        gBattleTypeFlags = BATTLE_TYPE_DOUBLE;
    for (i = 0; i < MAX_BATTLERS_COUNT; i++)
    {
        gBattlerPositions[i] = i < battlers ? i : B_POSITION_ABSENT;
        gBattlerSpriteIds[i] = MAX_SPRITES;
        gHealthboxSpriteIds[i] = MAX_SPRITES;
        gBattleSpritesDataPtr->healthBoxesData[i].shadowSpriteIdPrimary = MAX_SPRITES;
        gBattleSpritesDataPtr->healthBoxesData[i].shadowSpriteIdSecondary = MAX_SPRITES;
        gAbsentBattlerFlags |= 1u << i;
    }
    if (!contest)
    {
        if (terrain != B_TERRAIN_NONE)
            DrawTerrainTypeBattleBackground();
        else
            DrawMainBattleBackground();
        LoadAndCreateEnemyShadowSprites();
    }
    ClearBattleAnimationVars();
}

void HostSpecies(u32 species, u32 frontSize, u32 frontY, u32 backSize, u32 backY, u32 elevation, u32 shadow, s32 shadowX, s32 shadowY)
{
    struct SpeciesInfo *info = (struct SpeciesInfo *)&gSpeciesInfo[species];
    info->frontPicSize = frontSize;
    info->frontPicYOffset = frontY;
    info->backPicSize = backSize;
    info->backPicYOffset = backY;
    info->enemyMonElevation = elevation;
    info->enemyShadowSize = shadow;
    info->suppressEnemyShadow = shadow > 3;
    info->enemyShadowXOffset = shadowX;
    info->enemyShadowYOffset = shadowY;
}

void CreateBattlerSprite(enum BattlerId battler)
{
    struct Sprite *sprite;
    u32 position;
    u32 species = gHostMons[battler].species;

    if (species == SPECIES_NONE)
        return;
    position = GetBattlerPosition(battler);
    JsLoadPic(gMonSpritesGfxPtr->spritesGfx[position], species, !IsOnPlayerSide(battler));
    LoadPalette(JsPalette(species, !IsOnPlayerSide(battler)), OBJ_PLTT_ID(battler), PLTT_SIZE_4BPP);
    LoadPalette(JsPalette(species, !IsOnPlayerSide(battler)), BG_PLTT_ID(8) + BG_PLTT_ID(battler), PLTT_SIZE_4BPP);
    gMultiuseSpriteTemplate = gMonSpritesGfxPtr->templates[position];
    gMultiuseSpriteTemplate.anims = gAnims_MonPic;
    gMultiuseSpriteTemplate.paletteTag = species;
    gBattlerSpriteIds[battler] = CreateSprite(&gMultiuseSpriteTemplate, GetBattlerSpriteCoord(battler, BATTLER_COORD_X_2), GetBattlerSpriteDefault_Y(battler), GetBattlerSpriteSubpriority(battler));
    sprite = &gSprites[gBattlerSpriteIds[battler]];
    sprite->data[0] = battler;
    sprite->data[2] = species;
    sprite->oam.paletteNum = battler;
    sprite->callback = SpriteCallbackDummy;
    StartSpriteAnim(sprite, 0);
    SetBattlerShadowSpriteCallback(battler, species);
}

/* Lo que será cuando la animación lo cambie (Transformación no: las formas). */
void HostForm(u32 battler, u32 species)
{
    gHostMons[battler].species = species;
    gBattleMons[battler].species = species;
}

/* BtlController_HandleLoadMonSprite con el Pokémon ya en su sitio. */
void HostBattler(u32 battler, u32 species, u32 personality, u32 hp, u32 maxHP, bool32 visible, bool32 substitute, s32 dx, s32 dy)
{
    struct Sprite *sprite;

    gHostMons[battler].species = species;
    gHostMons[battler].personality = personality;
    gHostMons[battler].hp = hp;
    gHostMons[battler].maxHP = maxHP;
    gBattleMons[battler].species = species;
    gBattleMons[battler].hp = hp;
    gBattleMons[battler].maxHP = maxHP;
    gBattleMons[battler].personality = personality;
    gAbsentBattlerFlags &= ~(1u << battler);
    gBattlerPartyIndexes[battler] = battler >> 1;
    CreateBattlerSprite(battler);
    sprite = &gSprites[gBattlerSpriteIds[battler]];
    sprite->x += dx;
    sprite->y += dy;
    sprite->invisible = !visible;
    gBattleSpritesDataPtr->battlerData[battler].invisible = !visible;
    gBattleSpritesDataPtr->battlerData[battler].behindSubstitute = substitute;
}

/* CreateContestantSprite. */
void HostContestant(u32 species, u32 personality)
{
    struct Sprite *sprite;

    gHostMons[2].species = species;
    gHostMons[2].personality = personality;
    gBattlerPositions[0] = B_POSITION_PLAYER_LEFT;
    gBattlerPositions[1] = B_POSITION_OPPONENT_LEFT;
    gBattlerPositions[2] = B_POSITION_OPPONENT_RIGHT;
    gBattlerPositions[3] = B_POSITION_PLAYER_RIGHT;
    gContestResources->moveAnim->species = species;
    gContestResources->moveAnim->personality = personality;
    JsLoadPic(gMonSpritesGfxPtr->spritesGfx[B_POSITION_PLAYER_LEFT], species, FALSE);
    LoadPalette(JsPalette(species, FALSE), OBJ_PLTT_ID(2), PLTT_SIZE_4BPP);
    gMultiuseSpriteTemplate = gMonSpritesGfxPtr->templates[B_POSITION_PLAYER_LEFT];
    gMultiuseSpriteTemplate.anims = gAnims_MonPic;
    gMultiuseSpriteTemplate.paletteTag = species;
    gBattlerSpriteIds[2] = CreateSprite(&gMultiuseSpriteTemplate, 0x70, GetBattlerSpriteFinal_Y(2, species, FALSE), 30);
    sprite = &gSprites[gBattlerSpriteIds[2]];
    sprite->oam.paletteNum = 2;
    sprite->oam.priority = 2;
    sprite->subpriority = GetBattlerSpriteSubpriority(2);
    sprite->callback = SpriteCallbackDummy;
    sprite->data[0] = 2;
    sprite->data[2] = species;
    sprite->affineAnims = gAffineAnims_BattleSpriteContest;
    StartSpriteAffineAnim(sprite, BATTLER_AFFINE_NORMAL);
    /* El objetivo: un sprite que no se ve (CreateContestantBoxBlinkSprites / sTargetSprite del original). */
    gBattlerSpriteIds[3] = CreateInvisibleSpriteWithCallback(SpriteCallbackDummy);
    InitSpriteAffineAnim(&gSprites[gBattlerSpriteIds[3]]);
    sprite = &gSprites[gBattlerSpriteIds[3]];
    sprite->x = GetBattlerSpriteCoord(3, BATTLER_COORD_X);
    sprite->y = GetBattlerSpriteCoord(3, BATTLER_COORD_Y);
    sprite->invisible = TRUE;
    gBattlerAttacker = 2;
}

void HostContestTarget(u32 species)
{
    gContestResources->moveAnim->targetSpecies = species;
    gContestResources->moveAnim->hasTargetAnim = TRUE;
}

void HostContestBgs(void)
{
    static const struct BgTemplate sBgs[] =
    {
        { .bg = 0, .charBaseIndex = 0, .mapBaseIndex = 24, .screenSize = 2, .paletteMode = 0, .priority = 0, .baseTile = 0 },
        { .bg = 1, .charBaseIndex = 2, .mapBaseIndex = 30, .screenSize = 2, .paletteMode = 0, .priority = 1, .baseTile = 0 },
        { .bg = 2, .charBaseIndex = 0, .mapBaseIndex = 28, .screenSize = 2, .paletteMode = 0, .priority = 0, .baseTile = 0 },
        { .bg = 3, .charBaseIndex = 0, .mapBaseIndex = 26, .screenSize = 0, .paletteMode = 0, .priority = 3, .baseTile = 0 },
    };
    InitBgsFromTemplates(0, sBgs, 4);
    SetBgTilemapBuffer(1, gContestResources->contestBgTilemaps[1]);
    SetBgTilemapBuffer(3, gContestResources->contestBgTilemaps[3]);
    SetBgAttribute(3, BG_ATTR_WRAPAROUND, 1);
}

void HostMove(u32 type, u32 category, u32 target, u32 weather, u32 item)
{
    gHostMoveType = type;
    gHostMoveCategory = category;
    gHostMoveTarget = target;
    gHostWeather = weather;
    gLastUsedItem = item;
}

void HostLaunch(u32 animType, u32 animId, u32 attacker, u32 target, u32 effect, u32 turn, u32 damage, u32 power, u32 friendship, u32 arg)
{
    gBattlerAttacker = attacker;
    gBattlerTarget = target;
    gEffectBattler = effect;
    gBattleMons[attacker].item = gLastUsedItem;
    gBattleAnimAttacker = attacker;
    gBattleAnimTarget = target;
    gBattleSpritesDataPtr->animationData->animArg = arg;
    gAnimMoveTurn = turn;
    gAnimMoveDmg = damage;
    gAnimMovePower = power;
    gAnimFriendship = friendship;
    /* Maldición mira el tipo del que la usa (jumpifuseroftype); el motor ya lo dice con el turno: 0, Fantasma. */
    gBattleMons[attacker].types[0] = gBattleMons[attacker].types[1] = gBattleMons[attacker].types[2]
        = (animType == ANIM_TYPE_MOVE && animId == MOVE_CURSE && turn == 0) ? TYPE_GHOST : TYPE_NORMAL;
    /* AnimTask_SafariGetReaction mira qué ha hecho el salvaje. */
    if (animType == ANIM_TYPE_GENERAL && animId == B_ANIM_SAFARI_REACTION)
        gBattleCommunication[MULTISTRING_CHOOSER] = arg;
    if (animType == ANIM_TYPE_MOVE)
        gCurrentMove = animId;
    LaunchBattleAnimation(animType, animId);
}

/* Un fotograma de BattleMainCB2 con la animación en marcha (WaitForMoveAnim…). Devuelve si sigue. */
bool32 HostFrame(void)
{
    if (gAnimScriptActive)
        gAnimScriptCallback();
    AnimateSprites();
    BuildOamBuffer();
    UpdatePaletteFade();
    RunTasks();
    ProcessDma3Requests();
    return gAnimScriptActive;
}

/* VBlankCB_Battle. */
void HostVBlank(void)
{
    SetGpuReg(REG_OFFSET_BG0HOFS, gBattle_BG0_X);
    SetGpuReg(REG_OFFSET_BG0VOFS, gBattle_BG0_Y);
    SetGpuReg(REG_OFFSET_BG1HOFS, gBattle_BG1_X);
    SetGpuReg(REG_OFFSET_BG1VOFS, gBattle_BG1_Y);
    SetGpuReg(REG_OFFSET_BG2HOFS, gBattle_BG2_X);
    SetGpuReg(REG_OFFSET_BG2VOFS, gBattle_BG2_Y);
    SetGpuReg(REG_OFFSET_BG3HOFS, gBattle_BG3_X);
    SetGpuReg(REG_OFFSET_BG3VOFS, gBattle_BG3_Y);
    SetGpuReg(REG_OFFSET_WIN0H, gBattle_WIN0H);
    SetGpuReg(REG_OFFSET_WIN0V, gBattle_WIN0V);
    SetGpuReg(REG_OFFSET_WIN1H, gBattle_WIN1H);
    SetGpuReg(REG_OFFSET_WIN1V, gBattle_WIN1V);
    CopyBufferedValuesToGpuRegs();
    LoadOam();
    ProcessSpriteCopyRequests();
    TransferPlttBuffer();
    ScanlineEffect_InitHBlankDmaTransfer();
}

/* Cómo acaba cada Pokémon: si se ve, y cuánto se ha quedado movido. */
bool32 HostVisible(u32 battler) { return !gSprites[gBattlerSpriteIds[battler]].invisible; }
s32 HostSpriteX(u32 battler) { return gSprites[gBattlerSpriteIds[battler]].x2; }
s32 HostSpriteY(u32 battler) { return gSprites[gBattlerSpriteIds[battler]].y2; }
/* Restos que quedan al acabar (solo para las pruebas). */
u32 HostTasks(void)
{
    u32 i, n = 0;
    for (i = 0; i < NUM_TASKS; i++)
        if (gTasks[i].isActive)
            n++;
    return n;
}
