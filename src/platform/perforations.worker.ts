import { readPerforations } from '../domain/perforations'

self.onmessage = ({ data: { gray, width, height } }) => {
  self.postMessage(readPerforations(gray, width, height))
}
