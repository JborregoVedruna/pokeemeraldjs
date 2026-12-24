export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };
export type Result<T, E = DomainError> = Ok<T> | Err<E>;

/** Un resultado que ha ido bien, con su valor. */
export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
/** Un resultado que ha fallado, con el porqué. */
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

/** Error de dominio con código estable (útil para UI e i18n). */
export interface DomainError {
  readonly code: string;
  readonly message: string;
}

/** Un error del juego: un código para el programa y un mensaje para quien desarrolla. */
export const domainError = (code: string, message: string): DomainError => ({ code, message });
