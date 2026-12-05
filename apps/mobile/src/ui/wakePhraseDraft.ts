/** The current wake matcher recognizes ASCII words; never silently drop another script. */
export function isWakePhraseDraftValid(value: string) {
  return value.length <= 60 && /[a-z0-9]/i.test(value) &&
    !/[\p{L}\p{N}]/u.test(value.replace(/[a-z0-9]/gi, ''));
}
