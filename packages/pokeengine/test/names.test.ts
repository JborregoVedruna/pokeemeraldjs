import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** El motor sirve para cualquier juego: ni su código ni sus claves llevan nombres propios de uno (los de los Pokémon de verdad, sí). */
const PROPER = /emerald|esmeralda|hoenn|kanto|johto|birch|\boak\b|littleroot|brendan|\bmay\b|petalburg|mossdeep|mauville|dewford|slateport|lilycove|sootopolis|fallarbor|verdanturf|rustboro|fortree|lavaridge|pacifidlog|team_(aqua|magma)|wally|steven|wallace|roxanne|gabby|briney/i;

/** Lo que se queda, y por qué. */
const ALLOWED: Readonly<Record<string, string>> = {
  dewfordTrends: 'el nombre que tenía el campo en las partidas antiguas',
  lilycoveLady: 'el nombre que tenía el campo en las partidas antiguas',
  lilycove_contest_lady: 'un tipo de programa de televisión, guardado en las partidas',
  sTVLilycoveContestLadyTextGroup: 'el símbolo del original del que salen los textos de ese programa',
  se_lavaridge_fall_warp: 'un efecto de sonido del banco común',
};

const ROOT = join(__dirname, '..', '..');
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
});

/** Los mapas de Esmeralda de un sitio con nombre: ninguno puede salir en el motor. */
const MAPS = readdirSync(join(ROOT, 'pokeemerald/public/data/maps')).map((f) => f.replace('.json', '')).filter((id) => id.includes('_') || /\d/.test(id));
/** Las constantes que son del guion de cualquier juego (las variables temporales y especiales del intérprete), y no de su historia. */
const SCRIPT_CONSTANTS = /^(VAR_(0x|RESULT|FACING|LAST_TALKED|ITEM_ID|TEMP_|OBJ_GFX_ID_|MON_BOX_|FRONTIER_(FACILITY|BATTLE_MODE)$)|VAR_$|FLAG_$|LOCALID_(PLAYER|CAMERA)?$|MAP_(DYNAMIC|UNDEFINED)$|MAPSEC_(NONE)?$|FLAG_(DEFEATED|MATCH_CALL)_)/;

describe('nombres propios', () => {
  it.each(['core', 'pokeengine'])('%s no conoce mapas, flags ni variables de ningún juego', (name) => {
    const found = files(join(ROOT, name, 'src')).flatMap((file) => {
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      const out: string[] = [];
      const visit = (node: ts.Node): void => {
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isImportTypeNode(node)) return;
        const text = ts.isStringLiteralLike(node) || ts.isTemplateHead(node) ? node.text : '';
        const constant = /^(FLAG|VAR|MAP|MAPSEC|LOCALID)_\w*$/.test(text) && !SCRIPT_CONSTANTS.test(text);
        if (constant || MAPS.includes(text)) out.push(`${relative(ROOT, file).split(sep).join('/')}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${text}`);
        ts.forEachChild(node, visit);
      };
      visit(source);
      return out;
    });
    expect(found).toEqual([]);
  });

  it.each(['core', 'pokeengine'])('%s no lleva los de ningún juego', (name) => {
    const found = files(join(ROOT, name, 'src')).flatMap((file) => {
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      const out: string[] = [];
      const visit = (node: ts.Node): void => {
        const text = ts.isIdentifier(node) || ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) ? node.text : '';
        if (PROPER.test(text) && !(text in ALLOWED)) out.push(`${relative(ROOT, file).split(sep).join('/')}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${text}`);
        ts.forEachChild(node, visit);
      };
      visit(source);
      return out;
    });
    expect(found).toEqual([]);
  });
});
