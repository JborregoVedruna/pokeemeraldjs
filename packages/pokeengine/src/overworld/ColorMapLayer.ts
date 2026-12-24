import Phaser from 'phaser';

const VERTEX = `
attribute vec2 at;
varying vec2 uv;
void main() { uv = at * 0.5 + 0.5; gl_Position = vec4(at, 0.0, 1.0); }`;

/** `index` > 0: la fila de las tablas de la lluvia y la sombra; < 0: la etapa (-1 … -6) de la sequía. */
const FRAGMENT = `
precision mediump float;
varying vec2 uv;
uniform sampler2D screen;
uniform sampler2D darken;
uniform sampler2D drought;
uniform float rows;
uniform float index;
float five(float v) { return floor(v * 31.0 + 0.5); }
void main() {
  vec3 c = texture2D(screen, uv).rgb;
  vec3 v = vec3(five(c.r), five(c.g), five(c.b));
  if (index > 0.0) {
    float y = (index + 0.5) / rows;
    gl_FragColor = vec4(texture2D(darken, vec2((v.r + 0.5) / 32.0, y)).r, texture2D(darken, vec2((v.g + 0.5) / 32.0, y)).r, texture2D(darken, vec2((v.b + 0.5) / 32.0, y)).r, 1.0);
  } else {
    vec3 n = floor(v / 2.0);
    gl_FragColor = vec4(texture2D(drought, vec2((n.g * 16.0 + n.r + 0.5) / 256.0, ((-index - 1.0) * 16.0 + n.b + 0.5) / 96.0)).rgb, 1.0);
  }
}`;

/**
 * ApplyColorMap de field_weather.c en la GPU: pasa lo que ya se ha dibujado por debajo (el mapa y lo que hay en él) por las
 * tablas de color del original, canal a canal en 5 bits (lluvia y sombra) o por los 4096 colores de cada etapa de la
 * sequía. Copia la pantalla a una textura y la vuelve a pintar con la tabla; sin WebGL no hace nada.
 */
export class ColorMapLayer {
  private readonly extern: Phaser.GameObjects.Extern;
  private index = 0;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private buffer: WebGLBuffer | null = null;
  private screen: WebGLTexture | null = null;
  private tables: { darken: WebGLTexture; drought: WebGLTexture; rows: number } | null = null;

  constructor(private readonly scene: Phaser.Scene, depth: number, private readonly keys: { readonly darken: string; readonly drought: string }) {
    this.extern = scene.add.extern().setDepth(depth).setVisible(false);
    (this.extern as unknown as { render: (r: Phaser.Renderer.WebGL.WebGLRenderer) => void }).render = (r) => this.render(r);
  }

  /** Elige el tinte; 0, ninguno. */
  setIndex(index: number): void {
    this.index = index;
    this.extern.setVisible(index !== 0);
  }

  /** Crea una textura de WebGL. */
  private texture(gl: WebGLRenderingContext, source: TexImageSource | null): WebGLTexture {
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    return t;
  }

  /** Prepara el programa y las tablas la primera vez. Devuelve si se puede dibujar. */
  private setup(gl: WebGLRenderingContext): boolean {
    if (this.program) return true;
    const { textures } = this.scene;
    if (!textures.exists(this.keys.darken) || !textures.exists(this.keys.drought)) return false;
    const program = gl.createProgram() as WebGLProgram;
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type) as WebGLShader;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'at');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    this.gl = gl;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const image = (key: string): HTMLImageElement => textures.get(key).getSourceImage() as HTMLImageElement;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    this.tables = { darken: this.texture(gl, image(this.keys.darken)), drought: this.texture(gl, image(this.keys.drought)), rows: image(this.keys.darken).height };
    this.screen = this.texture(gl, null);
    this.program = program;
    return true;
  }

  /** Vuelve a pintar la pantalla con los colores cambiados. */
  private render(renderer: Phaser.Renderer.WebGL.WebGLRenderer): void {
    const gl = renderer.gl as WebGLRenderingContext | undefined;
    if (!gl || this.index === 0 || !this.setup(gl) || !this.tables) return;
    const [x, y, w, h] = gl.getParameter(gl.VIEWPORT) as Int32Array as unknown as [number, number, number, number];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.screen);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, x, y, w, h, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tables.darken);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.tables.drought);
    const program = this.program as WebGLProgram;
    gl.useProgram(program);
    const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
    gl.uniform1i(at('screen'), 0);
    gl.uniform1i(at('darken'), 1);
    gl.uniform1i(at('drought'), 2);
    gl.uniform1f(at('rows'), this.tables.rows);
    gl.uniform1f(at('index'), this.index);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Quita la capa y libera lo suyo. */
  destroy(): void {
    this.extern.destroy();
    const { gl } = this;
    if (!gl) return;
    gl.deleteProgram(this.program);
    gl.deleteBuffer(this.buffer);
    for (const t of [this.screen, this.tables?.darken, this.tables?.drought]) if (t) gl.deleteTexture(t);
    this.program = null;
  }
}
