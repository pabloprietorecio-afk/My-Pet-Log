import { useState } from 'react'
import { portraitFor, type Subject, type Style } from '../../domain/portraits'
import { Face, RabbitFace } from './pets'

const ink = '#362c31',
  milk = '#fff8e9',
  pink = '#ed9292',
  coal = '#464149',
  cream = '#ffe4b2',
  tan = '#da844c'
const palettes: Partial<Record<Style, string[]>> = {
  golden: ['#ffce72', '#d78635'],
  doodle: ['#ffe0a6', '#e6a860'],
  podenco: ['#e98e51', '#cb6035'],
  shepherd: ['#edb05f', '#45404a'],
  husky: ['#75869a', '#445265'],
  beagle: ['#ecaa5b', '#a55432'],
  collie: [coal, '#292633'],
  dachshund: ['#653d32', '#422a2c'],
  pug: ['#eac58c', '#544346'],
  frenchie: ['#676779', '#423947'],
  spots: [milk, coal],
  snow: [milk, '#e5cfc0'],
  corgi: ['#f6ac51', '#dc8032'],
  yorkie: ['#efbc7d', '#6d6770'],
  bernese: [coal, '#2d2932'],
  shiba: ['#ef9437', '#c06a30'],
  black: [coal, '#262531'],
  chocolate: ['#a66649', '#69412f'],
  grey: ['#b0a7a5', '#786d70'],
  boxer: ['#d48c56', '#694036'],
  schnauzer: ['#939292', '#524d55'],
  westie: [milk, '#e0caba'],
  spaniel: ['#cf7140', '#8c4629'],
  chihuahua: ['#eeb880', '#cc7c50'],
  whippet: ['#b6b2ab', '#7b7476'],
  samoyed: [milk, '#ddcfc0'],
  tabby: ['#bea491', '#7d6051'],
  siamese: ['#f8e3c2', '#704c42'],
  persian: [milk, '#d9bfb1'],
  blue: ['#98a8bb', '#687b93'],
  tuxedo: [coal, '#292635'],
  ginger: ['#ffbf6a', '#d97532'],
  white: [milk, '#e7d0cd'],
  bengal: ['#e6ab60', '#684437'],
  maine: ['#bc9376', '#74504a'],
  sphynx: ['#f0b399', '#c7857e'],
  ebony: [coal, '#312a37'],
  calico: [milk, '#cf753f'],
  ragdoll: ['#f8ede3', '#978077'],
  fold: ['#b2adb7', '#737280'],
  cream: [cream, '#d49356'],
  silver: ['#bbbbc9', '#888699'],
  brown: ['#be794d', '#854b31'],
  canary: ['#ffda48', '#ee9c24'],
  green: ['#8acb66', '#3a9465'],
  sky: ['#82d2ee', '#328fc1'],
  cockatiel: ['#ffe477', '#9094a0'],
  macaw: ['#ec6945', '#2380b7'],
  corn: ['#ffa160', '#bc4f38'],
  python: ['#ddb260', '#795337'],
  ferret: ['#ebc8a9', '#724b40'],
  guinea: ['#f4b075', '#89492e'],
  lop: ['#cc9c79', '#91654e'],
}
const sides = [0, 1]
const flip = (i: number) => (i ? 'translate(64 0) scale(-1 1)' : undefined)
function Eye({ x, y, color, cat = false }: { x: number; y: number; color?: string; cat?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse rx={cat ? 4.7 : 4} ry={cat ? 5 : 4.5} fill={color || ink} stroke={ink} strokeWidth=".8" />
      {color && <ellipse rx={cat ? 2.3 : 2.6} ry="3.6" fill={ink} />}
      <circle cx="-1" cy="-1.7" r="1.25" fill="white" />
      <circle cx="1.4" cy="1.6" r=".55" fill="white" opacity=".8" />
    </g>
  )
}
function Mammal({ style: s, cat }: { style: Style; cat: boolean }) {
  const [fur, shade] = palettes[s]!
  const is = (...a: Style[]) => a.includes(s)
  const tall = is('podenco', 'chihuahua', 'corgi', 'shepherd', 'sphynx', 'frenchie')
  const up = (cat && !is('fold')) || tall || is('shiba', 'husky', 'westie', 'samoyed', 'yorkie')
  const fluffy = is('doodle', 'samoyed', 'persian', 'maine', 'westie', 'yorkie', 'schnauzer', 'ragdoll')
  const flat = is('pug', 'boxer', 'frenchie', 'persian', 'fold')
  const long = is('whippet', 'podenco', 'dachshund', 'shepherd')
  const dark = is('bernese', 'black', 'collie', 'ebony', 'tuxedo', 'frenchie', 'dachshund')
  const eyeY = flat ? 36 : 34,
    noseY = flat ? 40 : long ? 46 : cat ? 40 : 43
  const iris = is('husky', 'siamese', 'ragdoll', 'white')
    ? '#79cfee'
    : cat
      ? is('blue', 'fold', 'ebony', 'persian')
        ? '#f8b842'
        : '#99ce91'
      : dark
        ? '#cf8854'
        : undefined
  const muzzle = is('pug', 'boxer', 'shepherd', 'ferret')
    ? shade
    : is('black', 'chocolate', 'ebony')
      ? '#ffffff25'
      : is('bernese', 'dachshund', 'yorkie')
        ? tan
        : milk
  return (
    <>
      {sides.map((i) => (
        <g key={i} transform={flip(i)}>
          {up ? (
            <g transform={tall ? '' : 'translate(2 5) scale(.96 .86)'}>
              <path
                fill={is('siamese', 'shepherd', 'ragdoll', 'husky') ? shade : fur}
                d={
                  s === 'frenchie'
                    ? 'M12 32C-1 6 13-9 22 17L26 28Z'
                    : s === 'podenco'
                      ? 'M13 34Q0 16 8 0Q24 6 26 24Z'
                      : 'M10 34Q5 13 9 2Q14 0 29 21Z'
                }
              />
              <path
                fill={is('shepherd', 'siamese', 'ragdoll') ? '#bc7c6f' : '#ef9b91'}
                d="M13 26Q9 16 12 9L22 22Z"
              />
            </g>
          ) : (
            <path
              d={
                is('beagle', 'spaniel', 'dachshund', 'lop')
                  ? 'M19 18C7 10 1 36 3 48Q6 60 17 51L23 24Z'
                  : is('collie', 'pug', 'fold', 'boxer', 'schnauzer')
                    ? 'M22 17Q5 6 4 22L10 34L24 25Z'
                    : 'M20 17Q5 12 2 38Q1 52 15 47L24 25Z'
              }
              fill={shade}
            />
          )}
          {s === 'doodle' && <path d="M20 17Q7 12 7 24Q0 26 4 34Q-1 43 7 44Q9 51 18 45Z" fill={shade} />}
        </g>
      ))}
      <path
        d={
          fluffy
            ? 'M9 33Q4 26 12 22Q10 13 21 15Q24 8 31 12Q38 6 43 15Q54 12 53 24Q61 28 55 35Q62 44 54 46Q56 54 46 53Q42 61 33 57Q23 62 18 54Q7 56 10 47Q1 42 9 33Z'
            : long
              ? 'M13 32Q12 14 32 14Q52 14 51 32Q51 44 41 54Q32 61 23 54Q13 44 13 32Z'
              : 'M9 37C9 21 17 14 32 14S55 22 55 37C55 51 44 56 32 56S9 51 9 37Z'
        }
        fill={fur}
        stroke="#765448"
        strokeOpacity=".14"
        strokeWidth="1.2"
      />
      {is('collie', 'beagle', 'corgi', 'spaniel', 'tuxedo', 'podenco', 'frenchie', 'whippet', 'guinea') && (
        <path d="M29 15Q34 13 36 15Q31 32 44 44L32 51L20 44Q33 32 29 15" fill={milk} />
      )}
      {is('husky', 'shepherd', 'yorkie') && (
        <path d="M13 24Q18 14 32 14Q46 14 51 24Q35 20 32 37Q29 20 13 24" fill={shade} />
      )}
      {is('siamese', 'ragdoll', 'ferret', 'pug') && (
        <path fill={shade} d="M13 33Q13 22 25 27Q32 31 39 27Q51 22 51 33C51 42 41 52 32 52S13 42 13 33" />
      )}
      {is('ragdoll') && <path fill={milk} d="M32 25L22 46Q32 55 42 46Z" />}
      {is('calico', 'spots') && (
        <>
          <path d="M11 28Q16 15 30 15Q34 33 21 39Q8 42 11 28" fill={s === 'spots' ? coal : shade} />
          <circle cx="45" cy="24" r="5" fill={coal} />
          <circle cx="49" cy="42" r="3" fill={coal} />
        </>
      )}
      {is('doodle', 'westie', 'persian') && (
        <path
          stroke={shade}
          strokeOpacity=".58"
          strokeWidth="1.8"
          fill="none"
          strokeLinecap="round"
          d="M14 25Q15 20 20 22Q19 17 25 18M27 21Q31 15 35 20Q39 15 42 21M45 21Q49 21 49 26"
        />
      )}
      {is('tabby', 'ginger', 'maine', 'bengal', 'fold', 'sphynx') && (
        <path d="M23 18L28 26L26 17M30 16L32 27L34 16M38 17L36 26L41 18" fill={shade} />
      )}
      {sides.map((i) => (
        <g key={i} transform={flip(i)}>
          {is('husky', 'shiba', 'corgi', 'samoyed') && (
            <path
              d={
                s === 'husky'
                  ? 'M10 36Q16 22 24 28L32 40V55Q12 55 10 36'
                  : 'M11 39Q21 39 32 44V55Q14 54 11 39'
              }
              fill={milk}
            />
          )}
          {is('bernese', 'dachshund', 'shepherd', 'shiba', 'schnauzer', 'boxer') && (
            <path d="M16 28Q20 21 26 26Q24 29 16 28" fill={is('bernese', 'dachshund') ? tan : cream} />
          )}
          {is('tabby', 'ginger', 'maine', 'fold') && (
            <path d="M10 35L17 39L10 38M11 41L18 43L12 44" fill={shade} />
          )}
          {s === 'bengal' && (
            <g fill={shade}>
              <circle cx="15" cy="28" r="2" />
              <circle cx="13" cy="38" r="1.6" />
              <circle cx="19" cy="43" r="2" />
            </g>
          )}
          {is('schnauzer', 'yorkie') && (
            <path d="M32 39Q22 37 15 46L18 46L19 54L24 51L31 59Z" fill={s === 'yorkie' ? cream : milk} />
          )}
        </g>
      ))}
      {[22, 42].map((x) => (
        <Eye
          key={x}
          x={x}
          y={eyeY}
          cat={cat}
          color={iris || (s === 'spots' && x === 22 ? '#df9f61' : undefined)}
        />
      ))}
      {sides.map((i) => (
        <g key={i} transform={flip(i)}>
          <ellipse cx="16" cy="42" rx="3.5" ry="2" fill={pink} opacity=".45" />
          {cat ? (
            <path
              d="M7 41L21 43M8 47L21 46"
              stroke={dark ? cream : ink}
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity=".55"
            />
          ) : (
            <ellipse cx="28" cy={noseY + 3} rx={long ? 6.6 : 8} ry={long ? 7.8 : 7} fill={muzzle} />
          )}
        </g>
      ))}
      <g transform={`translate(32 ${noseY})`}>
        {!cat && <path d="M-3 5V8A3 3 0 0 0 3 8V5" fill="#fa8495" />}
        <path
          d="M0 1V4Q-2 7 -5 5M0 4Q2 7 5 5"
          fill="none"
          stroke={dark || is('siamese', 'pug', 'boxer', 'shepherd') ? cream : ink}
          strokeLinecap="round"
          strokeWidth="1.45"
        />
        <path
          d="M-4 -1Q-4 -3 0 -3T4 -1Q3 2 0 3Q-3 2 -4 -1"
          fill={cat ? pink : '#302630'}
          transform={cat ? 'scale(.7)' : 'scale(1)'}
          stroke={cat ? '#a25251' : '#201c23'}
          strokeWidth=".6"
        />
        <path d="M-2 -1Q-1 -2 1 -1.7" stroke="white" opacity=".5" fill="none" strokeLinecap="round" />
      </g>
    </>
  )
}
function Exotic({ style: s }: { style: Style }) {
  if (s === 'fish')
    return (
      <>
        <path d="M22 30Q3 14 5 24L9 33L5 46Q3 51 24 40M21 22Q29 5 44 20" fill="#ed7041" />
        <ellipse cx="36" cy="33" rx="23" ry="17" fill="#ffa649" />
        <path d="M31 17Q21 32 31 49M43 17Q38 25 38 29" stroke={milk} strokeWidth="5" fill="none" />
        <Eye x={47} y={31} />
        <path d="M45 40q4 4 8 0" fill="none" stroke={ink} strokeWidth="2" />
      </>
    )
  if (s === 'horse')
    return (
      <>
        <path fill="#ad6742" d="M16 24Q7 17 12 3L26 16H38L52 3Q57 17 48 24L44 51H20Z" />
        <path fill="#59382c" d="M13 20Q30 0 49 16L35 24L37 19L20 26L23 20Z" />
        <path fill={milk} d="M29 22L37 21L33 48L28 45Z" />
        <Eye x={23} y={31} />
        <Eye x={41} y={31} />
        <ellipse cx="32" cy="48" rx="15" ry="10" fill="#ffccaa" />
        <path
          d="M24 46v2M40 46v2M29 52Q32 54 35 52"
          stroke={ink}
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
      </>
    )
  const turtle = s === 'turtle'
  return (
    <>
      <ellipse cx="32" cy="38" rx="29" ry="21" fill={turtle ? '#537455' : '#eb9e42'} />
      <path d="M6 38L17 24L33 21L47 24L58 38" stroke={cream} strokeWidth="3" fill="none" />
      <ellipse cx="32" cy="37" rx="22" ry="19" fill={turtle ? '#bada7d' : '#ffce61'} />
      {[20, 44].map((x) => (
        <g key={x}>
          <circle cx={x} cy="30" r="10" fill={turtle ? '#bada7d' : '#ffce61'} />
          <Eye x={x} y={31} color={turtle ? undefined : '#a06d39'} />
        </g>
      ))}
      <path
        d="M19 43Q32 52 45 43M29 37h.5M35 37h.5"
        stroke={ink}
        strokeLinecap="round"
        strokeWidth="2"
        fill="none"
      />
    </>
  )
}

export function Portrait({ pet }: { pet: Subject }) {
  const s = portraitFor(pet)
  const [fur, dark] = s ? (palettes[s] ?? []) : []
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
      {s && ['horse', 'fish', 'lizard', 'turtle'].includes(s) ? (
        <Exotic style={s} />
      ) : s && (pet.species === 'dog' || pet.species === 'cat' || s === 'ferret') ? (
        <Mammal style={s} cat={pet.species === 'cat'} />
      ) : (
        <g transform="translate(5 7) scale(.84)">
          {s === 'lop' ? (
            <RabbitFace lop fur={fur} dark={dark} />
          ) : (
            <Face
              kind={
                s === 'canary'
                  ? 'bird'
                  : s === 'guinea' || (s === 'cream' && pet.species === 'other')
                    ? 'rodent'
                    : pet.species
              }
              fur={fur}
              dark={dark}
            />
          )}
          {s === 'cockatiel' && <path d="M28 17L21 2L33 12L35 4L38 19" fill="#ffcc37" />}
        </g>
      )}
    </svg>
  )
}

export function PortraitImage({ pet }: { pet: Subject }) {
  const [failed, setFailed] = useState<string>()
  const photo = pet.photo
  if (typeof photo === 'string' && photo.startsWith('data:image/') && photo !== failed)
    return <img key={photo.slice(-32)} src={photo} alt="" onError={() => setFailed(photo)} />
  return <Portrait pet={pet} />
}
