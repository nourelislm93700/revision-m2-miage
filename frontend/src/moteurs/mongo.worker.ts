import { verifierMongo } from './mongo.ts'

self.onmessage = ({ data }) => {
  const { id, code, ex } = data
  try {
    self.postMessage({ id, pret: true })
    self.postMessage({ id, valeur: verifierMongo(code, ex) })
  } catch (e) {
    self.postMessage({ id, panne: (e as Error).message })
  }
}
