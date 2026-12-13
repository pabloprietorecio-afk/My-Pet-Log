import { useId, useState, useLayoutEffect, useRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Species } from '../domain/types'
import { breedMatches } from '../domain/breeds'
import './breed.css'

type Props = {
  species: Species
  animal?: string
  value: string
  onChange: (s: string) => void
  render?: (attrs: InputHTMLAttributes<HTMLInputElement>) => ReactNode
}

// Las sugerencias nunca sustituyen la entrada escrita sin una selección explícita.
export function BreedField({ species, animal, value, onChange, render }: Props) {
  const list = useId()
  const [input, setInput] = useState<HTMLInputElement | null>(null)
  const [active, setActive] = useState(-1)
  const [hidden, setHidden] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const options = input && !hidden ? breedMatches(species, value, animal) : []
  const open = options.length > 0
  const selected = options[active] ? active : -1
  useLayoutEffect(() => {
    if (!input || !open) return
    const viewport = window.visualViewport
    const place = () => {
      const box = input.getBoundingClientRect()
      const top = viewport?.offsetTop ?? 0
      const below = top + (viewport?.height ?? innerHeight) - box.bottom - 5
      const above = box.top - top - 5
      const up = below < 190 && above > below
      const width = Math.min(innerWidth - 16, Math.max(box.width, 235))
      if (menu.current)
        Object.assign(menu.current.style, {
          left: Math.max(8, Math.min(box.left, innerWidth - width - 8)) + 'px',
          width: width + 'px',
          top: (up ? box.top - 4 : box.bottom + 4) + 'px',
          transform: up ? 'translateY(-100%)' : 'none',
          maxHeight: Math.max(0, Math.min(230, up ? above : below)) + 'px',
          visibility: box.bottom < top || below < -box.height ? 'hidden' : 'visible',
        })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    viewport?.addEventListener('resize', place)
    viewport?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
    }
  }, [input, open])
  useLayoutEffect(() => {
    if (!open || !menu.current) return
    if (selected < 0) menu.current.scrollTop = 0
    else menu.current.children[selected]?.scrollIntoView({ block: 'nearest' })
  }, [selected, open, value])
  function choose(name: string) {
    onChange(name)
    setHidden(true)
    setActive(-1)
  }
  const attrs: InputHTMLAttributes<HTMLInputElement> = {
    role: 'combobox',
    autoComplete: 'off',
    'aria-expanded': open,
    'aria-autocomplete': 'list',
    'aria-controls': open ? list : undefined,
    'aria-activedescendant': selected >= 0 ? list + '-' + selected : undefined,
    onClick: () => setHidden(false),
    onFocus: (e) => {
      setInput(e.currentTarget)
      setHidden(false)
    },
    onBlur: () => {
      setInput(null)
      setActive(-1)
    },
    onInput: () => {
      setActive(-1)
      setHidden(false)
    },
    onKeyDown: (e) => {
      if (e.nativeEvent.isComposing) return
      if (e.key === 'ArrowDown' && hidden) {
        setHidden(false)
        return
      }
      if (!open) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        setHidden(true)
        setActive(-1)
      } else if (e.key === 'ArrowDown') setActive((selected + 1) % options.length)
      else if (e.key === 'ArrowUp') setActive(selected <= 0 ? options.length - 1 : selected - 1)
      else if (e.key === 'Enter' && selected >= 0) choose(options[selected])
      else return
      e.preventDefault()
    },
  }
  return (
    <>
      {render ? (
        render(attrs)
      ) : (
        <input
          {...attrs}
          name="breed"
          maxLength={100}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {open &&
        createPortal(
          <div
            ref={menu}
            className="breed-results"
            id={list}
            role="listbox"
            aria-label="Raza"
            onMouseDown={(e) => e.preventDefault()}
          >
            {options.map((name, i) => (
              <div
                key={name}
                id={list + '-' + i}
                role="option"
                aria-selected={selected === i}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  choose(name)
                }}
              >
                {name}
              </div>
            ))}
          </div>,
          input?.closest('dialog') ?? document.body,
        )}
    </>
  )
}
