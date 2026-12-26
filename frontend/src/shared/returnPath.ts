const destination =
  /^\/(claim|account|g\/[1-9]\d{0,9}(\/(members|settings|events\/(new|[1-9]\d{0,9}(\/(edit|duplicate))?)|settle(\/(latest|current\/(Direct|Simplified)))?))?)$/
export function returnPath(value: string) {
  return destination.test(value) ? value : '/'
}
