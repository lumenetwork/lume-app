type KeyOf<T> = T extends unknown ? keyof T : never;
type ValueOf<T, K extends PropertyKey> = T extends unknown ? (K extends keyof T ? T[K] : undefined) : never;

/**
 * One key of what an action answered, or undefined before it's answered or when its answer has no
 * such key. An action answers with different keys for success and for each kind of failure, and a page
 * usually wants one of them whichever came back.
 */
export function pick<T extends object, K extends KeyOf<T>>(answer: T | null | undefined, key: K): ValueOf<T, K> | undefined {
  return answer && key in answer ? (answer as Record<K, ValueOf<T, K>>)[key] : undefined;
}
