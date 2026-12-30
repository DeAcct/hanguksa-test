<template>
  <svg
    viewBox="0 0 600 260"
    aria-hidden="true"
    class="landscape"
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id="haze" x2="0" y2="1">
        <stop stop-color="var(--indigo-7)" />
        <stop offset="1" stop-color="var(--indigo-3)" />
      </linearGradient>
      <linearGradient id="slope" x2=".1" y2="1">
        <stop stop-color="var(--indigo-8)" />
        <stop offset="1" stop-color="var(--indigo-5)" />
      </linearGradient>
      <linearGradient id="ink" x2=".3" y2="1">
        <stop stop-color="var(--indigo-11)" />
        <stop offset="1" stop-color="var(--indigo-8)" />
      </linearGradient>
      <path id="flock" d="M0 1Q5 0 9 3Q11 -1 19 -2Q12 0 9 6Q6 3 0 1Z" />
      <path
        id="needles"
        d="M-22 2l3-3 4-1 1-3 5 1 2-3 4 1 4-4 2 3 5-1 4 3 3-1 2 3 4 1 2 2-8 1-2 2-9-1-9 2-9-2Z"
      />
      <g id="pine">
        <path
          d="M0 0q-2-14 8-27l-4-11-18-7 17 4 7-10-12-10 15 8 10-4-9 7-7 11 5 13-8 16 3 10zM7-21l11-13 12-3-11 5zM6-11l-18-15-6-2 8 1 16 10z"
        />
        <use href="#needles" transform="translate(-11 -44) rotate(7) scale(.84)" />
        <use href="#needles" transform="translate(10 -59) scale(.9 1)" />
        <use href="#needles" transform="translate(25 -37) rotate(-6) scale(.8)" />
        <use href="#needles" transform="translate(-14 -26) scale(.56)" />
      </g>
      <g id="hill">
        <path
          d="M0 0 6-5 10-5 14-9 18-8 27-15 34-12 42-16 49-19 57-16 64-18 70-14 78-18 86-13 99-5 107 0Z"
        />
      </g>
      <g id="roof">
        <path
          fill="var(--tile)"
          d="M-105 -8Q-94 0-57 -15L-34 -33Q0-28 34-33L57-15Q94 0 105-8L93 1Q55 18 0 17Q-55 18-93 1Z"
        />
        <path fill="var(--indigo-8)" d="M-37-36Q0-30 37-36L34-31Q0-26-34-31Z" />
        <path
          d="M-35-34Q-55-7-105-8M35-34Q55-7 105-8M-101-5Q0 25 101-5"
          fill="none"
          stroke="var(--indigo-6)"
          stroke-width="2"
        />
        <path
          v-for="i in 29"
          :key="i"
          :d="
            'M' +
            (i - 15) * 2.28 +
            ' -29 Q' +
            (i - 15) * 2.65 +
            ' -12 ' +
            (i - 15) * 5.65 +
            ' ' +
            (9 - (i - 15) ** 2 * 0.05)
          "
          stroke="var(--indigo-8)"
          stroke-width=".8"
          opacity=".8"
          fill="none"
        />
        <path
          fill="var(--tile)"
          d="M-109-13Q-91 1 0 10Q91 1 109-13L102-2Q61 15 0 15Q-61 15-102-2ZM-40-41Q-33-34 0-34Q33-34 40-41L37-34Q0-29-37-34Z"
        />
        <path d="M-101-4Q0 29 101-4" fill="none" stroke="var(--indigo-5)" stroke-width="1.5" />
        <path d="M-83 5Q0 28 83 5L70 14V20H-70V14Z" fill="var(--tile)" />
        <path
          v-for="i in 15"
          :key="'beam' + i"
          :d="'M' + (i - 8) * 10 + ' 13v5'"
          stroke="var(--indigo-7)"
          stroke-width="3"
        />
      </g>
      <g id="storey">
        <rect x="-67" width="134" y="16" height="45" fill="var(--indigo-6)" />
        <path
          v-for="i in 25"
          :key="i"
          :d="'M' + (i - 13) * 5 + ' 20v34'"
          stroke="var(--indigo-11)"
          stroke-width="1.5"
        />
        <path
          fill="var(--tile)"
          d="M-75 18H75V24H-75ZM-67 34H67V36H-67ZM-76 46H76V50H-76ZM-78 56H78V61H-78Z"
        />
        <path
          v-for="i in 5"
          :key="'pillar' + i"
          :d="'M' + (i - 3) * 33 + ' 22v36'"
          stroke="var(--tile)"
          stroke-width="6"
        />
        <path
          v-for="i in 19"
          :key="'rail' + i"
          :d="'M' + (i - 10) * 8 + ' 44v13'"
          stroke="var(--tile)"
          stroke-width="2"
        />
        <path fill="var(--tile)" d="M-23 18H23V31H-23Z" />
        <path d="M-19 20H19V29H-19Z" fill="none" stroke="var(--indigo-7)" />
        <use href="#roof" />
      </g>
    </defs>
    <circle cx="333" cy="84" r="50" fill="var(--sun)" />
    <g fill="var(--indigo-10)">
      <use href="#flock" transform="translate(200 81) rotate(-13) scale(.84)" />
      <use href="#flock" transform="translate(229 59) rotate(15) scale(.6)" />
      <use href="#flock" transform="translate(239 87) scale(.5)" />
    </g>
    <path
      fill="url(#haze)"
      opacity=".65"
      d="M0 194 54 180 99 149 120 145 167 111 177 114 186 119 198 117 222 138 247 129 281 103 307 123 331 112 361 91 401 135 417 129 464 82 483 91 513 73 543 89 552 87 600 50V260H0Z"
    />
    <path
      fill="url(#haze)"
      d="M16 221 122 160 145 171 173 151 187 157 228 123 238 114 247 116 258 108 280 136 305 150 328 143 366 157 435 124 483 141 522 98 536 105 574 77 600 91V260H16Z"
    />
    <path
      fill="var(--indigo-3)"
      opacity=".74"
      d="M10 169Q217 132 318 153L212 157 240 161 120 169ZM287 115Q405 104 545 115L417 117 420 120Z"
    />
    <path
      fill="url(#slope)"
      d="M28 247 172 212 196 188 218 183 237 167 257 172 290 144 301 148 324 132 335 133 350 123 413 168 489 184 528 147 541 132 565 126 600 92V260H28Z"
    />
    <path fill="var(--indigo-4)" d="M80 218Q216 183 365 193L289 200 320 203 113 224Z" />
    <g fill="var(--indigo-8)">
      <use href="#hill" x="280" y="192" />
      <use href="#hill" x="492" y="164" />
      <use href="#pine" transform="translate(542 186) scale(.6)" />
      <use href="#pine" transform="translate(585 169) scale(-.78 .78)" />
    </g>
    <g transform="translate(418 102) scale(.9)">
      <use href="#storey" transform="scale(.81 .8)" />
      <use href="#storey" y="48" />
      <path fill="var(--indigo-8)" d="M-85 109H85L101 165H-101Z" />
      <path fill="var(--indigo-7)" d="M-85 109H-2V165H-101Z" />
      <path
        d="M-86 118H86M-91 129H91M-94 140H94M-96 151H96"
        stroke="var(--indigo-6)"
        fill="none"
        stroke-width="1.6"
      />
      <path fill="var(--tile)" d="M-20 166V143A20 20 0 0 1 20 143V166Z" />
      <path
        stroke="var(--indigo-5)"
        stroke-width="4"
        fill="none"
        d="M-22 166V143A22 22 0 0 1 22 143V166"
      />
      <path d="M-90 109H90" stroke="var(--tile)" stroke-width="6" />
    </g>
    <path
      fill="url(#ink)"
      d="M0 260 57 251 117 244 156 230 188 226 207 213 228 211 243 209 269 188 293 193 311 202 322 200 347 212 356 210 382 230 421 240 470 218 493 202 516 193 526 180 546 183 580 164 600 160V260Z"
    />
    <g fill="var(--indigo-11)">
      <use href="#pine" transform="translate(286 213) scale(-.88 .88)" />
      <use href="#pine" transform="translate(213 232) scale(.51)" />
      <use href="#pine" transform="translate(514 222) scale(.7)" />
      <use href="#hill" x="242" y="215" />
      <use href="#hill" x="165" y="245" />
    </g>
    <g fill="var(--tile)">
      <use href="#pine" transform="translate(581 232) scale(-1.52 1.55)" />
      <use href="#pine" transform="translate(335 251) scale(.74)" />
      <use href="#hill" x="280" y="247" />
      <use href="#hill" x="473" y="236" />
      <path
        d="M116 260 159 253 191 255 250 234 274 239 315 227 361 236 398 247 450 231 486 228 520 212 564 206 600 178V260Z"
      />
    </g>
  </svg>
</template>

<style lang="scss" scoped src="./Landscape.scss"></style>
