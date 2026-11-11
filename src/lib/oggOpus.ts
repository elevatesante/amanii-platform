// Conteneur Ogg pour des paquets Opus (RFC 7845) : c'est le format que WhatsApp affiche
// comme une vraie note vocale. Chrome/Android n'enregistre qu'en WebM : on encode donc
// nous-mêmes en Opus (WebCodecs) puis on range les paquets dans des pages Ogg.

const TABLE_CRC = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let r = i << 24
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1
    t[i] = r >>> 0
  }
  return t
})()

function crcOgg(octets: Uint8Array): number {
  let crc = 0
  for (let i = 0; i < octets.length; i++) crc = ((crc << 8) ^ TABLE_CRC[((crc >>> 24) ^ octets[i]) & 0xff]) >>> 0
  return crc
}

const DEBUT = 0x02
const FIN = 0x04

function page(paquets: Uint8Array[], granule: bigint, numero: number, serie: number, drapeaux: number): Uint8Array {
  const segments: number[] = []
  for (const p of paquets) {
    let reste = p.length
    while (reste >= 255) { segments.push(255); reste -= 255 }
    segments.push(reste)
  }
  const tailleDonnees = paquets.reduce((s, p) => s + p.length, 0)
  const octets = new Uint8Array(27 + segments.length + tailleDonnees)
  const vue = new DataView(octets.buffer)
  octets.set([0x4f, 0x67, 0x67, 0x53], 0) // « OggS »
  octets[4] = 0
  octets[5] = drapeaux
  vue.setBigInt64(6, granule, true)
  vue.setUint32(14, serie, true)
  vue.setUint32(18, numero, true)
  octets[26] = segments.length
  octets.set(segments, 27)
  let pos = 27 + segments.length
  for (const p of paquets) { octets.set(p, pos); pos += p.length }
  vue.setUint32(22, crcOgg(octets), true)
  return octets
}

const PRE_SKIP = 312 // latence de l'encodeur libopus à 48 kHz

function entete(canaux: number, frequence: number): Uint8Array {
  const o = new Uint8Array(19)
  const v = new DataView(o.buffer)
  o.set(new TextEncoder().encode('OpusHead'), 0)
  o[8] = 1
  o[9] = canaux
  v.setUint16(10, PRE_SKIP, true)
  v.setUint32(12, frequence, true)
  v.setInt16(16, 0, true)
  o[18] = 0
  return o
}

function etiquettes(): Uint8Array {
  const vendeur = new TextEncoder().encode('Amanii')
  const o = new Uint8Array(8 + 4 + vendeur.length + 4)
  const v = new DataView(o.buffer)
  o.set(new TextEncoder().encode('OpusTags'), 0)
  v.setUint32(8, vendeur.length, true)
  o.set(vendeur, 12)
  v.setUint32(12 + vendeur.length, 0, true)
  return o
}

export interface PaquetOpus {
  donnees: Uint8Array
  echantillons48k: number // durée du paquet en échantillons à 48 kHz
}

export function assemblerOggOpus(paquets: PaquetOpus[], canaux: number, frequenceEntree: number): Blob {
  const serie = (Math.random() * 0xffffffff) >>> 0
  const pages: Uint8Array[] = [
    page([entete(canaux, frequenceEntree)], 0n, 0, serie, DEBUT),
    page([etiquettes()], 0n, 1, serie, 0),
  ]
  let numero = 2
  let granule = 0n
  let lot: Uint8Array[] = []
  let segments = 0
  const vider = (derniere: boolean) => {
    pages.push(page(lot, granule, numero++, serie, derniere ? FIN : 0))
    lot = []
    segments = 0
  }
  paquets.forEach((p, i) => {
    const segs = Math.floor(p.donnees.length / 255) + 1
    if (lot.length > 0 && (segments + segs > 255 || lot.length >= 50)) vider(false)
    lot.push(p.donnees)
    segments += segs
    granule += BigInt(p.echantillons48k)
    if (i === paquets.length - 1) vider(true)
  })
  return new Blob(pages as BlobPart[], { type: 'audio/ogg' })
}
