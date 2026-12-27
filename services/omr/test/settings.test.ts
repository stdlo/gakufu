import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSettings } from '../src/settings.ts'

const required = {
  OMR_TOKEN: 'token',
  OMR_ENGINE: '/engine',
  OMR_WORK_DIR: '/work',
}

test('each required setting is asked for by name', () => {
  for (const name of ['OMR_TOKEN', 'OMR_ENGINE', 'OMR_WORK_DIR']) {
    assert.throws(() => readSettings({ ...required, [name]: '' }), {
      message: `${name} is not set`,
    })
  }
})

test('a number that is no usable number is refused', () => {
  for (const value of ['soon', '0', '1.5', '35001']) {
    assert.throws(
      () => readSettings({ ...required, OMR_KEEP_MINUTES: value }),
      { message: 'OMR_KEEP_MINUTES must be a whole number from 1 to 35000' },
    )
  }
})
