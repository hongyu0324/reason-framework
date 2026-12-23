const DATABASE = 'cpg-review'
const STORE = 'packages'
const KEY = 'current'

let pending: Promise<unknown> = Promise.resolve()

function run<T>(
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const task = pending
    .catch(() => undefined)
    .then(
      () =>
        new Promise<T>((resolve, reject) => {
          const open = indexedDB.open(DATABASE, 1)
          let blocked = false
          open.onupgradeneeded = () => open.result.createObjectStore(STORE)
          open.onerror = () => reject(open.error)
          open.onblocked = () => {
            blocked = true
            reject(new Error('Package database is blocked'))
          }
          open.onsuccess = () => {
            const db = open.result
            if (blocked) {
              db.close()
              return
            }
            db.onversionchange = () => db.close()
            try {
              const transaction = db.transaction(STORE, 'readwrite')
              const request = operation(transaction.objectStore(STORE))
              transaction.oncomplete = () => {
                db.close()
                resolve(request.result)
              }
              transaction.onabort = () => {
                db.close()
                reject(transaction.error)
              }
            } catch (error) {
              db.close()
              reject(error)
            }
          }
        })
    )
  pending = task
  return task
}

export async function loadPackage(): Promise<Blob | undefined> {
  const blob: unknown = await run((store) => store.get(KEY))
  if (blob !== undefined && !(blob instanceof Blob)) {
    throw new Error('Saved package is not a Blob')
  }
  return blob
}

export function savePackage(blob: Blob): Promise<IDBValidKey> {
  return run((store) => store.put(blob, KEY))
}

export function clearPackage(): Promise<undefined> {
  return run((store) => store.delete(KEY))
}
