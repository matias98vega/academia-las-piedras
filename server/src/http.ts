/** Error que se le devuelve a quien llama: { error: mensaje, ...extra } con ese código. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra: Record<string, unknown> = {}
  ) {
    super(message)
  }
}
