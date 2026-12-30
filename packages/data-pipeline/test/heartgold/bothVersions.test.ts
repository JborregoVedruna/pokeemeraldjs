import { describe, expect, it } from 'vitest';
import { GROUDON_GONE, VERSION_BANKS, versionChanges, withBothVersions } from '../../src/heartgold/bothVersions';
import { readBanks } from '../../src/heartgold/scriptSource';
import { cleanUp, sourceOf } from './nitro';
import { lineOf, translate } from './translate.kit';
import { afterAll } from 'vitest';

afterAll(cleanUp);

describe('lo que en el original es de una sola versión', () => {
  it('cada trozo se cambia una vez, y lo demás se queda igual', () => {
    expect(VERSION_BANKS).toHaveLength(7);
    for (const code of VERSION_BANKS) {
      // Un guion hecho solo con los trozos que se buscan.
      const text = ['antes', ...versionChanges(code), 'después'].join('\n');
      const out = withBothVersions(code, text);
      expect(out, code).not.toBe(text);
      expect([out.startsWith('antes\n'), out.endsWith('\ndespués')]).toEqual([true, true]);
    }
    expect(withBothVersions('OTRO', 'uno\r\ndos')).toBe('uno\ndos');
    // Si el trozo no está, no se inventa nada.
    expect(withBothVersions('T06', 'uno')).toBe('uno');
  });

  it('Groudon tiene su propia bandera, y Kyogre se queda con la del original', () => {
    const [, gone = ''] = versionChanges('D52R0101');
    expect(withBothVersions('D52R0101', gone)).toBe(`GoToIfSet ${GROUDON_GONE}`);
  });

  it('se aplica al leer los guiones', () => {
    const files = { 'files/fielddata/script/scr_seq/scr_seq_0776_T06.s': `scr_seq_T06_000:\n${versionChanges('T06')[0] ?? ''}\n` };
    expect(readBanks(sourceOf(files)).get('0776')?.blocks[0]?.commands.at(-1)).toEqual({ op: 'GoTo', args: ['_0109'] });
  });

  it('`MoveWarp` cambia de sitio una entrada, contando desde la esquina del mapa', () => {
    const { labels } = translate('scr_seq_T20_000:\n\tMoveWarp 4, 105, 207\n\tEnd\n');
    expect(lineOf(labels, 'Script_T20_000')).toBe('movewarp 4 5 7; end');
  });
});
