const destination =
  /^\/(claim|account|g\/[1-9]\d{0,9}(\/(members|settings|events\/(new|[1-9]\d{0,9}(\/(edit|duplicate))?)|settle(\/(latest|current\/(Direct|Simplified)))?|breakdown\/(current\/(Direct|Simplified)\/[1-9]\d{0,9}|latest\/[1-9]\d{0,9}(\/events\/[1-9]\d{0,9})?)))?)$/

export function isRouteId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647
}

export function returnPath(value: string) {
  return destination.test(value) &&
    !/[\r\n]/.test(value) &&
    value.split('/').every((segment) => !/^\d+$/.test(segment) || isRouteId(segment))
    ? value
    : '/'
}

export const shellNavigations = [
  new RegExp(destination.source.replace(/\$$/, '\\/?(?:\\?.*)?$')),
  /^\/(?:my-groups\/?|invites\/[1-9]\d{0,9}\/?|preview\/social\/?)?(?:\?.*)?$/,
]
