export type ExportFormat = 'csv' | 'tsv'

export type SepaCreditor = {
  kontoinhaber: string
  iban: string
  bic: string
  glaeubigerId: string
}

export type AppSettings = {
  sender: {
    name: string
    strasse: string
    plz: string
    ort: string
  }
  import: {
    defaultSourceName: string
  }
  export: {
    onlyCompleteAddress: boolean
    dedupeAcrossLists: boolean
    defaultFormat: ExportFormat
    fileBaseName: string
  }
  sepa: SepaCreditor
  imapPollingMinutes: number
  /** Global printer-drift correction for Avery label sheets, in mm. */
  labelCalibration: {
    offsetX: number
    offsetY: number
  }
}

const SETTINGS_KEY = 'adressmanager.settings.v1'

export const defaultAppSettings: AppSettings = {
  sender: {
    name: '',
    strasse: '',
    plz: '',
    ort: '',
  },
  import: {
    defaultSourceName: 'Einfügen',
  },
  sepa: {
    kontoinhaber: '',
    iban: '',
    bic: '',
    glaeubigerId: '',
  },
  export: {
    onlyCompleteAddress: true,
    dedupeAcrossLists: true,
    defaultFormat: 'csv',
    fileBaseName: 'mailmerge-export',
  },
  imapPollingMinutes: 0,
  labelCalibration: {
    offsetX: 0,
    offsetY: 0,
  },
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function sanitizeSettings(value: unknown): AppSettings {
  if (!isObject(value)) {
    return defaultAppSettings
  }

  const senderValue = isObject(value.sender) ? value.sender : {}
  const importValue = isObject(value.import) ? value.import : {}
  const sepaValue = isObject(value.sepa) ? value.sepa : {}
  const exportValue = isObject(value.export) ? value.export : {}
  const defaultSourceName =
    typeof importValue.defaultSourceName === 'string' && importValue.defaultSourceName.trim().length > 0
      ? importValue.defaultSourceName.trim()
      : defaultAppSettings.import.defaultSourceName
  const defaultFormat =
    exportValue.defaultFormat === 'csv' || exportValue.defaultFormat === 'tsv'
      ? exportValue.defaultFormat
      : defaultAppSettings.export.defaultFormat
  const fileBaseName =
    typeof exportValue.fileBaseName === 'string' && exportValue.fileBaseName.trim().length > 0
      ? exportValue.fileBaseName.trim()
      : defaultAppSettings.export.fileBaseName

  const imapPollingMinutes =
    typeof value.imapPollingMinutes === 'number' && value.imapPollingMinutes >= 0
      ? value.imapPollingMinutes
      : defaultAppSettings.imapPollingMinutes

  const calibrationValue = isObject(value.labelCalibration) ? value.labelCalibration : {}
  const labelCalibration = {
    offsetX: typeof calibrationValue.offsetX === 'number' && Number.isFinite(calibrationValue.offsetX)
      ? calibrationValue.offsetX
      : defaultAppSettings.labelCalibration.offsetX,
    offsetY: typeof calibrationValue.offsetY === 'number' && Number.isFinite(calibrationValue.offsetY)
      ? calibrationValue.offsetY
      : defaultAppSettings.labelCalibration.offsetY,
  }

  return {
    sender: {
      name: typeof senderValue.name === 'string' ? senderValue.name : '',
      strasse: typeof senderValue.strasse === 'string' ? senderValue.strasse : '',
      plz: typeof senderValue.plz === 'string' ? senderValue.plz : '',
      ort: typeof senderValue.ort === 'string' ? senderValue.ort : '',
    },
    import: {
      defaultSourceName,
    },
    sepa: {
      kontoinhaber: typeof sepaValue.kontoinhaber === 'string' ? sepaValue.kontoinhaber : '',
      iban: typeof sepaValue.iban === 'string' ? sepaValue.iban : '',
      bic: typeof sepaValue.bic === 'string' ? sepaValue.bic : '',
      glaeubigerId: typeof sepaValue.glaeubigerId === 'string' ? sepaValue.glaeubigerId : '',
    },
    export: {
      onlyCompleteAddress:
        typeof exportValue.onlyCompleteAddress === 'boolean'
          ? exportValue.onlyCompleteAddress
          : defaultAppSettings.export.onlyCompleteAddress,
      dedupeAcrossLists:
        typeof exportValue.dedupeAcrossLists === 'boolean'
          ? exportValue.dedupeAcrossLists
          : defaultAppSettings.export.dedupeAcrossLists,
      defaultFormat,
      fileBaseName,
    },
    imapPollingMinutes,
    labelCalibration,
  }
}

export function getAppSettings(): AppSettings {
  if (typeof window === 'undefined') {
    return defaultAppSettings
  }

  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (!raw) {
      return defaultAppSettings
    }
    return sanitizeSettings(JSON.parse(raw))
  } catch {
    return defaultAppSettings
  }
}

export function saveAppSettings(next: AppSettings) {
  if (typeof window === 'undefined') {
    return
  }
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
}
