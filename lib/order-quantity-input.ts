export function orderQuantityInputConstraints(sellMode: string | undefined) {
  return sellMode === "packaged"
    ? { min: 1, step: 1 }
    : { min: 0.001, step: 0.001 };
}
