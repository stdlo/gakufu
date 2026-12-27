import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseXml } from '@gakufu/core'
import { strToU8, zipSync } from 'fflate'
import { readLayout } from '../src/layout.ts'
import { readSheetList } from '../src/omrFile.ts'

// A sheet of systems, each two staves high, from y = 100 to y = 300.
function sheet(...systems: string[]): string {
  return `<sheet><picture width="1000" height="1400"/><page id="1">${systems.join('')}</page></sheet>`
}

function system(content: {
  stacks: string
  measures?: string
  symbols?: string
}) {
  const staff = (top: number) => `<staff><lines>
    <line><point x="0" y="${top}"/><point x="900" y="${top + 1}"/></line>
    <line><point x="0" y="${top + 40}"/><point x="900" y="${top + 39}"/></line>
  </lines></staff>`
  return `<system>${content.stacks}
    <part>${staff(100)}${staff(260)}${content.measures ?? ''}</part>
    <sig><inters>${content.symbols ?? ''}</inters></sig>
  </system>`
}

// The layout of these sheets, whose first and last measure's numbers are
// `steps` apart, exported as one score with these measure numbers.
async function layoutOf(
  sheets: { content: string; steps: number }[],
  scoreNumbers: string[],
) {
  const files = Object.fromEntries(
    sheets.flatMap(({ content }, index) => {
      const name = `sheet#${index + 1}`
      return [
        [`${name}/${name}.xml`, strToU8(content)],
        [`${name}/BINARY.png`, new Uint8Array()],
      ]
    }),
  )
  const list = sheets.map(
    ({ steps }, index) =>
      `<sheet number="${index + 1}"><steps>RHYTHMS PAGE</steps>` +
      `<page delta-measure-id="${steps}"/></sheet>`,
  )
  const project = zipSync({
    ...files,
    'book.xml': strToU8(`<book>${list.join('')}</book>`),
  })
  const measures = scoreNumbers.map((number) => `<measure number="${number}"/>`)
  const { pages } = await readLayout(project, readSheetList(project), [
    {
      sheets: sheets.map((_, index) => index + 1),
      score: parseXml(
        `<score-partwise><part>${measures.join('')}</part></score-partwise>`,
      ),
    },
  ])
  return pages
}

test('measures count on from a pickup, over systems and pages', async () => {
  const pages = await layoutOf(
    [
      {
        content: sheet(
          system({
            stacks: `<stack id="0" left="50" right="150" special="PICKUP"/>
              <stack id="1" left="150" right="900"/>`,
          }),
          system({ stacks: '<stack id="2" left="20" right="900"/>' }),
        ),
        steps: 2,
      },
      {
        content: sheet(
          system({ stacks: '<stack id="1" left="20" right="900"/>' }),
        ),
        steps: 1,
      },
    ],
    ['0', '1', '2', '3'],
  )
  assert.deepEqual(pages, [
    {
      width: 1000,
      height: 1400,
      measures: [
        { measure: 0, left: 50, top: 100, right: 150, bottom: 300 },
        { measure: 1, left: 150, top: 100, right: 900, bottom: 300 },
        { measure: 2, left: 20, top: 100, right: 900, bottom: 300 },
      ],
    },
    {
      width: 1000,
      height: 1400,
      measures: [{ measure: 3, left: 20, top: 100, right: 900, bottom: 300 }],
    },
  ])
})

test('a rest over several measures stands for each of them', async () => {
  const stacks = `<stack id="1" left="0" right="300" special="MULTI_REST"/>
    <stack id="4" left="300" right="600"/>`
  const [page] = await layoutOf(
    [{ content: sheet(system({ stacks })), steps: 4 }],
    ['1', '2', '3', '4'],
  )
  assert.deepEqual(
    page?.measures.map(({ measure, left }) => [measure, left]),
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 300],
    ],
  )
})

test('a measure split by a repeat is two, and a cautionary sign none', async () => {
  const stacks = `<stack id="1" left="0" right="300" special="FIRST_HALF"/>
    <stack id="1" left="300" right="600" special="SECOND_HALF"/>
    <stack id="1" left="600" right="640" special="CAUTIONARY"/>`
  const [page] = await layoutOf(
    [
      {
        content: sheet(
          system({ stacks }),
          system({ stacks: '<stack id="2" left="0" right="900"/>' }),
        ),
        steps: 2,
      },
    ],
    ['1', 'X1', '2'],
  )
  assert.deepEqual(
    page?.measures.map(({ measure, right }) => [measure, right]),
    [
      [0, 300],
      [1, 600],
      [2, 900],
    ],
  )
})

test('confidence is the lowest grade, halved when the rhythm is off', async () => {
  const symbol = (name: string, x: number, grades: string) =>
    `<${name} ${grades}><bounds x="${x}" y="0" w="10" h="10"/></${name}>`
  const stack = (id: number, duration: string) =>
    `<stack id="${id}" left="${id * 100}" right="${id * 100 + 100}" expected="1" duration="${duration}"/>`
  const [page] = await layoutOf(
    [
      {
        content: sheet(
          system({
            // The first is short as a pickup may be, the third is marked
            // by the engine, and the fourth is short without a reason.
            stacks: [
              stack(1, '1/4'),
              stack(2, '1'),
              stack(3, '1'),
              stack(4, '15/16'),
              stack(5, '1'),
            ].join(''),
            measures:
              '<measure/><measure/><measure abnormal="true"/><measure/><measure/>',
            symbols: [
              symbol('head', 110, 'grade="0.5" ctx-grade="0.9"'),
              symbol('head', 210, 'grade="0.5" ctx-grade="0.9"'),
              symbol('rest', 250, 'grade="0.7"'),
              // A slur says nothing about the notes.
              symbol('slur', 260, 'grade="0.1"'),
              symbol('head', 310, 'grade="0.8"'),
              symbol('head', 410, 'grade="0.6"'),
            ].join(''),
          }),
        ),
        steps: 5,
      },
    ],
    ['1', '2', '3', '4', '5'],
  )
  assert.deepEqual(
    page?.measures.map(({ confidence }) => confidence),
    [0.9, 0.7, 0.4, 0.3, undefined],
  )
})
