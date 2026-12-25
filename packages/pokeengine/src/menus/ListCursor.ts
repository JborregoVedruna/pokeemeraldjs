/**
 * El cursor de una lista con más filas de las que caben (ListMenuUpdateSelectedRowIndexAndScrollOffset de list_menu.c): dentro de la ventana
 * baja o sube hasta pasar la mitad y, desde ahí, lo que se mueve es la lista; al llegar a un extremo de la lista, el cursor sigue hasta el borde.
 */
export class ListCursor {
  /**
   * @param count Cuántas filas tiene la lista.
   * @param window Cuántas caben.
   */
  constructor(private count: number, private readonly window: number, private top = 0, private line = 0) {
    this.resize(count);
  }

  /** La primera fila a la vista. */
  get scroll(): number {
    return this.top;
  }
  /** La fila de la ventana en la que está el cursor. */
  get row(): number {
    return this.line;
  }
  /** La fila elegida de la lista. */
  get index(): number {
    return this.top + this.line;
  }
  /** Cuántas filas hay en la lista. */
  get size(): number {
    return this.count;
  }
  /** Cuántas se ven. */
  get shown(): number {
    return Math.min(this.window, this.count);
  }
  /** ¿Hay más por arriba? */
  get above(): boolean {
    return this.top > 0;
  }
  /** ¿Hay más por debajo? */
  get below(): boolean {
    return this.top + this.shown < this.count;
  }

  /** Sube o baja una fila. Devuelve si se ha movido. */
  move(down: boolean): boolean {
    const { shown } = this;
    const half = Math.floor(shown / 2) + (shown % 2);
    const limit = shown <= 1 ? 0 : down ? half : shown - half - 1;
    if (down) {
      if (this.index >= this.count - 1) return false;
      if (!this.below || this.line < limit) this.line++;
      else {
        this.line = limit;
        this.top++;
      }
      return true;
    }
    if (this.index <= 0) return false;
    if (!this.above || this.line > limit) this.line--;
    else {
      this.line = limit;
      this.top--;
    }
    return true;
  }

  /** Una página arriba o abajo (LIST_MULTIPLE_SCROLL_DPAD). Devuelve si se ha movido. */
  page(down: boolean): boolean {
    let moved = false;
    for (let i = this.shown; i > 0; i--) moved = this.move(down) || moved;
    return moved;
  }

  /** La lista ha cambiado de tamaño (SetCursorWithinListBounds y SetCursorScrollWithinListBounds): el cursor no se sale ni se queda abajo si hay más. */
  resize(count: number): void {
    this.count = count;
    this.top = Math.max(0, Math.min(this.top, count - this.shown));
    this.line = Math.max(0, Math.min(this.line, count - 1 - this.top));
    while (this.line > Math.ceil(this.window / 2) && this.below) {
      this.line--;
      this.top++;
    }
  }
}
