/** 本地开关。值为 0 时关掉导入入口；生产构建不读这个值，入口根本不会出现。 */
export const LIBTV_IMPORT_STORAGE_KEY = 'easytv.dev.libtv-import'

export function libtvImportEnabled(storage: Pick<Storage, 'getItem'> | null) {
  if (!storage)
    return true
  return storage.getItem(LIBTV_IMPORT_STORAGE_KEY) !== '0'
}

export function setLibtvImportEnabled(storage: Pick<Storage, 'setItem'>, on: boolean) {
  storage.setItem(LIBTV_IMPORT_STORAGE_KEY, on ? '1' : '0')
}
