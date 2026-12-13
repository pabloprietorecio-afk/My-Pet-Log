import { BreedField } from './BreedField'
import { DictateField } from './DictateField'
import type { Species } from '../domain/types'

export function DictatedBreed(props: {
  id?: string
  species: Species
  animal: string
  value: string
  onChange: (s: string) => void
}) {
  return (
    <BreedField
      {...props}
      render={(attrs) => (
        <DictateField id={props.id} value={props.value} onChange={props.onChange} inputProps={attrs} />
      )}
    />
  )
}
