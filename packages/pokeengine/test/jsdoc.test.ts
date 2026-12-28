import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** Cada clase, método y función del proyecto lleva encima un comentario JSDoc que dice qué hace. */
const ROOT = join(__dirname, '..', '..', '..');
const DIRS = ['packages/core/src', 'packages/pokeengine/src', 'packages/pokeengine/files', 'packages/pokeemerald/src', 'packages/pokefirered/src', 'packages/pokeheartgold/src', 'packages/data-pipeline/src', 'apps/web/src'];

const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.(ts|mjs)$/.test(path) && !path.endsWith('.d.ts') ? [path] : [];
});

/** Lo que hay que documentar en un nodo: la función o clase, o la constante que la guarda. */
const documented = (node: ts.Node, source: ts.SourceFile): ts.Node | null => {
  if (ts.isClassDeclaration(node)) return node;
  if (ts.isFunctionDeclaration(node) && node.body) return node;
  if (ts.isClassLike(node.parent ?? node) && ((ts.isMethodDeclaration(node) && node.body) || ts.isAccessor(node))) return node;
  if (ts.isVariableDeclaration(node) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) && node.parent.parent.parent === source) return node.parent.parent;
  return null;
};

describe('JSDoc', () => {
  it.each(DIRS)('%s lo tiene todo comentado', (dir) => {
    const missing = files(join(ROOT, dir)).flatMap((file) => {
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      const out: string[] = [];
      const visit = (node: ts.Node): void => {
        const target = documented(node, source);
        if (target && ts.getJSDocCommentsAndTags(target).length === 0) out.push(`${relative(ROOT, file).split(sep).join('/')}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
        ts.forEachChild(node, visit);
      };
      visit(source);
      return out;
    });
    expect(missing).toEqual([]);
  });
});
