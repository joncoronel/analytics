/**
 * Brings a database up to date: runs the steps it hasn't had yet, in order. To change
 * tables later, add a step at the end. Never change one that was deployed.
 */
export function migrate(storage: DurableObjectStorage, steps: string[]) {
  const done = storage.kv.get<number>('schema') ?? 0
  if (done >= steps.length) return
  storage.transactionSync(() => {
    for (const step of steps.slice(done)) storage.sql.exec(step)
    storage.kv.put('schema', steps.length)
  })
}
