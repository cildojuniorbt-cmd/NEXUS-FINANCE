import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDaysIso, lastMonths, statusFrom, toCSV, todayLocal } from '../src/lib/reports.ts'

test('todayLocal usa o fuso do aparelho', () => {
  assert.equal(todayLocal(new Date(2026, 11, 5, 23, 30)), '2026-12-05')
})

test('addDaysIso atravessa meses e anos', () => {
  assert.equal(addDaysIso('2026-12-29', 7), '2027-01-05')
  assert.equal(addDaysIso('2026-03-01', -1), '2026-02-28')
})

test('lastMonths volta pelo ano anterior', () => {
  assert.deepEqual(lastMonths(3, '2026-01-15'), ['2026-01', '2025-12', '2025-11'])
})

test('toCSV usa ; e vírgula decimal, com aspas quando precisa', () => {
  assert.equal(toCSV(['Nome', 'Valor'], [['Ana; Bia', 1234.5], ['Diz "oi"', null]]), '﻿Nome;Valor\r\n"Ana; Bia";1234,50\r\n"Diz ""oi""";')
})

test('statusFrom', () => {
  assert.equal(statusFrom(0, 100), 'paid')
  assert.equal(statusFrom(0.001, 100), 'paid')
  assert.equal(statusFrom(50, 100), 'partial')
  assert.equal(statusFrom(50, 0), 'open')
})
