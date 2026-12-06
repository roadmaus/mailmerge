import type { SepaCreditor } from '@/lib/settings'
import { isValidIban, isValidMandateReference, parseAmount, normalizeDate, normalizeIban } from '@/lib/sepa-validate'

export type SepaTransaction = {
  name: string
  iban: string
  mandatsreferenz: string
  datumSepaMandat: string
  betrag: number
  verwendungszweck: string
}

export type SepaRowResult =
  | { ok: true; tx: SepaTransaction }
  | { ok: false; problems: string[] }

/** Checks one export row and turns it into a transaction, or lists what is wrong with it. */
export function evaluateSepaRow(values: Record<string, string>, fallbackName: string): SepaRowResult {
  const problems: string[] = []
  const iban = values.iban?.trim() ?? ''
  const mandatsreferenz = values.mandatsreferenz?.trim() ?? ''
  const datumRaw = values.datum_sepa_mandat?.trim() ?? ''
  const betragRaw = values.individueller_beitrag?.trim() ?? ''
  const name = values.kontoinhaber?.trim() || fallbackName.trim()

  if (!name) problems.push('Name fehlt')
  if (!iban) problems.push('IBAN fehlt')
  else if (!isValidIban(iban)) problems.push('IBAN ungültig')
  if (!mandatsreferenz) problems.push('Mandatsreferenz fehlt')
  else if (!isValidMandateReference(mandatsreferenz)) problems.push('Mandatsreferenz ungültig (max. 35 Zeichen, keine Leerzeichen/Umlaute)')

  const today = new Date()
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const datum = datumRaw ? normalizeDate(datumRaw) : null
  if (!datumRaw) problems.push('Mandatsdatum fehlt')
  else if (!datum) problems.push('Mandatsdatum ungültig')
  else if (datum > todayIso) problems.push('Mandatsdatum liegt in der Zukunft')

  const betrag = betragRaw ? parseAmount(betragRaw) : null
  if (!betragRaw) problems.push('Betrag fehlt')
  else if (betrag === null) problems.push('Betrag ungültig')

  if (problems.length > 0 || !datum || betrag === null) return { ok: false, problems }
  return {
    ok: true,
    tx: { name, iban: normalizeIban(iban), mandatsreferenz, datumSepaMandat: datum, betrag, verwendungszweck: values.verwendungszweck?.trim() ?? '' },
  }
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function formatAmount(n: number): string {
  return n.toFixed(2)
}

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatDateTime(d: Date): string {
  return `${formatDate(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
}

/** Lists what is missing or wrong in the Verein's own bank details. */
export function validateCreditor(creditor: SepaCreditor): string[] {
  const errors: string[] = []
  if (!creditor.kontoinhaber.trim()) errors.push('Kontoinhaber fehlt')
  if (!creditor.iban.trim()) errors.push('IBAN fehlt')
  else if (!isValidIban(creditor.iban)) errors.push('IBAN ungültig')
  if (!creditor.bic.trim()) errors.push('BIC fehlt')
  if (!creditor.glaeubigerId.trim()) errors.push('Gläubiger-ID fehlt')
  return errors
}

export function validateSepaExport(
  creditor: SepaCreditor,
  transactions: SepaTransaction[],
): string[] {
  const errors = validateCreditor(creditor).map((e) => `Kreditor: ${e}.`)
  if (transactions.length === 0) errors.push('Keine Transaktionen vorhanden.')
  for (const tx of transactions) {
    if (tx.betrag <= 0) errors.push(`${tx.name}: Betrag ungültig (${tx.betrag}).`)
  }
  return errors
}

export function buildSepaDirectDebitXml(
  creditor: SepaCreditor,
  transactions: SepaTransaction[],
  /** YYYY-MM-DD */
  collectionDate: string,
): string {
  const msgId = crypto.randomUUID()
  const now = new Date()
  const nbOfTxs = transactions.length
  const ctrlSum = formatAmount(transactions.reduce((s, t) => s + t.betrag, 0))
  const reqCollDt = collectionDate
  const pmtInfId = `PMT-${msgId.slice(0, 8)}`

  const txEntries = transactions.map((tx) => {
    const endToEndId = `${tx.mandatsreferenz}-${collectionDate.replaceAll('-', '')}`.slice(0, 35)
    const rmtInf = tx.verwendungszweck
      ? `
          <RmtInf>
            <Ustrd>${escapeXml(tx.verwendungszweck.slice(0, 140))}</Ustrd>
          </RmtInf>`
      : ''
    return `        <DrctDbtTxInf>
          <PmtId>
            <EndToEndId>${escapeXml(endToEndId)}</EndToEndId>
          </PmtId>
          <InstdAmt Ccy="EUR">${formatAmount(tx.betrag)}</InstdAmt>
          <DrctDbtTx>
            <MndtRltdInf>
              <MndtId>${escapeXml(tx.mandatsreferenz)}</MndtId>
              <DtOfSgntr>${escapeXml(tx.datumSepaMandat)}</DtOfSgntr>
            </MndtRltdInf>
          </DrctDbtTx>
          <DbtrAgt>
            <FinInstnId>
              <Othr>
                <Id>NOTPROVIDED</Id>
              </Othr>
            </FinInstnId>
          </DbtrAgt>
          <Dbtr>
            <Nm>${escapeXml(tx.name)}</Nm>
          </Dbtr>
          <DbtrAcct>
            <Id>
              <IBAN>${escapeXml(tx.iban.replace(/\s/g, ''))}</IBAN>
            </Id>
          </DbtrAcct>${rmtInf}
        </DrctDbtTxInf>`
  }).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.008.001.08" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:iso:std:iso:20022:tech:xsd:pain.008.001.08 pain.008.001.08.xsd">
  <CstmrDrctDbtInitn>
    <GrpHdr>
      <MsgId>${escapeXml(msgId)}</MsgId>
      <CreDtTm>${formatDateTime(now)}</CreDtTm>
      <NbOfTxs>${nbOfTxs}</NbOfTxs>
      <CtrlSum>${ctrlSum}</CtrlSum>
      <InitgPty>
        <Nm>${escapeXml(creditor.kontoinhaber)}</Nm>
      </InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${escapeXml(pmtInfId)}</PmtInfId>
      <PmtMtd>DD</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${nbOfTxs}</NbOfTxs>
      <CtrlSum>${ctrlSum}</CtrlSum>
      <PmtTpInf>
        <SvcLvl>
          <Cd>SEPA</Cd>
        </SvcLvl>
        <LclInstrm>
          <Cd>CORE</Cd>
        </LclInstrm>
        <SeqTp>RCUR</SeqTp>
      </PmtTpInf>
      <ReqdColltnDt>${reqCollDt}</ReqdColltnDt>
      <Cdtr>
        <Nm>${escapeXml(creditor.kontoinhaber)}</Nm>
      </Cdtr>
      <CdtrAcct>
        <Id>
          <IBAN>${escapeXml(normalizeIban(creditor.iban))}</IBAN>
        </Id>
      </CdtrAcct>
      <CdtrAgt>
        <FinInstnId>
          <BICFI>${escapeXml(creditor.bic.replace(/\s/g, '').toUpperCase())}</BICFI>
        </FinInstnId>
      </CdtrAgt>
      <CdtrSchmeId>
        <Id>
          <PrvtId>
            <Othr>
              <Id>${escapeXml(creditor.glaeubigerId.replace(/\s/g, '').toUpperCase())}</Id>
              <SchmeNm>
                <Prtry>SEPA</Prtry>
              </SchmeNm>
            </Othr>
          </PrvtId>
        </Id>
      </CdtrSchmeId>
${txEntries}
    </PmtInf>
  </CstmrDrctDbtInitn>
</Document>`
}
