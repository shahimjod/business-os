/** Post-auth redirect target from user input: same-origin absolute paths only, else "/". Blocks `//host` and `/\host`. */
export function safeNext(value: string | null | undefined): string {
  return value && /^\/(?![/\\])/.test(value) ? value : "/";
}
