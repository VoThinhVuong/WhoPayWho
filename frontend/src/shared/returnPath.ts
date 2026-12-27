const uuid = /[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}/
const routeId = new RegExp(`^${uuid.source}$`)
const destination = new RegExp(
  String.raw`^\/(claim|account|g\/${uuid.source}(\/(members|settings|events\/(new|${uuid.source}(\/(edit|duplicate))?)|settle(\/(latest|current\/(Direct|Simplified)))?|breakdown\/(current\/(Direct|Simplified)\/${uuid.source}|latest\/${uuid.source}(\/events\/${uuid.source})?)))?)$`,
)

export function isRouteId(value: unknown): value is string {
  return typeof value === 'string' && routeId.test(value)
}

export function returnPath(value: string) {
  return destination.test(value) && !/[\r\n]/.test(value) ? value : '/'
}

export const shellNavigations = [
  new RegExp(destination.source.replace(/\$$/, '\\/?(?:\\?.*)?$')),
  new RegExp(
    String.raw`^\/(?:my-groups\/?|invites\/${uuid.source}\/?|preview\/social\/?)?(?:\?.*)?$`,
  ),
]
